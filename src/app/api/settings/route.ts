import {
  getSettings,
  listStaffDirectory,
  saveSettings,
  updateStaffWhatsapp,
} from "@/lib/settings";
import { errorResponse, json, requireStaff } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const session = await requireStaff(request);
    if (session instanceof Response) return session;
    return json({
      settings: await getSettings(),
      staff: await listStaffDirectory(),
      canEdit: session.role === "admin" || session.effectiveRole === "manager",
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireStaff(request);
    if (session instanceof Response) return session;
    if (session.role !== "admin" && session.effectiveRole !== "manager") {
      return json({ error: "Only Admin or Manager can change settings" }, 403);
    }
    const body = (await request.json()) as {
      whatsapp_webhook_enabled?: boolean;
      whatsapp_webhook_url?: string;
      staff?: Array<{ id: string; whatsapp: string; name?: string }>;
    };
    if (body.staff) {
      for (const person of body.staff) {
        await updateStaffWhatsapp(person.id, person.whatsapp, person.name);
      }
    }
    const settings = await saveSettings(body);
    return json({ settings, staff: await listStaffDirectory() });
  } catch (error) {
    return errorResponse(error);
  }
}
