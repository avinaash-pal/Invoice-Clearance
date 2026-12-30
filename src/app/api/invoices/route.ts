import { createStoreInvoice, listInvoices, type StoreLogInput } from "@/lib/invoices";
import { publicRecordView } from "@/lib/privacy";
import { errorResponse, json, requireStaff } from "@/lib/session";
import { MAX_INVOICE_BYTES, readSafeUpload } from "@/lib/uploads";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const session = await requireStaff(request);
    if (session instanceof Response) return session;
    const url = new URL(request.url);
    const rows = await listInvoices({
      stage: url.searchParams.get("stage") ?? undefined,
      q: url.searchParams.get("q") ?? undefined,
    });
    return json({
      invoices: rows.map((row) => publicRecordView(row, session.effectiveRole)),
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireStaff(request);
    if (session instanceof Response) return session;
    if (session.effectiveRole !== "store" && session.role !== "admin") {
      return json({ error: "Only Store can log invoices" }, 403);
    }
    const contentType = request.headers.get("content-type") ?? "";
    let input: StoreLogInput;
    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      const payload = JSON.parse(String(form.get("payload") ?? "{}")) as StoreLogInput;
      delete payload.file;
      const file = form.get("file");
      if (file instanceof File) {
        payload.file = readSafeUpload(file, Buffer.from(await file.arrayBuffer()), {
          maxBytes: MAX_INVOICE_BYTES,
          allowPdf: true,
        });
      }
      input = payload;
    } else {
      input = (await request.json()) as StoreLogInput;
      if (input.file) {
        return json({ error: "Attach invoice files as a form upload" }, 400);
      }
    }
    const created = await createStoreInvoice(input, session);
    return json({ invoice: created }, 201);
  } catch (error) {
    return errorResponse(error);
  }
}
