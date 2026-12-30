"use client";

import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { api, money } from "@/lib/client";
import { grnStatusLabel, type InvoiceDetail, type SessionStaff } from "@/lib/types";

export default function SlipPage() {
  const params = useParams<{ id: string }>();
  const [invoice, setInvoice] = useState<InvoiceDetail | null>(null);
  const [session, setSession] = useState<SessionStaff | null>(null);

  useEffect(() => {
    api<{ session: SessionStaff }>("/api/session").then((d) => setSession(d.session));
    api<{ invoice: InvoiceDetail }>(`/api/invoices/${params.id}`).then((d) => setInvoice(d.invoice));
  }, [params.id]);

  if (!invoice) return <main className="page">Loading slip…</main>;
  const hideMoney = session?.effectiveRole === "user" || session?.effectiveRole === "qc";

  return (
    <main className="page">
      <div className="no-print row" style={{ marginBottom: 12 }}>
        <button className="btn btn-primary" onClick={() => window.print()}>
          Print / Save
        </button>
      </div>
      <article className="card">
        <p className="muted">Raj Engineering Services · GSTIN 24AHMPP4071B1ZJ</p>
        <h1>{hideMoney ? "Price-Free Verification Slip" : "Invoice Clearance Slip"}</h1>
        {invoice.has_partial_acceptance && (
          <div className="banner banner-partial">
            PARTIAL ACCEPTANCE / SHORTAGE / QC REJECTION — REVIEW PAYABLE QTY BEFORE PAYMENT
            <div>{invoice.partial_summary}</div>
          </div>
        )}
        <p>
          <strong>{invoice.grn_number}</strong> · {grnStatusLabel(invoice.grn_status)}
        </p>
        <p>
          Vendor: {invoice.vendor_name}
          <br />
          Invoice No: {invoice.invoice_no} · Date: {invoice.invoice_date}
          <br />
          Store Receipt / GRN Date: {invoice.store_receipt_date}
          <br />
          Delivery: {invoice.delivery_mode === "earlier_challan" ? "Material Received Earlier (Challan Verified)" : "Material Received with Invoice"}
          <br />
          PO: {invoice.po_no || "No PO"}
          <br />
          Challan: {invoice.challans.map((c) => c.challan_no).join(", ") || "—"}
        </p>
        <table>
          <thead>
            <tr>
              <th>Description</th>
              <th>HSN</th>
              <th>Qty</th>
              <th>Unit</th>
              {!hideMoney && <th>Rate</th>}
              {!hideMoney && <th>Amount</th>}
              <th>Accepted</th>
            </tr>
          </thead>
          <tbody>
            {invoice.items.map((item) => (
              <tr key={item.id}>
                <td>{item.description}</td>
                <td>{item.hsn}</td>
                <td>{item.qty}</td>
                <td>{item.unit}</td>
                {!hideMoney && <td>{item.rate}</td>}
                {!hideMoney && <td>{item.taxable}</td>}
                <td>
                  {item.accepted_qty_qc ?? item.accepted_qty_user ?? item.qty}
                  {(item.short_qty_user || item.rejected_qty_qc) ? " · SHORT/REJECTED" : ""}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!hideMoney && <p>Gross total: {money(invoice.gross_total)}</p>}
        {invoice.store_notes && <p>Store notes: {invoice.store_notes}</p>}
      </article>
    </main>
  );
}
