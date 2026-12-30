"use client";

import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { api } from "@/lib/client";
import type { Staff } from "@/lib/types";

export default function SettingsPage() {
  const [staff, setStaff] = useState<Staff[]>([]);
  const [enabled, setEnabled] = useState(false);
  const [url, setUrl] = useState("");
  const [canEdit, setCanEdit] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    api<{
      staff: Staff[];
      settings: { whatsapp_webhook_enabled: boolean; whatsapp_webhook_url: string };
      canEdit: boolean;
    }>("/api/settings").then((data) => {
      setStaff(data.staff);
      setEnabled(data.settings.whatsapp_webhook_enabled);
      setUrl(data.settings.whatsapp_webhook_url);
      setCanEdit(data.canEdit);
    });
  }, []);

  async function save() {
    await api("/api/settings", {
      method: "POST",
      body: JSON.stringify({
        whatsapp_webhook_enabled: enabled,
        whatsapp_webhook_url: url,
        staff: staff.map((s) => ({ id: s.id, whatsapp: s.whatsapp ?? "", name: s.name })),
      }),
    });
    setMessage("Settings saved");
  }

  return (
    <AppShell>
      <main className="page grid">
        <h1>Settings</h1>
        <div className="card">
          <h2>Staff WhatsApp directory</h2>
          {staff.map((person, index) => (
            <div key={person.id} className="grid grid-3">
              <div className="field"><label>Name</label><input value={person.name} disabled={!canEdit} onChange={(e) => setStaff((prev) => prev.map((row, i) => i === index ? { ...row, name: e.target.value } : row))} /></div>
              <div className="field"><label>Role</label><input value={person.role} disabled /></div>
              <div className="field"><label>WhatsApp</label><input value={person.whatsapp ?? ""} disabled={!canEdit} onChange={(e) => setStaff((prev) => prev.map((row, i) => i === index ? { ...row, whatsapp: e.target.value } : row))} /></div>
            </div>
          ))}
        </div>
        <div className="card">
          <h2>Auto-WhatsApp webhook (optional)</h2>
          <p className="muted">Disabled by default. The app works fully without any API key. Enable later if you add a Cloud API webhook.</p>
          <label className="row">
            <input type="checkbox" checked={enabled} disabled={!canEdit} onChange={(e) => setEnabled(e.target.checked)} />
            Enable automated pings
          </label>
          <div className="field">
            <label>Webhook URL (https)</label>
            <input value={url} disabled={!canEdit} onChange={(e) => setUrl(e.target.value)} />
          </div>
        </div>
        {canEdit && <button className="btn btn-primary" onClick={() => save()}>Save settings</button>}
        {message && <p>{message}</p>}
      </main>
    </AppShell>
  );
}
