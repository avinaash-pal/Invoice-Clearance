import { execFile } from "node:child_process";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { parseInvoiceText } from "./parser";
import type { ExtractedInvoice } from "./types";

const execFileAsync = promisify(execFile);

async function commandExists(cmd: string): Promise<boolean> {
  try {
    await execFileAsync("which", [cmd]);
    return true;
  } catch {
    return false;
  }
}

async function ocrImageFile(imagePath: string): Promise<string> {
  if (await commandExists("tesseract")) {
    const { stdout } = await execFileAsync(
      "tesseract",
      [imagePath, "stdout", "--psm", "6"],
      { maxBuffer: 20 * 1024 * 1024 },
    );
    return stdout;
  }
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("eng");
  try {
    const result = await worker.recognize(imagePath);
    return result.data.text;
  } finally {
    await worker.terminate();
  }
}

async function pdfToImages(pdfPath: string, outDir: string): Promise<string[]> {
  if (await commandExists("pdftoppm")) {
    const prefix = path.join(outDir, "page");
    await execFileAsync("pdftoppm", ["-png", "-r", "200", pdfPath, prefix]);
    const files = (await readdir(outDir))
      .filter((f) => f.startsWith("page") && f.endsWith(".png"))
      .sort()
      .map((f) => path.join(outDir, f));
    if (files.length) return files;
  }
  return pdfToImagesWithPdfJs(pdfPath, outDir);
}

async function pdfToImagesWithPdfJs(pdfPath: string, outDir: string): Promise<string[]> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const { createCanvas } = await import("@napi-rs/canvas");
  const data = new Uint8Array(await readFile(pdfPath));
  const doc = await pdfjs.getDocument({ data }).promise;
  const files: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const viewport = page.getViewport({ scale: 2 });
    const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
    const ctx = canvas.getContext("2d");
    await page.render({
      canvas: canvas as unknown as HTMLCanvasElement,
      canvasContext: ctx as unknown as CanvasRenderingContext2D,
      viewport,
    }).promise;
    const file = path.join(outDir, `page-${String(i).padStart(2, "0")}.png`);
    await writeFile(file, canvas.toBuffer("image/png"));
    files.push(file);
  }
  return files;
}

async function extractPdfText(pdfPath: string): Promise<string> {
  try {
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const data = new Uint8Array(await readFile(pdfPath));
    const doc = await pdfjs.getDocument({ data }).promise;
    let text = "";
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      text +=
        content.items
          .map((item) => ("str" in item ? item.str : ""))
          .join(" ") + "\n";
    }
    return text.trim();
  } catch {
    return "";
  }
}

export async function extractInvoiceFromBuffer(
  buffer: Buffer,
  filename: string,
  mime: string,
): Promise<ExtractedInvoice> {
  const dir = await mkdtemp(path.join(tmpdir(), "vic-ocr-"));
  try {
    const lower = filename.toLowerCase();
    const isPdf = mime.includes("pdf") || lower.endsWith(".pdf");
    let text = "";
    if (isPdf) {
      const pdfPath = path.join(dir, "invoice.pdf");
      await writeFile(pdfPath, buffer);
      const embedded = await extractPdfText(pdfPath);
      if (embedded.replace(/\s+/g, "").length > 80) {
        text = embedded;
      } else {
        const images = await pdfToImages(pdfPath, dir);
        const pages: string[] = [];
        for (const image of images) {
          pages.push(await ocrImageFile(image));
        }
        text = pages.join("\n\n");
      }
    } else {
      const ext = lower.endsWith(".png")
        ? "png"
        : lower.endsWith(".webp")
          ? "webp"
          : "jpg";
      const imagePath = path.join(dir, `invoice.${ext}`);
      await writeFile(imagePath, buffer);
      text = await ocrImageFile(imagePath);
    }
    const parsed = parseInvoiceText(text);
    if (!text.trim()) parsed.warnings.push("OCR produced no text; enter fields manually");
    return parsed;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function extractInvoiceFromFile(filePath: string): Promise<ExtractedInvoice> {
  const buffer = await readFile(filePath);
  const filename = path.basename(filePath);
  const mime = filename.toLowerCase().endsWith(".pdf")
    ? "application/pdf"
    : "image/jpeg";
  return extractInvoiceFromBuffer(buffer, filename, mime);
}
