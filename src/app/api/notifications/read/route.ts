import { markNotificationsRead } from "@/lib/invoices";
import { errorResponse, json, requireStaff } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const session = await requireStaff(request);
    if (session instanceof Response) return session;
    await markNotificationsRead(session.effectiveRole);
    return json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
