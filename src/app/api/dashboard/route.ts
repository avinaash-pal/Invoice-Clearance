import { paymentQueue, pendingForRole } from "@/lib/invoices";
import { errorResponse, json, requireStaff } from "@/lib/session";
import { isPriceHiddenRole } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const session = await requireStaff(request);
    if (session instanceof Response) return session;
    const pending = await pendingForRole(session.effectiveRole);
    if (isPriceHiddenRole(session.effectiveRole)) {
      return json({ pending_count: pending.length, due_count: null, due_amount: null });
    }
    const due = await paymentQueue(true);
    return json({
      pending_count: pending.length,
      due_count: due.length,
      due_amount: due.reduce((sum, row) => sum + row.balance_due, 0),
    });
  } catch (error) {
    return errorResponse(error);
  }
}
