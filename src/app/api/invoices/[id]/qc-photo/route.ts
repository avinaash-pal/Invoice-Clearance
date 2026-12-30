import { getQcPhoto, saveQcPhoto } from "@/lib/invoices";
import { errorResponse, json, requireStaff } from "@/lib/session";
import { MAX_QC_PHOTO_BYTES, readSafeUpload, safeFileResponse } from "@/lib/uploads";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const session = await requireStaff(request);
    if (session instanceof Response) return session;
    const { id } = await context.params;
    const file = await getQcPhoto(id);
    if (!file?.qc_photo_bytes) return json({ error: "No QC photo" }, 404);
    const bytes = Buffer.isBuffer(file.qc_photo_bytes)
      ? file.qc_photo_bytes
      : Buffer.from(file.qc_photo_bytes as unknown as Uint8Array);
    return safeFileResponse(bytes, file.qc_photo_name, "qc-photo");
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const session = await requireStaff(request);
    if (session instanceof Response) return session;
    if (session.effectiveRole !== "qc" && session.role !== "admin") {
      return json({ error: "Only QC can attach inspection photos" }, 403);
    }
    const { id } = await context.params;
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return json({ error: "Photo required" }, 400);
    await saveQcPhoto(
      id,
      readSafeUpload(file, Buffer.from(await file.arrayBuffer()), {
        maxBytes: MAX_QC_PHOTO_BYTES,
        allowPdf: false,
      }),
    );
    return json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
