import { extractInvoiceFromBuffer } from "@/lib/ocr";
import { beginOcrJob } from "@/lib/ocr-limit";
import { errorResponse, json, requireStaff, requireViewer } from "@/lib/session";
import { MAX_INVOICE_BYTES, readSafeUpload } from "@/lib/uploads";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST(request: Request) {
  try {
    const identity = await requireViewer(request);
    if (identity instanceof Response) return identity;
    const session = await requireStaff(request);
    if (session instanceof Response) return session;
    if (session.effectiveRole !== "store" && session.role !== "admin") {
      return json({ error: "Only Store can upload invoices for OCR" }, 403);
    }
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return json({ error: "Invoice PDF or photo required" }, 400);
    const upload = readSafeUpload(file, Buffer.from(await file.arrayBuffer()), {
      maxBytes: MAX_INVOICE_BYTES,
      allowPdf: true,
    });
    const finish = await beginOcrJob(identity.sub);
    try {
      const extracted = await extractInvoiceFromBuffer(
        upload.bytes,
        upload.name,
        upload.mime,
      );
      return json({ extracted });
    } finally {
      await finish();
    }
  } catch (error) {
    return errorResponse(error);
  }
}
