import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { getIdentity, requireIdentity } from "../../cursor/identity";
import { sql } from "./db";
import { ensureSeeded } from "./seed";
import type { Role, SessionStaff, Staff } from "./types";
import { ROLES } from "./types";

const STAFF_COOKIE = "vic_staff";
const PREVIEW_COOKIE = "vic_preview_role";
const SESSION_SECRET_KEY = "session_hmac_secret";

/**
 * Honor-system trial model, accepted for this private app:
 * Grok Bot sign-in decides who can open the app. After that, any invited
 * person may choose any staff desk, including Admin and Accounts, from the
 * shared staff picker. Staff roles organize the invoice workflow for the
 * trial. They are not bound to a Cursor identity and are not proof that the
 * viewer is that staff person.
 */
export const HONOR_SYSTEM_TRIAL = true;

type SessionToken = {
  staffId: string;
  previewRole: string | null;
  sub: string;
};

export async function requireViewer(request: Request) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  if (identity.kind !== "person" && identity.kind !== "key") {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  return identity;
}

export async function listStaff(): Promise<Staff[]> {
  await ensureSeeded();
  const rows = await sql<Staff>(
    `select id, name, role, whatsapp, active from staff where active = true order by
      case role
        when 'admin' then 0
        when 'store' then 1
        when 'user' then 2
        when 'qc' then 3
        when 'purchaser' then 4
        when 'manager' then 5
        else 6
      end, name`,
  );
  return rows.map((row) => ({ ...row, active: Boolean(row.active) }));
}

export async function getStaffById(id: string): Promise<Staff | null> {
  const rows = await sql<Staff>(
    `select id, name, role, whatsapp, active from staff where id = $1`,
    [id],
  );
  return rows[0] ? { ...rows[0], active: Boolean(rows[0].active) } : null;
}

async function sessionSecret(): Promise<string> {
  await ensureSeeded();
  const existing = await sql<{ value: string }>(
    `select value from app_settings where key = $1`,
    [SESSION_SECRET_KEY],
  );
  if (existing[0]?.value) return existing[0].value;
  const generated = randomBytes(32).toString("hex");
  await sql(
    `insert into app_settings (key, value) values ($1, $2)
     on conflict (key) do nothing`,
    [SESSION_SECRET_KEY, generated],
  );
  const stored = await sql<{ value: string }>(
    `select value from app_settings where key = $1`,
    [SESSION_SECRET_KEY],
  );
  return stored[0]?.value ?? generated;
}

function encodeToken(token: SessionToken): string {
  return Buffer.from(JSON.stringify(token), "utf8").toString("base64url");
}

function decodeToken(value: string): SessionToken | null {
  try {
    const parsed = JSON.parse(Buffer.from(value, "base64url").toString("utf8")) as SessionToken;
    if (!parsed?.staffId || !parsed?.sub) return null;
    return {
      staffId: String(parsed.staffId),
      previewRole: parsed.previewRole ? String(parsed.previewRole) : null,
      sub: String(parsed.sub),
    };
  } catch {
    return null;
  }
}

export async function signSessionToken(token: SessionToken): Promise<string> {
  const payload = encodeToken(token);
  const secret = await sessionSecret();
  const signature = createHmac("sha256", secret).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

export async function readSignedSessionToken(
  value: string | undefined,
  expectedSub: string,
): Promise<SessionToken | null> {
  if (!value) return null;
  const [payload, signature] = value.split(".");
  if (!payload || !signature) return null;
  const secret = await sessionSecret();
  const expected = createHmac("sha256", secret).update(payload).digest("base64url");
  const left = Buffer.from(signature);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !timingSafeEqual(left, right)) return null;
  const token = decodeToken(payload);
  if (!token || token.sub !== expectedSub) return null;
  return token;
}

export function requestIsHttps(request: Request): boolean {
  const forwarded = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  if (forwarded) return forwarded === "https";
  return new URL(request.url).protocol === "https:";
}

function cookieSuffix(secure: boolean, maxAge: number): string {
  return `Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;
}

async function viewerSub(request?: Request): Promise<string | null> {
  const identity = await getIdentity(request ?? (await headers()));
  if (!identity.verified) return null;
  return identity.sub;
}

export async function readSession(request?: Request): Promise<SessionStaff | null> {
  const sub = await viewerSub(request);
  if (!sub) return null;
  const jar = await cookies();
  const token = await readSignedSessionToken(jar.get(STAFF_COOKIE)?.value, sub);
  if (!token) return null;
  await ensureSeeded();
  const staff = await getStaffById(token.staffId);
  if (!staff || !staff.active) return null;
  const preview = token.previewRole as Role | null;
  const previewRole =
    staff.role === "admin" && preview && ROLES.includes(preview) ? preview : null;
  return {
    ...staff,
    previewRole,
    effectiveRole: previewRole ?? staff.role,
  };
}

export async function requireStaff(request: Request): Promise<SessionStaff | Response> {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const session = await readSession(request);
  if (!session) {
    return Response.json(
      { error: "Select your staff account to continue", code: "NEED_STAFF" },
      { status: 401, headers: { "cache-control": "private, no-store" } },
    );
  }
  return session;
}

export async function sessionCookieHeaders(
  request: Request,
  staffId: string,
  previewRole: string | null | undefined,
  sub: string,
) {
  const secure = requestIsHttps(request);
  const headersOut = new Headers();
  const staffCookie = await signSessionToken({
    staffId,
    previewRole: previewRole ?? null,
    sub,
  });
  headersOut.append(
    "set-cookie",
    `${STAFF_COOKIE}=${encodeURIComponent(staffCookie)}; ${cookieSuffix(secure, 2592000)}`,
  );
  if (previewRole) {
    headersOut.append(
      "set-cookie",
      `${PREVIEW_COOKIE}=${encodeURIComponent(previewRole)}; ${cookieSuffix(secure, 2592000)}`,
    );
  } else {
    headersOut.append(
      "set-cookie",
      `${PREVIEW_COOKIE}=; ${cookieSuffix(secure, 0)}`,
    );
  }
  headersOut.set("cache-control", "private, no-store");
  return headersOut;
}

export function clearSessionHeaders(request: Request) {
  const secure = requestIsHttps(request);
  const headersOut = new Headers();
  headersOut.append("set-cookie", `${STAFF_COOKIE}=; ${cookieSuffix(secure, 0)}`);
  headersOut.append("set-cookie", `${PREVIEW_COOKIE}=; ${cookieSuffix(secure, 0)}`);
  headersOut.set("cache-control", "private, no-store");
  return headersOut;
}

export function json(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { "cache-control": "private, no-store" },
  });
}

export function errorResponse(error: unknown) {
  const status =
    typeof error === "object" && error && "status" in error
      ? Number((error as { status: number }).status) || 400
      : 400;
  const message = error instanceof Error ? error.message : "Request failed";
  return json({ error: message }, status);
}

export function canActOnStage(session: SessionStaff, stageRole: Role | null): boolean {
  if (!stageRole) return session.effectiveRole === "admin" || session.role === "admin";
  if (session.role === "admin" && !session.previewRole) return true;
  return session.effectiveRole === stageRole || session.effectiveRole === "admin";
}
