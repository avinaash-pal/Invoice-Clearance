"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { api, money } from "@/lib/client";
import {
  grnStatusLabel,
  stageLabel,
  type InvoiceDetail,
  type SessionStaff,
  type Staff,
} from "@/lib/types";

export default function InvoicePage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [invoice, setInvoice] = useState<InvoiceDetail | null>(null);
  const [session, setSession] = useState<SessionStaff | null>(null);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [remarks, setRemarks] = useState("");
  const [error, setError] = useState("");
  const [qty, setQty] = useState<Record<string, { accepted: string; short: string; note: string }>>({});

  async function load() {
    const data = await api<{ invoice: InvoiceDetail }>(`/api/invoices/${params.id}`);
    setInvoice(data.invoice);
    const next: typeof qty = {};
    for (const item of data.invoice.items) {
      next[item.id] = {
        accepted: String(item.accepted_qty_qc ?? item.accepted_qty_user ?? item.qty),
        short: String(item.rejected_qty_qc ?? item.short_qty_user ?? 0),
        note: item.qc_note ?? item.user_note ?? "",
      };
    }
    setQty(next);
  }

  useEffect(() => {
    api<{ session: SessionStaff; staff: Staff[] }>("/api/session").then((d) => {
      setSession(d.session);
      setStaff(d.staff);
    });
    load().catch((err: Error) => setError(err.message));
  }, [params.id]);

  const hideMoney = session?.effectiveRole === "user" || session?.effectiveRole === "qc";
  const role = session?.effectiveRole;
  const actingStage = invoice?.stage === "held" ? invoice.held_from_stage : invoice?.stage;
  const canAct =
    !!session &&
    !!invoice &&
    invoice.stage !== "cleared" &&
    invoice.stage !== "rejected" &&
    (session.role === "admin" && !session.previewRole
      ? true
      : (role === "store" && actingStage === "store_draft") ||
        (role === "user" && actingStage === "pending_user") ||
        (role === "qc" && actingStage === "pending_qc") ||
        (role === "purchaser" && actingStage === "pending_purchaser") ||
        (role === "manager" && actingStage === "pending_manager") ||
        (role === "accounts" && actingStage === "pending_accounts"));

  const pingTarget = useMemo(() => {
    if (!invoice) return null;
    const nextRole =
      invoice.stage === "pending_user"
        ? "user"
        : invoice.stage === "pending_qc"
          ? "qc"
          : invoice.stage === "pending_purchaser"
            ? "purchaser"
            : invoice.stage === "pending_manager"
              ? "manager"
              : invoice.stage === "pending_accounts"
                ? "accounts"
                : invoice.stage === "store_draft"
                  ? "store"
                  : null;
    return staff.find((s) => s.role === nextRole) ?? null;
  }, [invoice, staff]);

  async function act(action: string) {
    if (!invoice) return;
    setError("");
    try {
      const items = invoice.items.map((item) => ({
        id: item.id,
        accepted_qty: Number(qty[item.id]?.accepted ?? item.qty),
        short_qty: Number(qty[item.id]?.short ?? 0),
        rejected_qty: Number(qty[item.id]?.short ?? 0),
        note: qty[item.id]?.note || remarks,
      }));
      await api(`/api/invoices/${invoice.id}/action`, {
        method: "POST",
        body: JSON.stringify({ action, remarks, items }),
      });
      router.push("/pending");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed");
    }
  }

  function ping() {
    if (!invoice || !pingTarget?.whatsapp) return;
    const hide = pingTarget.role === "user" || pingTarget.role === "qc";
    const text = [
      "Raj Engineering Services — Vendor Invoice Clearance",
      `Vendor: ${invoice.vendor_name}`,
      `Invoice No: ${invoice.invoice_no}`,
      `GRN: ${invoice.grn_number}`,
      hide ? "Please verify quantity. Rates are not included." : "Please review and approve.",
      `${window.location.origin}/invoices/${invoice.id}`,
    ].join("\n");
    const digits = pingTarget.whatsapp.replace(/[^\d]/g, "");
    window.open(`https://wa.me/${digits}?text=${encodeURIComponent(text)}`, "_blank");
  }

  if (!invoice) {
    return (
      <AppShell>
        <main className="page">{error || "Loading invoice…"}</main>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <main className="page grid">
        {invoice.has_partial_acceptance && (
          <div className="banner banner-partial">
            PARTIAL ACCEPTANCE / SHORTAGE / QC REJECTION — REVIEW PAYABLE QTY BEFORE PAYMENT
            <div style={{ fontWeight: 500, marginTop: 6 }}>{invoice.partial_summary}</div>
          </div>
        )}
        {invoice.is_proforma && (
          <div className="banner banner-proforma">PROFORMA INVOICE — confirm tax invoice before payment</div>
        )}
        {invoice.grn_status === "cancelled" && (
          <div className="banner banner-cancel">
            GRN {invoice.grn_number} is Cancelled (Non-Usable). This number can never be reused.
            {invoice.grn_cancel_reason ? ` Reason: ${invoice.grn_cancel_reason}` : ""}
          </div>
        )}
        <div className="card">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <div>
              <h1>
                {invoice.vendor_name} · {invoice.invoice_no}
              </h1>
              <p className="muted">
                {stageLabel(invoice.stage)} · FY {invoice.financial_year} · GSTIN {invoice.vendor_gstin}
              </p>
            </div>
            <span className={`badge badge-${invoice.grn_status === "registered" ? "registered" : invoice.grn_status === "cancelled" ? "cancelled" : "pending"}`}>
              {invoice.grn_number} · {grnStatusLabel(invoice.grn_status)}
            </span>
          </div>
          <div className="grid grid-3">
            <div><div className="muted">Invoice date</div>{invoice.invoice_date}</div>
            <div><div className="muted">Store receipt / GRN date</div>{invoice.store_receipt_date ?? "—"}</div>
            <div><div className="muted">Due date</div>{invoice.due_date ?? "—"}</div>
            <div><div className="muted">Delivery mode</div>{invoice.delivery_mode === "earlier_challan" ? "Material Received Earlier (Challan Verified)" : "Material Received with Invoice"}</div>
            <div><div className="muted">PO No.</div>{invoice.po_no || "No PO"}</div>
            <div><div className="muted">Challan</div>{invoice.challans.map((c) => `${c.challan_no} ${c.challan_date ?? ""}`).join(", ") || "—"}</div>
          </div>
          {invoice.store_notes && <p>Store notes: {invoice.store_notes}</p>}
          <div className="row" style={{ marginTop: 10 }}>
            <Link className="btn" href={`/invoices/${invoice.id}/slip`}>
              {hideMoney ? "Print / Save Price-Free Slip" : "Print / Save Slip"}
            </Link>
            {pingTarget?.whatsapp && (
              <button className="btn" onClick={ping}>Ping on WhatsApp</button>
            )}
          </div>
        </div>

        {!hideMoney && invoice.file_url && (
          <div className="card">
            <h2>Original invoice</h2>
            <iframe className="pdf-frame" src={invoice.file_url} title="Invoice PDF" />
            <p className="muted">Store, Purchaser, Manager and Accounts can open the original PDF with rates.</p>
          </div>
        )}
        {hideMoney && (
          <div className="card">
            <h2>Price-Free Verification Card</h2>
            <p className="muted">Rates, amounts, GST totals and the original PDF are hidden for User and QC.</p>
          </div>
        )}

        <div className="card table-wrap">
          <h2>Items</h2>
          <table>
            <thead>
              <tr>
                <th>Description</th>
                <th>HSN</th>
                <th>Qty</th>
                <th>Unit</th>
                {!hideMoney && <th>Rate</th>}
                {!hideMoney && <th>Disc %</th>}
                {!hideMoney && <th>Taxable</th>}
                <th>Accepted / Short</th>
              </tr>
            </thead>
            <tbody>
              {invoice.items.map((item) => (
                <tr key={item.id}>
                  <td>
                    {item.description}
                    {(item.short_qty_user || item.rejected_qty_qc) ? (
                      <div className="badge badge-partial">SHORT / REJECTED</div>
                    ) : null}
                    {item.user_note && <div className="muted">User: {item.user_note}</div>}
                    {item.qc_note && <div className="muted">QC: {item.qc_note}</div>}
                  </td>
                  <td>{item.hsn}</td>
                  <td>{item.qty}</td>
                  <td>{item.unit}</td>
                  {!hideMoney && <td>{item.rate}</td>}
                  {!hideMoney && <td>{item.discount_pct}</td>}
                  {!hideMoney && <td>{item.taxable}</td>}
                  <td>
                    {(role === "user" || role === "qc") && invoice.stage !== "cleared" ? (
                      <div className="grid">
                        <input
                          value={qty[item.id]?.accepted ?? ""}
                          onChange={(e) =>
                            setQty((prev) => ({
                              ...prev,
                              [item.id]: { ...prev[item.id], accepted: e.target.value },
                            }))
                          }
                        />
                        <input
                          value={qty[item.id]?.short ?? ""}
                          onChange={(e) =>
                            setQty((prev) => ({
                              ...prev,
                              [item.id]: { ...prev[item.id], short: e.target.value },
                            }))
                          }
                        />
                        <input
                          placeholder="Note"
                          value={qty[item.id]?.note ?? ""}
                          onChange={(e) =>
                            setQty((prev) => ({
                              ...prev,
                              [item.id]: { ...prev[item.id], note: e.target.value },
                            }))
                          }
                        />
                      </div>
                    ) : (
                      <span>
                        Billed {item.qty} · Accepted {item.accepted_qty_qc ?? item.accepted_qty_user ?? item.qty} · Short/Rejected {item.rejected_qty_qc ?? item.short_qty_user ?? 0}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {!hideMoney && (
          <div className="card">
            <h2>Amounts</h2>
            <div className="grid grid-3">
              <div>Freight {money(invoice.freight)}</div>
              <div>Taxable {money(invoice.taxable_value)}</div>
              <div>CGST {money(invoice.cgst)}</div>
              <div>SGST {money(invoice.sgst)}</div>
              <div>IGST {money(invoice.igst)}</div>
              <div>Gross {money(invoice.gross_total)}</div>
            </div>
            {invoice.gst_check && <p>{invoice.gst_check.message}</p>}
            {invoice.duplicate && <p className="banner banner-cancel">Duplicate invoice warning</p>}
            {invoice.has_partial_acceptance && (
              <p>Recommended payable after shortage: {money(invoice.recommended_payable)}</p>
            )}
            {invoice.tds_note && <p>TDS note: {invoice.tds_note}</p>}
          </div>
        )}

        <div className="card">
          <h2>Approval trail</h2>
          {invoice.approvals.map((row) => (
            <div key={row.id} className="muted">
              {row.created_at} · {row.staff_name} ({row.role}) · {row.action}
              {row.remarks ? ` — ${row.remarks}` : ""}
            </div>
          ))}
        </div>

        {role === "qc" && (
          <div className="card no-print">
            <h2>QC inspection photo</h2>
            <input
              type="file"
              accept="image/*"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const form = new FormData();
                form.set("file", file);
                await api(`/api/invoices/${invoice.id}/qc-photo`, { method: "POST", body: form });
                await load();
              }}
            />
          </div>
        )}

        {error && <div className="banner banner-cancel">{error}</div>}

        {canAct && (
          <div className="card no-print">
            <div className="field">
              <label>Remarks / reason</label>
              <textarea value={remarks} onChange={(e) => setRemarks(e.target.value)} rows={3} />
            </div>
            <div className="action-bar">
              {invoice.stage === "store_draft" && (
                <button className="btn btn-primary" onClick={() => act("send_to_user")}>Send to User</button>
              )}
              {invoice.stage === "pending_accounts" ? (
                <button className="btn btn-primary" onClick={() => act("clear_for_payment")}>Clear for Payment</button>
              ) : invoice.stage !== "store_draft" ? (
                <button className="btn btn-primary" onClick={() => act("clear")}>Clear</button>
              ) : null}
              {(role === "user" || role === "qc") && (
                <button className="btn btn-warn" onClick={() => act("clear_partial")}>
                  Clear with Partial Acceptance / Shortage
                </button>
              )}
              <button className="btn" onClick={() => act("hold")}>Hold</button>
              <button className="btn" onClick={() => act("send_back")}>Send Back</button>
              <button className="btn btn-danger" onClick={() => act("reject")}>Reject</button>
            </div>
          </div>
        )}
      </main>
    </AppShell>
  );
}
