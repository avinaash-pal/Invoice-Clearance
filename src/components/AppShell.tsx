"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import type { Role, SessionStaff } from "@/lib/types";

type PendingResponse = {
  count: number;
  pending: Array<{ id: string; vendor_name: string; invoice_no: string; grn_number: string }>;
};

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [session, setSession] = useState<SessionStaff | null>(null);
  const [ready, setReady] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [popup, setPopup] = useState<PendingResponse["pending"][0] | null>(null);
  const [previewRole, setPreviewRole] = useState<string>("");

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const data = await api<{ session: SessionStaff | null }>("/api/session");
        if (cancelled) return;
        if (!data.session) {
          router.replace("/login");
          return;
        }
        setSession(data.session);
        setPreviewRole(data.session.previewRole ?? "");
        setReady(true);
        const pending = await api<PendingResponse>("/api/pending");
        if (cancelled) return;
        setPendingCount(pending.count);
        const key = `vic_popup_${data.session.effectiveRole}_${pending.count}`;
        if (
          pathname === "/pending" &&
          pending.count > 0 &&
          (data.session.effectiveRole === "user" || data.session.effectiveRole === "qc") &&
          sessionStorage.getItem(key) !== "1"
        ) {
          setPopup(pending.pending[0] ?? null);
          sessionStorage.setItem(key, "1");
        }
      } catch {
        if (!cancelled) router.replace("/login");
      }
    }
    load();
    const timer = setInterval(load, 15000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [router, pathname]);

  async function switchPreview(role: string) {
    if (!session) return;
    await api("/api/session", {
      method: "POST",
      body: JSON.stringify({ staffId: session.id, previewRole: role || null }),
    });
    window.location.reload();
  }

  const hideMoney = session?.effectiveRole === "user" || session?.effectiveRole === "qc";

  if (!ready) {
    return <main className="page">Loading staff session…</main>;
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <strong>Vendor Invoice Clearance</strong>
          <span>Raj Engineering Services · GSTIN 24AHMPP4071B1ZJ</span>
        </div>
        <div className="row">
          {session && (
            <span className="badge">
              {session.name} · {session.effectiveRole.toUpperCase()}
              {session.previewRole ? " (preview)" : ""}
            </span>
          )}
          {session?.role === "admin" && (
            <select
              value={previewRole}
              onChange={(e) => switchPreview(e.target.value)}
              style={{ minHeight: 36, borderRadius: 8 }}
            >
              <option value="">Admin view</option>
              {(["store", "user", "qc", "purchaser", "manager", "accounts"] as Role[]).map(
                (role) => (
                  <option key={role} value={role}>
                    Preview as {role}
                  </option>
                ),
              )}
            </select>
          )}
          <button
            className="btn"
            onClick={async () => {
              await api("/api/session", { method: "DELETE" });
              router.replace("/login");
            }}
          >
            Switch staff
          </button>
        </div>
      </header>
      {children}
      <nav className="bottom-nav no-print">
        <Link href="/pending">
          Pending
          {pendingCount > 0 && <span className="nav-count">{pendingCount}</span>}
        </Link>
        <Link href="/invoices/new">Store log</Link>
        {hideMoney ? <Link href="/search">Search</Link> : <Link href="/payments">Payments</Link>}
        <Link href="/search">Find</Link>
        <Link href="/settings">Settings</Link>
      </nav>
      {popup && (
        <div className="modal-backdrop">
          <div className="modal">
            <h2>Invoice waiting for you</h2>
            <p>
              {popup.vendor_name} · {popup.invoice_no}
              <br />
              {popup.grn_number}
            </p>
            <div className="row">
              <button
                className="btn btn-primary btn-block"
                onClick={() => {
                  setPopup(null);
                  router.push(`/invoices/${popup.id}`);
                }}
              >
                Review Now
              </button>
              <button className="btn btn-block" onClick={() => setPopup(null)}>
                Later
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
