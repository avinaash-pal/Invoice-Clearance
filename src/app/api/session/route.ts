import { requireIdentity } from "../../../../cursor/identity";
import {
  clearSessionHeaders,
  HONOR_SYSTEM_TRIAL,
  json,
  listStaff,
  readSession,
  sessionCookieHeaders,
} from "@/lib/session";
import { ROLES, type Role } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  const staff = await listStaff();
  const session = await readSession(request);
  return json({
    viewer: identity.kind === "person" ? { name: identity.name } : { name: identity.name },
    session,
    staff,
    honorSystemTrial: HONOR_SYSTEM_TRIAL,
  });
}

export async function POST(request: Request) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  // Honor-system trial: a signed-in invitee may choose any staff desk.
  // The cookie is signed and tied to this viewer's Cursor identity so it
  // cannot be reused by someone else, but the desk itself is not identity-bound.
  if (!HONOR_SYSTEM_TRIAL) {
    return json({ error: "Staff picker is closed" }, 403);
  }
  const body = (await request.json()) as { staffId?: string; previewRole?: string | null };
  const staff = (await listStaff()).find((s) => s.id === body.staffId);
  if (!staff) return json({ error: "Unknown staff account" }, 400);
  let preview: string | null = null;
  if (staff.role === "admin" && body.previewRole) {
    if (!ROLES.includes(body.previewRole as Role)) {
      return json({ error: "Unknown role" }, 400);
    }
    preview = body.previewRole;
  }
  const headers = await sessionCookieHeaders(request, staff.id, preview, identity.sub);
  headers.set("content-type", "application/json");
  return new Response(JSON.stringify({ ok: true, staff, previewRole: preview }), {
    status: 200,
    headers,
  });
}

export async function DELETE(request: Request) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  const headers = clearSessionHeaders(request);
  headers.set("content-type", "application/json");
  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers,
  });
}
