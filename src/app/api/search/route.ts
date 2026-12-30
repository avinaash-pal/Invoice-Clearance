import { listInvoices } from "@/lib/invoices";
import { publicRecordView } from "@/lib/privacy";
import { errorResponse, json, requireStaff } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const session = await requireStaff(request);
    if (session instanceof Response) return session;
    const q = new URL(request.url).searchParams.get("q") ?? "";
    const rows = await listInvoices({ q });
    return json({
      invoices: rows.map((row) => publicRecordView(row, session.effectiveRole)),
    });
  } catch (error) {
    return errorResponse(error);
  }
}
