import { getInvoice, updateStoreInvoice, type StoreLogInput } from "@/lib/invoices";
import { publicInvoiceView } from "@/lib/privacy";
import { errorResponse, json, requireStaff } from "@/lib/session";
import { MAX_INVOICE_BYTES, readSafeUpload } from "@/lib/uploads";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const session = await requireStaff(request);
    if (session instanceof Response) return session;
    const { id } = await context.params;
    const invoice = await getInvoice(id);
    if (!invoice) return json({ error: "Invoice not found" }, 404);
    return json({ invoice: publicInvoiceView(invoice, session.effectiveRole) });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const session = await requireStaff(request);
    if (session instanceof Response) return session;
    if (session.effectiveRole !== "store" && session.role !== "admin") {
      return json({ error: "Only Store can edit invoices" }, 403);
    }
    const { id } = await context.params;
    const contentType = request.headers.get("content-type") ?? "";
    let input: StoreLogInput;
    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      input = JSON.parse(String(form.get("payload") ?? "{}")) as StoreLogInput;
      delete input.file;
      const file = form.get("file");
      if (file instanceof File) {
        input.file = readSafeUpload(file, Buffer.from(await file.arrayBuffer()), {
          maxBytes: MAX_INVOICE_BYTES,
          allowPdf: true,
        });
      }
    } else {
      input = (await request.json()) as StoreLogInput;
      if (input.file) {
        return json({ error: "Attach invoice files as a form upload" }, 400);
      }
    }
    const invoice = await updateStoreInvoice(id, input, session);
    return json({ invoice });
  } catch (error) {
    return errorResponse(error);
  }
}
