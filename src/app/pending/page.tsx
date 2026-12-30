"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { api, money } from "@/lib/client";
import { grnStatusLabel, stageLabel, type InvoiceRecord, type SessionStaff } from "@/lib/types";

export default function PendingPage() {
  const [rows, setRows] = useState<InvoiceRecord[]>([]);
  const [session, setSession] = useState<SessionStaff | null>(null);
  const [due, setDue] = useState<{ due_count: number | null; due_amount: number | null }>({
    due_count: null,
    due_amount: null,
  });

  useEffect(() => {
    api<{ session: SessionStaff }>("/api/session").then((d) => setSession(d.session));
    api<{ pending: InvoiceRecord[] }>("/api/pending").then((d) => setRows(d.pending));
    api<{ due_count: number | null; due_amount: number | null }>("/api/dashboard").then(setDue);
  }, []);

  const hideMoney = session?.effectiveRole === "user" || session?.effectiveRole === "qc";

  return (
    <AppShell>
      <main className="page grid">
        <div>
          <h1>Pending with Me</h1>
          <p className="muted">
            Clear an invoice in one click. Anyone in this role can act on the queue.
          </p>
        </div>
        {!hideMoney && due.due_count != null && (
          <div className="kpi">
            <div className="card">
              <div className="muted">Pending with me</div>
              <strong style={{ fontSize: 28 }}>{rows.length}</strong>
            </div>
            <div className="card">
              <div className="muted">Cleared & due for payment</div>
              <strong style={{ fontSize: 28 }}>{due.due_count}</strong>
            </div>
            <div className="card">
              <div className="muted">Due payable amount</div>
              <strong style={{ fontSize: 28 }}>{money(due.due_amount)}</strong>
            </div>
          </div>
        )}
        {rows.length === 0 && <div className="card">No invoices waiting with you.</div>}
        {rows.map((row) => (
          <Link key={row.id} href={`/invoices/${row.id}`} className="card" style={{ textDecoration: "none" }}>
            <div className="row" style={{ justifyContent: "space-between" }}>
              <strong>
                {row.vendor_name} · {row.invoice_no}
              </strong>
              <span className={`badge badge-${row.grn_status === "registered" ? "registered" : row.grn_status === "cancelled" ? "cancelled" : "pending"}`}>
                {row.grn_number} · {grnStatusLabel(row.grn_status)}
              </span>
            </div>
            <div className="muted">
              {stageLabel(row.stage)} · Invoice date {row.invoice_date} · Store receipt{" "}
              {row.store_receipt_date ?? "—"}
            </div>
            {row.has_partial_acceptance && (
              <div className="banner banner-partial" style={{ marginTop: 8 }}>
                PARTIAL ACCEPTANCE / SHORTAGE / QC REJECTION — REVIEW PAYABLE QTY BEFORE PAYMENT
              </div>
            )}
            {!hideMoney && <div>Gross {money(row.gross_total)}</div>}
          </Link>
        ))}
      </main>
    </AppShell>
  );
}
