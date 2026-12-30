import { getInvoiceFile } from "@/lib/invoices";
import { assertCanSeeFile } from "@/lib/privacy";
import { errorResponse, requireStaff } from "@/lib/session";
import { safeFileResponse } from "@/lib/uploads";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const session = await requireStaff(request);
    if (session instanceof Response) return session;
    try {
      assertCanSeeFile(session.effectiveRole);
    } catch {
      return Response.json(
        { error: "Invoice PDF is hidden for User and QC roles" },
        { status: 403, headers: { "cache-control": "private, no-store" } },
      );
    }
    const { id } = await context.params;
    const file = await getInvoiceFile(id);
    if (!file?.file_bytes) {
      return Response.json({ error: "No file uploaded" }, { status: 404 });
    }
    const bytes = Buffer.isBuffer(file.file_bytes)
      ? file.file_bytes
      : Buffer.from(file.file_bytes as unknown as Uint8Array);
    return safeFileResponse(bytes, file.file_name, "invoice.pdf");
  } catch (error) {
    return errorResponse(error);
  }
}
