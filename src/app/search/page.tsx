"use client";

import Link from "next/link";
import { useState } from "react";
import { AppShell } from "@/components/AppShell";
import { api, money } from "@/lib/client";
import { grnStatusLabel, stageLabel, type InvoiceRecord } from "@/lib/types";

export default function SearchPage() {
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<InvoiceRecord[]>([]);

  async function run() {
    const data = await api<{ invoices: InvoiceRecord[] }>(`/api/search?q=${encodeURIComponent(q)}`);
    setRows(data.invoices);
  }

  return (
    <AppShell>
      <main className="page grid">
        <h1>Search invoices & GRNs</h1>
        <div className="row">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="GRN, invoice no, vendor, GSTIN, PO"
            style={{ minHeight: 44, flex: 1, borderRadius: 10, border: "1px solid #d9d1c3", padding: "8px 10px" }}
          />
          <button className="btn btn-primary" onClick={() => run()}>Search</button>
        </div>
        {rows.map((row) => (
          <Link key={row.id} href={`/invoices/${row.id}`} className="card" style={{ textDecoration: "none" }}>
            <strong>{row.grn_number}</strong> · {grnStatusLabel(row.grn_status)}
            <div>{row.vendor_name} · {row.invoice_no} · {stageLabel(row.stage)}</div>
            {row.has_partial_acceptance && (
              <div className="badge badge-partial">PARTIAL ACCEPTANCE / SHORTAGE / QC REJECTION</div>
            )}
            {row.gross_total != null && row.gross_total !== 0 && <div>{money(row.gross_total)}</div>}
          </Link>
        ))}
      </main>
    </AppShell>
  );
}
