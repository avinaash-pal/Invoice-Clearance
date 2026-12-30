import { describe, expect, it } from "vitest";
import {
  MAX_INVOICE_BYTES,
  normalizeStoredUpload,
  readSafeUpload,
  safeFileResponse,
  sniffUploadMime,
} from "../src/lib/uploads";

const pdf = Buffer.from("%PDF-1.4 sample");
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const html = Buffer.from("<script>alert(1)</script>");

describe("upload validation and file serving", () => {
  it("accepts PDF and JPEG by file contents and ignores the claimed type", () => {
    expect(sniffUploadMime(pdf)).toBe("application/pdf");
    expect(sniffUploadMime(jpeg)).toBe("image/jpeg");
    expect(
      readSafeUpload({ name: "invoice.html" }, pdf, {
        maxBytes: MAX_INVOICE_BYTES,
        allowPdf: true,
      }).mime,
    ).toBe("application/pdf");
  });

  it("rejects HTML, oversized files, and PDF photos", () => {
    expect(() =>
      readSafeUpload({ name: "note.html" }, html, {
        maxBytes: MAX_INVOICE_BYTES,
        allowPdf: true,
      }),
    ).toThrow(/PDF, JPEG, PNG, or WEBP/);
    expect(() =>
      readSafeUpload({ name: "big.pdf" }, Buffer.concat([pdf, Buffer.alloc(MAX_INVOICE_BYTES)]), {
        maxBytes: MAX_INVOICE_BYTES,
        allowPdf: true,
      }),
    ).toThrow(/too large/);
    expect(() =>
      normalizeStoredUpload(
        { name: "scan.pdf", mime: "application/pdf", bytes: pdf },
        { maxBytes: MAX_INVOICE_BYTES, allowPdf: false },
      ),
    ).toThrow(/JPEG, PNG, or WEBP/);
  });

  it("serves sniffed types with nosniff and downloads unknown files", async () => {
    const pdfResponse = safeFileResponse(pdf, "invoice.pdf", "invoice.pdf");
    expect(pdfResponse.headers.get("content-type")).toBe("application/pdf");
    expect(pdfResponse.headers.get("x-content-type-options")).toBe("nosniff");
    expect(pdfResponse.headers.get("content-disposition")).toMatch(/^inline;/);

    const htmlResponse = safeFileResponse(html, "note.html", "invoice.pdf");
    expect(htmlResponse.headers.get("content-type")).toBe("application/octet-stream");
    expect(htmlResponse.headers.get("content-disposition")).toMatch(/^attachment;/);
    expect(await htmlResponse.text()).toContain("<script>");
  });
});
