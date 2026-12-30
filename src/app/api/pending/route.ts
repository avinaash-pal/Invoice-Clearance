import { pendingForRole, unreadNotifications } from "@/lib/invoices";
import { publicRecordView } from "@/lib/privacy";
import { errorResponse, json, requireStaff } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const session = await requireStaff(request);
    if (session instanceof Response) return session;
    const rows = await pendingForRole(session.effectiveRole);
    const notifications = await unreadNotifications(session.effectiveRole);
    return json({
      role: session.effectiveRole,
      pending: rows.map((row) => publicRecordView(row, session.effectiveRole)),
      count: rows.length,
      notifications,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
