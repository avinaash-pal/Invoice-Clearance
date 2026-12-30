import { sql } from "./db";
import { ensureSeeded } from "./seed";
import type { Staff } from "./types";

export async function getSettings() {
  await ensureSeeded();
  const rows = await sql<{ key: string; value: string }>(`select key, value from app_settings`);
  const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return {
    whatsapp_webhook_enabled: map.whatsapp_webhook_enabled === "true",
    whatsapp_webhook_url: map.whatsapp_webhook_url ?? "",
    company_name: map.company_name ?? "Raj Engineering Services",
  };
}

export async function saveSettings(input: {
  whatsapp_webhook_enabled?: boolean;
  whatsapp_webhook_url?: string;
}) {
  if (input.whatsapp_webhook_enabled != null) {
    await sql(
      `insert into app_settings (key, value) values ('whatsapp_webhook_enabled', $1)
       on conflict (key) do update set value = excluded.value`,
      [input.whatsapp_webhook_enabled ? "true" : "false"],
    );
  }
  if (input.whatsapp_webhook_url != null) {
    const url = input.whatsapp_webhook_url.trim();
    if (url && !/^https:\/\//i.test(url)) {
      throw new Error("WhatsApp webhook URL must start with https://");
    }
    await sql(
      `insert into app_settings (key, value) values ('whatsapp_webhook_url', $1)
       on conflict (key) do update set value = excluded.value`,
      [url],
    );
  }
  return getSettings();
}

export async function updateStaffWhatsapp(id: string, whatsapp: string, name?: string) {
  await sql(`update staff set whatsapp=$2, name=coalesce($3, name) where id=$1`, [
    id,
    whatsapp,
    name ?? null,
  ]);
}

export async function listStaffDirectory(): Promise<Staff[]> {
  await ensureSeeded();
  return sql<Staff>(`select id, name, role, whatsapp, active from staff order by role, name`);
}

export function whatsappLink(phone: string, text: string): string {
  const digits = phone.replace(/[^\d]/g, "");
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

export function approvalPingText(input: {
  vendor: string;
  invoiceNo: string;
  grn: string;
  url: string;
  hideMoney: boolean;
}): string {
  return [
    "Raj Engineering Services — Vendor Invoice Clearance",
    `Vendor: ${input.vendor}`,
    `Invoice No: ${input.invoiceNo}`,
    `GRN: ${input.grn}`,
    "Please review and approve.",
    input.url,
  ].join("\n");
}
