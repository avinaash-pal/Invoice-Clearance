"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { api, money } from "@/lib/client";
import { grnStatusLabel } from "@/lib/types";

type PayRow = {
  id: string;
  vendor_name: string;
  vendor_gstin: string;
  invoice_no: string;
  store_receipt_date: string | null;
  due_date: string | null;
  days_to_due: number | null;
  gross_total: number;
  paid_amount: number;
  balance_due: number;
  payment_status: string;
  has_partial_acceptance: boolean;
  grn_number: string;
  grn_status: "pending_approval" | "registered" | "cancelled";
};

export default function PaymentsPage() {
  const [all, setAll] = useState<PayRow[]>([]);
  const [due, setDue] = useState<PayRow[]>([]);
  const [dueAmount, setDueAmount] = useState(0);
  const [paying, setPaying] = useState<PayRow | null>(null);
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState("");
  const [mode, setMode] = useState("NEFT");
  const [utr, setUtr] = useState("");
  const [error, setError] = useState("");

  async function load() {
    const a = await api<{ invoices: PayRow[] }>("/api/payments");
    const d = await api<{ invoices: PayRow[]; due_amount: number }>("/api/payments?due=1");
    setAll(a.invoices);
    setDue(d.invoices);
    setDueAmount(d.due_amount);
  }

  useEffect(() => {
    load().catch((err: Error) => setError(err.message));
  }, []);

  async function record() {
    if (!paying) return;
    await api("/api/payments", {
      method: "POST",
      body: JSON.stringify({
        invoiceId: paying.id,
        amount: Number(amount),
        payment_date: date,
        mode,
        utr,
      }),
    });
    setPaying(null);
    await load();
  }

  function table(rows: PayRow[]) {
    return (
      <div className="card table-wrap">
        <table>
          <thead>
            <tr>
              <th>GRN</th>
              <th>Vendor</th>
              <th>Invoice</th>
              <th>Receipt</th>
              <th>Due</th>
              <th>Days</th>
              <th>Gross</th>
              <th>Paid</th>
              <th>Balance</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td>
                  <Link href={`/invoices/${row.id}`}>{row.grn_number}</Link>
                  <div className="muted">{grnStatusLabel(row.grn_status)}</div>
                  {row.has_partial_acceptance && (
                    <div className="badge badge-partial">PARTIAL / SHORTAGE / QC REJECTION</div>
                  )}
                </td>
                <td>
                  {row.vendor_name}
                  <div className="muted">{row.vendor_gstin}</div>
                </td>
                <td>{row.invoice_no}</td>
                <td>{row.store_receipt_date}</td>
                <td>{row.due_date}</td>
                <td>
                  {row.days_to_due == null
                    ? "—"
                    : row.days_to_due < 0
                      ? `${Math.abs(row.days_to_due)} overdue`
                      : row.days_to_due === 0
                        ? "Due today"
                        : `${row.days_to_due} left`}
                </td>
                <td>{money(row.gross_total)}</td>
                <td>{money(row.paid_amount)}</td>
                <td>{money(row.balance_due)}</td>
                <td>
                  <span className={`badge ${row.payment_status === "Overdue" || (row.days_to_due != null && row.days_to_due < 0 && row.balance_due > 0) ? "badge-overdue" : row.payment_status === "Due Today" ? "badge-due" : row.payment_status === "Paid" ? "badge-paid" : ""}`}>
                    {row.payment_status}
                    {row.payment_status === "Partially Paid" && row.days_to_due != null && row.days_to_due < 0
                      ? " · Overdue"
                      : ""}
                  </span>
                </td>
                <td>
                  {row.balance_due > 0 && (
                    <button
                      className="btn"
                      onClick={() => {
                        setPaying(row);
                        setAmount(String(row.balance_due));
                        setDate(new Date().toISOString().slice(0, 10));
                      }}
                    >
                      Record Payment
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <AppShell>
      <main className="page grid">
        <h1>Payment queues</h1>
        {error && <div className="banner banner-cancel">{error}</div>}
        <div className="kpi">
          <div className="card">
            <div className="muted">Cleared & due count</div>
            <strong style={{ fontSize: 28 }}>{due.length}</strong>
          </div>
          <div className="card">
            <div className="muted">Due payable amount</div>
            <strong style={{ fontSize: 28 }}>{money(dueAmount)}</strong>
          </div>
          <div className="card">
            <a className="btn" href="/api/payments/export?due=1">Export due to Excel</a>
            <a className="btn" href="/api/payments/export">Export all cleared</a>
          </div>
        </div>
        <h2>Cleared & Due for Payment</h2>
        <p className="muted">Accounts-cleared invoices with unpaid balance and due date today or earlier, most overdue first.</p>
        {table(due)}
        <h2>Cleared for Payment (All)</h2>
        {table(all)}
        {paying && (
          <div className="modal-backdrop">
            <div className="modal">
              <h2>Record payment</h2>
              {paying.has_partial_acceptance && (
                <div className="banner banner-partial">Review payable qty before payment</div>
              )}
              <div className="field"><label>Amount</label><input value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
              <div className="field"><label>Payment Date</label><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
              <div className="field"><label>Mode</label><input value={mode} onChange={(e) => setMode(e.target.value)} /></div>
              <div className="field"><label>UTR / reference</label><input value={utr} onChange={(e) => setUtr(e.target.value)} /></div>
              <div className="row">
                <button className="btn btn-primary" onClick={() => record().catch((err: Error) => setError(err.message))}>Save payment</button>
                <button className="btn" onClick={() => setPaying(null)}>Cancel</button>
              </div>
            </div>
          </div>
        )}
      </main>
    </AppShell>
  );
}
