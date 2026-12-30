"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { AppShell } from "@/components/AppShell";
import { api } from "@/lib/client";
import type { ExtractedInvoice } from "@/lib/types";

type ItemForm = {
  description: string;
  hsn: string;
  qty: string;
  unit: string;
  rate: string;
  discount_pct: string;
  taxable: string;
};

const emptyItem = (): ItemForm => ({
  description: "",
  hsn: "",
  qty: "1",
  unit: "Nos",
  rate: "",
  discount_pct: "0",
  taxable: "",
});

export default function StoreLogPage() {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [warnings, setWarnings] = useState<string[]>([]);
  const [vendorName, setVendorName] = useState("");
  const [gstin, setGstin] = useState("");
  const [invoiceNo, setInvoiceNo] = useState("");
  const [invoiceDate, setInvoiceDate] = useState("");
  const [poNo, setPoNo] = useState("");
  const [proforma, setProforma] = useState(false);
  const [delivery, setDelivery] = useState<"with_invoice" | "earlier_challan">("with_invoice");
  const [receiptDate, setReceiptDate] = useState("");
  const [notes, setNotes] = useState("");
  const [challanNo, setChallanNo] = useState("");
  const [challanDate, setChallanDate] = useState("");
  const [freight, setFreight] = useState("0");
  const [taxable, setTaxable] = useState("");
  const [cgst, setCgst] = useState("");
  const [sgst, setSgst] = useState("");
  const [igst, setIgst] = useState("0");
  const [gross, setGross] = useState("");
  const [items, setItems] = useState<ItemForm[]>([emptyItem()]);

  async function runOcr(selected: File) {
    setBusy(true);
    setError("");
    try {
      const form = new FormData();
      form.set("file", selected);
      const data = await api<{ extracted: ExtractedInvoice }>("/api/ocr", {
        method: "POST",
        body: form,
      });
      const ex = data.extracted;
      setWarnings(ex.warnings);
      if (ex.vendor_name) setVendorName(ex.vendor_name);
      if (ex.vendor_gstin) setGstin(ex.vendor_gstin);
      if (ex.invoice_no) setInvoiceNo(ex.invoice_no);
      if (ex.invoice_date) setInvoiceDate(ex.invoice_date);
      setPoNo(ex.po_no ?? "");
      setProforma(ex.is_proforma);
      if (ex.challan_no) setChallanNo(ex.challan_no);
      if (ex.challan_date) setChallanDate(ex.challan_date);
      if (ex.freight != null) setFreight(String(ex.freight));
      if (ex.taxable_value != null) setTaxable(String(ex.taxable_value));
      if (ex.cgst != null) setCgst(String(ex.cgst));
      if (ex.sgst != null) setSgst(String(ex.sgst));
      if (ex.igst != null) setIgst(String(ex.igst));
      if (ex.gross_total != null) setGross(String(ex.gross_total));
      if (ex.items.length) {
        setItems(
          ex.items.map((item) => ({
            description: item.description,
            hsn: item.hsn ?? "",
            qty: String(item.qty),
            unit: item.unit ?? "",
            rate: item.rate != null ? String(item.rate) : "",
            discount_pct: String(item.discount_pct ?? 0),
            taxable: item.taxable != null ? String(item.taxable) : "",
          })),
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "OCR failed");
    } finally {
      setBusy(false);
    }
  }

  async function save(send: boolean) {
    setBusy(true);
    setError("");
    try {
      const payload = {
        vendor_gstin: gstin,
        vendor_name: vendorName,
        invoice_no: invoiceNo,
        invoice_date: invoiceDate,
        po_no: poNo || null,
        is_proforma: proforma,
        delivery_mode: delivery,
        store_receipt_date: receiptDate,
        store_notes: notes,
        freight: Number(freight || 0),
        taxable_value: Number(taxable || 0),
        cgst: Number(cgst || 0),
        sgst: Number(sgst || 0),
        igst: Number(igst || 0),
        gross_total: Number(gross || 0),
        send_to_user: send,
        challans: challanNo ? [{ challan_no: challanNo, challan_date: challanDate || null }] : [],
        items: items
          .filter((item) => item.description.trim())
          .map((item) => ({
            description: item.description,
            hsn: item.hsn,
            qty: Number(item.qty || 0),
            unit: item.unit,
            rate: Number(item.rate || 0),
            discount_pct: Number(item.discount_pct || 0),
            taxable: Number(item.taxable || 0),
            line_total: Number(item.taxable || 0),
          })),
      };
      const form = new FormData();
      form.set("payload", JSON.stringify(payload));
      if (file) form.set("file", file);
      const data = await api<{ invoice: { id: string } }>("/api/invoices", {
        method: "POST",
        body: form,
      });
      router.push(`/invoices/${data.invoice.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell>
      <main className="page grid">
        <div>
          <h1>Store log invoice</h1>
          <p className="muted">
            Upload the PDF or photo. OCR fills the form; you can edit every field. Store can see rates.
            A unique GRN is generated as soon as the invoice is logged.
          </p>
        </div>
        <div className="card">
          <div className="field">
            <label>Invoice PDF or photo</label>
            <input
              type="file"
              accept="application/pdf,image/*"
              onChange={(e) => {
                const selected = e.target.files?.[0] ?? null;
                setFile(selected);
                if (selected) void runOcr(selected);
              }}
            />
          </div>
          {busy && <p>Reading invoice…</p>}
          {warnings.map((w) => (
            <div key={w} className="badge badge-pending">{w}</div>
          ))}
          {proforma && <div className="banner banner-proforma">Proforma invoice detected</div>}
        </div>
        <div className="card grid grid-2">
          <div className="field"><label>Vendor name</label><input value={vendorName} onChange={(e) => setVendorName(e.target.value)} /></div>
          <div className="field"><label>Vendor GSTIN</label><input value={gstin} onChange={(e) => setGstin(e.target.value.toUpperCase())} /></div>
          <div className="field"><label>Invoice No.</label><input value={invoiceNo} onChange={(e) => setInvoiceNo(e.target.value)} /></div>
          <div className="field"><label>Invoice date</label><input type="date" value={invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)} /></div>
          <div className="field"><label>PO No. (blank / Phone = no PO)</label><input value={poNo} onChange={(e) => setPoNo(e.target.value)} /></div>
          <div className="field"><label>Store Receipt / GRN Date</label><input type="date" value={receiptDate} onChange={(e) => setReceiptDate(e.target.value)} /></div>
          <div className="field">
            <label>Material Delivery Mode</label>
            <select value={delivery} onChange={(e) => setDelivery(e.target.value as typeof delivery)}>
              <option value="with_invoice">Material Received with Invoice</option>
              <option value="earlier_challan">Material Received Earlier (Challan Verified)</option>
            </select>
          </div>
          <div className="field"><label>Challan No.</label><input value={challanNo} onChange={(e) => setChallanNo(e.target.value)} /></div>
          <div className="field"><label>Challan Date</label><input type="date" value={challanDate} onChange={(e) => setChallanDate(e.target.value)} /></div>
          <div className="field"><label>Store notes</label><input value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
        </div>
        <div className="card table-wrap">
          <h2>Line items (rates visible to Store)</h2>
          <table>
            <thead>
              <tr>
                <th>Description</th><th>HSN</th><th>Qty</th><th>Unit</th><th>Rate</th><th>Disc %</th><th>Taxable</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item, index) => (
                <tr key={index}>
                  {(["description", "hsn", "qty", "unit", "rate", "discount_pct", "taxable"] as const).map((key) => (
                    <td key={key}>
                      <input
                        value={item[key]}
                        onChange={(e) =>
                          setItems((prev) => prev.map((row, i) => (i === index ? { ...row, [key]: e.target.value } : row)))
                        }
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <button className="btn" onClick={() => setItems((prev) => [...prev, emptyItem()])}>Add item</button>
        </div>
        <div className="card grid grid-3">
          <div className="field"><label>Freight</label><input value={freight} onChange={(e) => setFreight(e.target.value)} /></div>
          <div className="field"><label>Taxable</label><input value={taxable} onChange={(e) => setTaxable(e.target.value)} /></div>
          <div className="field"><label>CGST</label><input value={cgst} onChange={(e) => setCgst(e.target.value)} /></div>
          <div className="field"><label>SGST</label><input value={sgst} onChange={(e) => setSgst(e.target.value)} /></div>
          <div className="field"><label>IGST</label><input value={igst} onChange={(e) => setIgst(e.target.value)} /></div>
          <div className="field"><label>Gross total</label><input value={gross} onChange={(e) => setGross(e.target.value)} /></div>
        </div>
        {error && <div className="banner banner-cancel">{error}</div>}
        <div className="action-bar">
          <button className="btn" disabled={busy} onClick={() => save(false)}>Save Store log</button>
          <button className="btn btn-primary" disabled={busy} onClick={() => save(true)}>Send to User</button>
        </div>
      </main>
    </AppShell>
  );
}
