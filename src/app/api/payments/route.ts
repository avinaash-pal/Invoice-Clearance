import { paymentQueue, recordPayment } from "@/lib/invoices";
import { errorResponse, json, requireStaff } from "@/lib/session";
import { isPriceHiddenRole } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const session = await requireStaff(request);
    if (session instanceof Response) return session;
    if (isPriceHiddenRole(session.effectiveRole)) {
      return json({ error: "Payment amounts are hidden for this role" }, 403);
    }
    const url = new URL(request.url);
    const dueOnly = url.searchParams.get("due") === "1";
    const rows = await paymentQueue(dueOnly);
    const payable = rows.filter((r) => r.balance_due > 0.009);
    return json({
      invoices: rows,
      due_count: dueOnly ? rows.length : payable.filter((r) => r.due_date && r.due_date <= new Date().toISOString().slice(0, 10)).length,
      due_amount: (dueOnly ? rows : payable.filter((r) => r.due_date && r.due_date <= new Date().toISOString().slice(0, 10))).reduce(
        (sum, row) => sum + row.balance_due,
        0,
      ),
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireStaff(request);
    if (session instanceof Response) return session;
    const body = (await request.json()) as {
      invoiceId: string;
      amount: number;
      payment_date: string;
      mode?: string;
      utr?: string;
    };
    const invoice = await recordPayment(body.invoiceId, body, session);
    return json({ invoice });
  } catch (error) {
    return errorResponse(error);
  }
}
