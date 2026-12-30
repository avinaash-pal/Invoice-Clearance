import { sql } from "./db";
import { calculateDueDate, daysToDue, paymentStatus, resolvePaymentTermsDays } from "./due-date";
import { financialYearFromDate, todayIso } from "./fy";
import { allocateGrn, cancelGrn, registerGrn } from "./grn";
import { assertVendorGstin, isCompanyGstin, stateCodeFromGstin } from "./gstin";
import { asBool, asDate, asIso, newId, num, numOrNull } from "./ids";
import { ensureSeeded } from "./seed";
import { MAX_INVOICE_BYTES, MAX_QC_PHOTO_BYTES, normalizeStoredUpload } from "./uploads";
import type {
  Approval,
  Challan,
  DeliveryMode,
  GstCheck,
  InvoiceDetail,
  InvoiceItem,
  InvoiceRecord,
  Payment,
  Role,
  SessionStaff,
  Stage,
} from "./types";
import {
  isPriceHiddenRole,
  nextStage,
  previousStage,
  roleForStage,
} from "./types";

type InvoiceRow = Record<string, unknown>;

function mapInvoice(row: InvoiceRow): InvoiceRecord {
  return {
    id: String(row.id),
    vendor_gstin: String(row.vendor_gstin),
    vendor_name: String(row.vendor_name),
    invoice_no: String(row.invoice_no),
    invoice_date: asDate(row.invoice_date) ?? "",
    financial_year: String(row.financial_year),
    po_no: row.po_no ? String(row.po_no) : null,
    is_proforma: asBool(row.is_proforma),
    delivery_mode: (row.delivery_mode as InvoiceRecord["delivery_mode"]) ?? null,
    store_receipt_date: asDate(row.store_receipt_date),
    store_notes: row.store_notes ? String(row.store_notes) : null,
    payment_terms_days: numOrNull(row.payment_terms_days),
    due_date: asDate(row.due_date),
    freight: num(row.freight),
    taxable_value: num(row.taxable_value),
    cgst: num(row.cgst),
    sgst: num(row.sgst),
    igst: num(row.igst),
    round_off: num(row.round_off),
    gross_total: num(row.gross_total),
    tds_note: row.tds_note ? String(row.tds_note) : null,
    stage: row.stage as Stage,
    held_from_stage: row.held_from_stage ? String(row.held_from_stage) : null,
    has_partial_acceptance: asBool(row.has_partial_acceptance),
    partial_summary: row.partial_summary ? String(row.partial_summary) : null,
    grn_number: String(row.grn_number),
    grn_status: row.grn_status as InvoiceRecord["grn_status"],
    grn_registered_at: asIso(row.grn_registered_at),
    grn_cancelled_at: asIso(row.grn_cancelled_at),
    grn_cancelled_by: row.grn_cancelled_by ? String(row.grn_cancelled_by) : null,
    grn_cancel_reason: row.grn_cancel_reason ? String(row.grn_cancel_reason) : null,
    file_name: row.file_name ? String(row.file_name) : null,
    file_mime: row.file_mime ? String(row.file_mime) : null,
    has_file: Boolean(row.file_name) || asBool(row.has_file),
    qc_photo_name: row.qc_photo_name ? String(row.qc_photo_name) : null,
    has_qc_photo: Boolean(row.qc_photo_name) || asBool(row.has_qc_photo),
    payment_date: asDate(row.payment_date),
    paid_amount: num(row.paid_amount),
    created_by: row.created_by ? String(row.created_by) : null,
    created_at: asIso(row.created_at) ?? "",
    updated_at: asIso(row.updated_at) ?? "",
  };
}

function mapItem(row: InvoiceRow): InvoiceItem {
  return {
    id: String(row.id),
    invoice_id: String(row.invoice_id),
    line_no: num(row.line_no),
    description: String(row.description),
    hsn: row.hsn ? String(row.hsn) : null,
    qty: num(row.qty),
    unit: row.unit ? String(row.unit) : null,
    rate: numOrNull(row.rate),
    discount_pct: num(row.discount_pct),
    taxable: numOrNull(row.taxable),
    gst_rate: numOrNull(row.gst_rate),
    gst_amount: numOrNull(row.gst_amount),
    line_total: numOrNull(row.line_total),
    accepted_qty_user: numOrNull(row.accepted_qty_user),
    short_qty_user: numOrNull(row.short_qty_user),
    user_note: row.user_note ? String(row.user_note) : null,
    accepted_qty_qc: numOrNull(row.accepted_qty_qc),
    rejected_qty_qc: numOrNull(row.rejected_qty_qc),
    qc_note: row.qc_note ? String(row.qc_note) : null,
  };
}

const INVOICE_SELECT = `
  select i.*,
         (i.file_bytes is not null) as has_file,
         (i.qc_photo_bytes is not null) as has_qc_photo
  from invoices i
`;

export async function listInvoices(filter?: {
  stage?: string;
  q?: string;
}): Promise<InvoiceRecord[]> {
  await ensureSeeded();
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (filter?.stage) {
    params.push(filter.stage);
    clauses.push(`i.stage = $${params.length}`);
  }
  if (filter?.q) {
    params.push(`%${filter.q}%`);
    clauses.push(
      `(i.vendor_name ilike $${params.length} or i.invoice_no ilike $${params.length} or i.vendor_gstin ilike $${params.length} or i.grn_number ilike $${params.length} or coalesce(i.po_no,'') ilike $${params.length})`,
    );
  }
  const where = clauses.length ? `where ${clauses.join(" and ")}` : "";
  const rows = await sql<InvoiceRow>(
    `${INVOICE_SELECT} ${where} order by i.updated_at desc`,
    params,
  );
  return rows.map(mapInvoice);
}

export async function pendingForRole(role: Role): Promise<InvoiceRecord[]> {
  await ensureSeeded();
  if (role === "admin") {
    const rows = await sql<InvoiceRow>(
      `${INVOICE_SELECT}
       where i.stage in ('store_draft','pending_user','pending_qc','pending_purchaser','pending_manager','pending_accounts','held')
       order by i.updated_at desc`,
    );
    return rows.map(mapInvoice);
  }
  const stage =
    role === "store"
      ? "store_draft"
      : role === "user"
        ? "pending_user"
        : role === "qc"
          ? "pending_qc"
          : role === "purchaser"
            ? "pending_purchaser"
            : role === "manager"
              ? "pending_manager"
              : role === "accounts"
                ? "pending_accounts"
                : null;
  if (!stage) return [];
  const rows = await sql<InvoiceRow>(
    `${INVOICE_SELECT}
     where i.stage = $1 or (i.stage = 'held' and i.held_from_stage = $1)
     order by i.updated_at desc`,
    [stage],
  );
  return rows.map(mapInvoice);
}

function gstCheck(invoice: InvoiceRecord): GstCheck {
  const vendorState = stateCodeFromGstin(invoice.vendor_gstin);
  const intra = vendorState === "24";
  const expected = intra ? "CGST+SGST" : "IGST";
  const hasCgst = invoice.cgst > 0 || invoice.sgst > 0;
  const hasIgst = invoice.igst > 0;
  const ok = intra ? hasCgst && !hasIgst : hasIgst && !hasCgst;
  return {
    vendor_state: vendorState,
    intra_state: intra,
    expected,
    ok,
    message: ok
      ? `GST split matches ${expected} for state ${vendorState}`
      : `Expected ${expected} for vendor state ${vendorState}`,
  };
}

function recommendedPayable(invoice: InvoiceRecord, items: InvoiceItem[]): number | null {
  if (!invoice.has_partial_acceptance) return invoice.gross_total;
  let billed = 0;
  let accepted = 0;
  for (const item of items) {
    const qty = item.qty || 0;
    const line = item.taxable ?? item.line_total ?? 0;
    billed += line;
    const acceptedQty =
      item.accepted_qty_qc ?? item.accepted_qty_user ?? qty;
    accepted += qty > 0 ? (line * acceptedQty) / qty : 0;
  }
  if (billed <= 0) return invoice.gross_total;
  const ratio = accepted / billed;
  return Math.round(invoice.gross_total * ratio * 100) / 100;
}

export async function getInvoice(id: string): Promise<InvoiceDetail | null> {
  await ensureSeeded();
  const rows = await sql<InvoiceRow>(`${INVOICE_SELECT} where i.id = $1`, [id]);
  if (!rows[0]) return null;
  const invoice = mapInvoice(rows[0]);
  const items = (
    await sql<InvoiceRow>(
      `select * from invoice_items where invoice_id = $1 order by line_no`,
      [id],
    )
  ).map(mapItem);
  const challans = (
    await sql<InvoiceRow>(`select * from challans where invoice_id = $1`, [id])
  ).map(
    (row): Challan => ({
      id: String(row.id),
      invoice_id: String(row.invoice_id),
      challan_no: String(row.challan_no),
      challan_date: asDate(row.challan_date),
    }),
  );
  const approvals = (
    await sql<InvoiceRow>(
      `select * from approvals where invoice_id = $1 order by created_at`,
      [id],
    )
  ).map(
    (row): Approval => ({
      id: String(row.id),
      invoice_id: String(row.invoice_id),
      stage: String(row.stage),
      action: String(row.action),
      staff_id: row.staff_id ? String(row.staff_id) : null,
      staff_name: String(row.staff_name),
      role: String(row.role),
      remarks: row.remarks ? String(row.remarks) : null,
      created_at: asIso(row.created_at) ?? "",
    }),
  );
  const payments = (
    await sql<InvoiceRow>(
      `select * from payments where invoice_id = $1 order by payment_date, created_at`,
      [id],
    )
  ).map(
    (row): Payment => ({
      id: String(row.id),
      invoice_id: String(row.invoice_id),
      amount: num(row.amount),
      payment_date: asDate(row.payment_date) ?? "",
      mode: row.mode ? String(row.mode) : null,
      utr: row.utr ? String(row.utr) : null,
      recorded_by: row.recorded_by ? String(row.recorded_by) : null,
      recorded_by_name: row.recorded_by_name ? String(row.recorded_by_name) : null,
      created_at: asIso(row.created_at) ?? "",
    }),
  );
  const dup = await sql<{ n: string }>(
    `select count(*)::text as n from invoices
     where vendor_gstin = $1 and invoice_no = $2 and financial_year = $3 and id <> $4 and stage <> 'rejected'`,
    [invoice.vendor_gstin, invoice.invoice_no, invoice.financial_year, invoice.id],
  );
  return {
    ...invoice,
    items,
    challans,
    approvals,
    payments,
    gst_check: gstCheck(invoice),
    duplicate: Number(dup[0]?.n ?? 0) > 0,
    recommended_payable: recommendedPayable(invoice, items),
    days_to_due: daysToDue(invoice.due_date),
    payment_status:
      invoice.stage === "cleared"
        ? paymentStatus({
            dueDate: invoice.due_date,
            grossTotal: invoice.gross_total,
            paidAmount: invoice.paid_amount,
          })
        : null,
    file_url: invoice.has_file ? `/api/invoices/${invoice.id}/file` : null,
    qc_photo_url: invoice.has_qc_photo ? `/api/invoices/${invoice.id}/qc-photo` : null,
  };
}

export type StoreLogInput = {
  vendor_gstin: string;
  vendor_name: string;
  invoice_no: string;
  invoice_date: string;
  po_no?: string | null;
  is_proforma?: boolean;
  delivery_mode: DeliveryMode;
  store_receipt_date: string;
  store_notes?: string | null;
  payment_terms_days?: number | null;
  freight?: number;
  taxable_value?: number;
  cgst?: number;
  sgst?: number;
  igst?: number;
  round_off?: number;
  gross_total?: number;
  tds_note?: string | null;
  items: Array<{
    description: string;
    hsn?: string | null;
    qty: number;
    unit?: string | null;
    rate?: number | null;
    discount_pct?: number;
    taxable?: number | null;
    gst_rate?: number | null;
    gst_amount?: number | null;
    line_total?: number | null;
  }>;
  challans?: Array<{ challan_no: string; challan_date?: string | null }>;
  file?: { name: string; mime: string; bytes: Buffer } | null;
  send_to_user?: boolean;
};

async function lookupTerms(vendorGstin: string, poNo: string | null, invoiceDays?: number | null) {
  const vendor = await sql<{ default_credit_days: number }>(
    `select default_credit_days from vendors where gstin = $1`,
    [vendorGstin],
  );
  let poDays: number | null = null;
  if (poNo) {
    const po = await sql<{ payment_terms_days: number | null }>(
      `select payment_terms_days from purchase_orders where po_no = $1`,
      [poNo],
    );
    poDays = po[0]?.payment_terms_days ?? null;
  }
  return resolvePaymentTermsDays({
    poPaymentTermsDays: poDays,
    invoicePaymentTermsDays: invoiceDays,
    vendorDefaultCreditDays: vendor[0]?.default_credit_days ?? 0,
  });
}

async function upsertVendor(gstin: string, name: string) {
  await sql(
    `insert into vendors (gstin, name, state_code, default_credit_days)
     values ($1, $2, $3, 0)
     on conflict (gstin) do update set name = excluded.name`,
    [gstin, name, stateCodeFromGstin(gstin)],
  );
}

async function writeItems(
  invoiceId: string,
  items: StoreLogInput["items"],
  q: typeof sql = sql,
) {
  await q(`delete from invoice_items where invoice_id = $1`, [invoiceId]);
  let line = 1;
  for (const item of items) {
    await q(
      `insert into invoice_items (
        id, invoice_id, line_no, description, hsn, qty, unit, rate, discount_pct,
        taxable, gst_rate, gst_amount, line_total
      ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
      [
        newId("itm"),
        invoiceId,
        line++,
        item.description,
        item.hsn ?? null,
        item.qty,
        item.unit ?? null,
        item.rate ?? null,
        item.discount_pct ?? 0,
        item.taxable ?? null,
        item.gst_rate ?? null,
        item.gst_amount ?? null,
        item.line_total ?? null,
      ],
    );
  }
}

async function writeChallans(
  invoiceId: string,
  challans: StoreLogInput["challans"],
  q: typeof sql = sql,
) {
  await q(`delete from challans where invoice_id = $1`, [invoiceId]);
  for (const challan of challans ?? []) {
    if (!challan.challan_no?.trim()) continue;
    await q(
      `insert into challans (id, invoice_id, challan_no, challan_date) values ($1,$2,$3,$4)`,
      [newId("ch"), invoiceId, challan.challan_no.trim(), challan.challan_date || null],
    );
  }
}

async function addApproval(
  invoiceId: string,
  stage: string,
  action: string,
  staff: SessionStaff,
  remarks?: string | null,
) {
  await sql(
    `insert into approvals (id, invoice_id, stage, action, staff_id, staff_name, role, remarks)
     values ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [
      newId("apr"),
      invoiceId,
      stage,
      action,
      staff.id,
      staff.name,
      staff.effectiveRole,
      remarks ?? null,
    ],
  );
}

async function notifyRole(role: string, invoiceId: string, title: string, body: string) {
  await sql(
    `insert into notifications (id, role, invoice_id, title, body) values ($1,$2,$3,$4,$5)`,
    [newId("ntf"), role, invoiceId, title, body],
  );
}

export async function createStoreInvoice(
  input: StoreLogInput,
  staff: SessionStaff,
): Promise<InvoiceDetail> {
  await ensureSeeded();
  const gstin = assertVendorGstin(input.vendor_gstin);
  if (isCompanyGstin(gstin)) {
    throw new Error("RES GSTIN cannot be used as a vendor GSTIN");
  }
  const invoiceNo = input.invoice_no.trim();
  if (!invoiceNo) throw new Error("Invoice number is required");
  const fy = financialYearFromDate(input.invoice_date);
  const dup = await sql<{ id: string }>(
    `select id from invoices
     where vendor_gstin = $1 and invoice_no = $2 and financial_year = $3 and stage <> 'rejected'`,
    [gstin, invoiceNo, fy],
  );
  if (dup[0]) {
    throw new Error(
      `Duplicate invoice: ${gstin} / ${invoiceNo} / FY ${fy} already exists`,
    );
  }
  if (!input.store_receipt_date) {
    throw new Error("Store Receipt / GRN Date is required");
  }
  const file = normalizeStoredUpload(input.file, {
    maxBytes: MAX_INVOICE_BYTES,
    allowPdf: true,
  });
  await upsertVendor(gstin, input.vendor_name.trim() || "Unknown vendor");
  const poNo = input.po_no?.trim() ? input.po_no.trim() : null;
  const terms = await lookupTerms(gstin, poNo, input.payment_terms_days);
  const due = calculateDueDate(input.store_receipt_date, terms);
  const id = newId("inv");
  const grnNumber = await allocateGrn(fy, id);
  const stage: Stage = input.send_to_user ? "pending_user" : "store_draft";
  await sql(
    `insert into invoices (
      id, vendor_gstin, vendor_name, invoice_no, invoice_date, financial_year, po_no,
      is_proforma, delivery_mode, store_receipt_date, store_notes, payment_terms_days, due_date,
      freight, taxable_value, cgst, sgst, igst, round_off, gross_total, tds_note, stage,
      grn_number, grn_status, file_name, file_mime, file_bytes, created_by
    ) values (
      $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,
      'pending_approval',$24,$25,$26,$27
    )`,
    [
      id,
      gstin,
      input.vendor_name.trim(),
      invoiceNo,
      input.invoice_date,
      fy,
      poNo,
      Boolean(input.is_proforma),
      input.delivery_mode,
      input.store_receipt_date,
      input.store_notes ?? null,
      terms,
      due,
      input.freight ?? 0,
      input.taxable_value ?? 0,
      input.cgst ?? 0,
      input.sgst ?? 0,
      input.igst ?? 0,
      input.round_off ?? 0,
      input.gross_total ?? 0,
      input.tds_note ?? null,
      stage,
      grnNumber,
      file?.name ?? null,
      file?.mime ?? null,
      file?.bytes ?? null,
      staff.id,
    ],
  );
  await writeItems(id, input.items);
  await writeChallans(id, input.challans);
  await addApproval(id, "store_draft", input.send_to_user ? "send_to_user" : "store_log", staff, input.store_notes);
  if (input.send_to_user) {
    await notifyRole(
      "user",
      id,
      "Invoice pending your verification",
      `${input.vendor_name} ${invoiceNo} · ${grnNumber}`,
    );
  }
  const detail = await getInvoice(id);
  if (!detail) throw new Error("Failed to load created invoice");
  return detail;
}

export async function updateStoreInvoice(
  id: string,
  input: StoreLogInput,
  staff: SessionStaff,
): Promise<InvoiceDetail> {
  const current = await getInvoice(id);
  if (!current) throw new Error("Invoice not found");
  if (current.stage !== "store_draft" && current.stage !== "held") {
    throw new Error("Only Store can edit an invoice waiting with Store");
  }
  if (current.grn_status === "cancelled") {
    throw new Error("Cancelled GRN invoices cannot be edited; log a new invoice for a new GRN");
  }
  const gstin = assertVendorGstin(input.vendor_gstin);
  const fy = financialYearFromDate(input.invoice_date);
  const poNo = input.po_no?.trim() ? input.po_no.trim() : null;
  const terms = await lookupTerms(gstin, poNo, input.payment_terms_days);
  const due = calculateDueDate(input.store_receipt_date, terms);
  await sql(
    `update invoices set
      vendor_gstin=$2, vendor_name=$3, invoice_no=$4, invoice_date=$5, financial_year=$6, po_no=$7,
      is_proforma=$8, delivery_mode=$9, store_receipt_date=$10, store_notes=$11,
      payment_terms_days=$12, due_date=$13, freight=$14, taxable_value=$15, cgst=$16, sgst=$17,
      igst=$18, round_off=$19, gross_total=$20, tds_note=$21, updated_at=now()
     where id=$1`,
    [
      id,
      gstin,
      input.vendor_name.trim(),
      input.invoice_no.trim(),
      input.invoice_date,
      fy,
      poNo,
      Boolean(input.is_proforma),
      input.delivery_mode,
      input.store_receipt_date,
      input.store_notes ?? null,
      terms,
      due,
      input.freight ?? 0,
      input.taxable_value ?? 0,
      input.cgst ?? 0,
      input.sgst ?? 0,
      input.igst ?? 0,
      input.round_off ?? 0,
      input.gross_total ?? 0,
      input.tds_note ?? null,
    ],
  );
  if (input.file) {
    const file = normalizeStoredUpload(input.file, {
      maxBytes: MAX_INVOICE_BYTES,
      allowPdf: true,
    });
    if (file) {
      await sql(
        `update invoices set file_name=$2, file_mime=$3, file_bytes=$4 where id=$1`,
        [id, file.name, file.mime, file.bytes],
      );
    }
  }
  await writeItems(id, input.items);
  await writeChallans(id, input.challans);
  if (input.send_to_user) {
    await sql(
      `update invoices set stage='pending_user', held_from_stage=null, updated_at=now() where id=$1`,
      [id],
    );
    await addApproval(id, "store_draft", "send_to_user", staff, input.store_notes);
    await notifyRole(
      "user",
      id,
      "Invoice pending your verification",
      `${input.vendor_name} ${input.invoice_no} · ${current.grn_number}`,
    );
  }
  const detail = await getInvoice(id);
  if (!detail) throw new Error("Invoice not found");
  return detail;
}

function actingStage(invoice: InvoiceDetail): Stage {
  if (invoice.stage === "held" && invoice.held_from_stage) {
    return invoice.held_from_stage as Stage;
  }
  return invoice.stage;
}

function assertRoleForInvoice(session: SessionStaff, invoice: InvoiceDetail) {
  const stage = actingStage(invoice);
  const needed = roleForStage(stage);
  if (session.role === "admin" && !session.previewRole) return;
  if (session.effectiveRole === "admin") return;
  if (needed && session.effectiveRole === needed) return;
  const error = new Error("This invoice is not waiting with your role");
  (error as Error & { status: number }).status = 403;
  throw error;
}

function summarizePartial(items: InvoiceItem[]): { flag: boolean; summary: string | null } {
  const lines: string[] = [];
  for (const item of items) {
    const billed = item.qty;
    const acceptedUser = item.accepted_qty_user;
    const shortUser = item.short_qty_user;
    const acceptedQc = item.accepted_qty_qc;
    const rejectedQc = item.rejected_qty_qc;
    const short =
      (shortUser != null && shortUser > 0) ||
      (rejectedQc != null && rejectedQc > 0) ||
      (acceptedUser != null && acceptedUser < billed) ||
      (acceptedQc != null && acceptedQc < billed);
    if (!short) continue;
    const accepted = acceptedQc ?? acceptedUser ?? billed;
    const shortQty = rejectedQc ?? shortUser ?? Math.max(0, billed - accepted);
    const note = item.qc_note || item.user_note || "";
    lines.push(
      `${item.description}: Billed ${billed} ${item.unit ?? ""} / Accepted ${accepted} / Short-Rejected ${shortQty}${note ? ` — ${note}` : ""}`,
    );
  }
  return { flag: lines.length > 0, summary: lines.length ? lines.join(" | ") : null };
}

export type ActionInput = {
  action:
    | "clear"
    | "clear_partial"
    | "hold"
    | "send_back"
    | "reject"
    | "send_to_user"
    | "clear_for_payment";
  remarks?: string | null;
  items?: Array<{
    id: string;
    accepted_qty?: number;
    short_qty?: number;
    rejected_qty?: number;
    note?: string;
  }>;
};

export async function actOnInvoice(
  id: string,
  input: ActionInput,
  staff: SessionStaff,
): Promise<InvoiceDetail> {
  const invoice = await getInvoice(id);
  if (!invoice) throw new Error("Invoice not found");
  if (invoice.stage === "rejected" || invoice.grn_status === "cancelled") {
    throw new Error("This invoice was rejected and its GRN is Cancelled (Non-Usable)");
  }
  if (invoice.stage === "cleared" && input.action !== "clear") {
    throw new Error("Invoice is already cleared for payment");
  }
  assertRoleForInvoice(staff, invoice);
  const stage = actingStage(invoice);
  const remarks = input.remarks?.trim() || null;

  if (input.action === "hold") {
    await sql(
      `update invoices set stage='held', held_from_stage=$2, updated_at=now() where id=$1`,
      [id, stage],
    );
    await addApproval(id, stage, "hold", staff, remarks);
    return (await getInvoice(id))!;
  }

  if (input.action === "send_back") {
    if (!remarks) throw new Error("Send Back requires a reason");
    const prev = previousStage(stage);
    if (!prev) throw new Error("Cannot send back from this stage");
    await sql(
      `update invoices set stage=$2, held_from_stage=null, updated_at=now() where id=$1`,
      [id, prev],
    );
    await addApproval(id, stage, "send_back", staff, remarks);
    const role = roleForStage(prev);
    if (role) {
      await notifyRole(role, id, "Invoice sent back", `${invoice.invoice_no} · ${invoice.grn_number}`);
    }
    return (await getInvoice(id))!;
  }

  if (input.action === "reject") {
    if (!remarks) throw new Error("Reject requires a reason");
    await cancelGrn(invoice.grn_number, staff.name, remarks);
    await sql(
      `update invoices set stage='rejected', held_from_stage=null, updated_at=now() where id=$1`,
      [id],
    );
    await addApproval(id, stage, "reject", staff, remarks);
    return (await getInvoice(id))!;
  }

  if (input.action === "send_to_user") {
    if (stage !== "store_draft") throw new Error("Only Store can send to User");
    await sql(
      `update invoices set stage='pending_user', held_from_stage=null, updated_at=now() where id=$1`,
      [id],
    );
    await addApproval(id, stage, "send_to_user", staff, remarks);
    await notifyRole(
      "user",
      id,
      "Invoice pending your verification",
      `${invoice.vendor_name} ${invoice.invoice_no} · ${invoice.grn_number}`,
    );
    return (await getInvoice(id))!;
  }

  if (input.action === "clear_partial") {
    if (stage !== "pending_user" && stage !== "pending_qc") {
      throw new Error("Partial acceptance is recorded by User or QC");
    }
    if (!remarks) throw new Error("Partial acceptance / shortage requires a reason");
    for (const row of input.items ?? []) {
      if (stage === "pending_user") {
        const updated = await sql<{ id: string }>(
          `update invoice_items
           set accepted_qty_user=$2, short_qty_user=$3, user_note=$4
           where id=$1 and invoice_id=$5
           returning id`,
          [row.id, row.accepted_qty ?? null, row.short_qty ?? null, row.note ?? remarks, id],
        );
        if (!updated[0]) throw new Error("Line item does not belong to this invoice");
      } else {
        const updated = await sql<{ id: string }>(
          `update invoice_items
           set accepted_qty_qc=$2, rejected_qty_qc=$3, qc_note=$4
           where id=$1 and invoice_id=$5
           returning id`,
          [row.id, row.accepted_qty ?? null, row.rejected_qty ?? row.short_qty ?? null, row.note ?? remarks, id],
        );
        if (!updated[0]) throw new Error("Line item does not belong to this invoice");
      }
    }
  }

  if (input.action === "clear" || input.action === "clear_partial" || input.action === "clear_for_payment") {
    if (input.action === "clear_for_payment" && stage !== "pending_accounts") {
      throw new Error("Only Accounts can clear for payment");
    }
    if (input.action === "clear" && stage === "pending_accounts") {
      throw new Error("Accounts must use Clear for Payment");
    }
    if (stage === "pending_qc" && input.items) {
      for (const row of input.items) {
        const updated = await sql<{ id: string }>(
          `update invoice_items
           set accepted_qty_qc=$2, rejected_qty_qc=$3, qc_note=$4
           where id=$1 and invoice_id=$5
           returning id`,
          [row.id, row.accepted_qty ?? null, row.rejected_qty ?? 0, row.note ?? remarks, id],
        );
        if (!updated[0]) throw new Error("Line item does not belong to this invoice");
      }
    }
    const refreshedItems = (
      await sql<InvoiceRow>(`select * from invoice_items where invoice_id=$1 order by line_no`, [id])
    ).map(mapItem);
    const partial = summarizePartial(refreshedItems);
    const dest = nextStage(stage);
    if (!dest) throw new Error("Cannot clear from this stage");
    await sql(
      `update invoices
       set stage=$2, held_from_stage=null, has_partial_acceptance=$3, partial_summary=$4, updated_at=now()
       where id=$1`,
      [id, dest, partial.flag || invoice.has_partial_acceptance, partial.summary ?? invoice.partial_summary],
    );
    await addApproval(
      id,
      stage,
      input.action === "clear_partial" ? "clear_partial" : input.action,
      staff,
      remarks,
    );
    if (dest === "cleared") {
      await registerGrn(invoice.grn_number);
    } else {
      const role = roleForStage(dest);
      if (role) {
        await notifyRole(
          role,
          id,
          "Invoice pending your approval",
          `${invoice.vendor_name} ${invoice.invoice_no} · ${invoice.grn_number}`,
        );
      }
    }
    return (await getInvoice(id))!;
  }

  throw new Error("Unknown action");
}

export async function recordPayment(
  invoiceId: string,
  input: { amount: number; payment_date: string; mode?: string; utr?: string },
  staff: SessionStaff,
) {
  if (staff.effectiveRole !== "accounts" && staff.role !== "admin") {
    const error = new Error("Only Accounts can record payment");
    (error as Error & { status: number }).status = 403;
    throw error;
  }
  const invoice = await getInvoice(invoiceId);
  if (!invoice) throw new Error("Invoice not found");
  if (invoice.stage !== "cleared") throw new Error("Invoice is not cleared for payment");
  if (invoice.has_partial_acceptance && !input.amount) {
    throw new Error("Enter the payable amount after reviewing shortage");
  }
  const amount = Number(input.amount);
  if (!(amount > 0)) throw new Error("Payment amount must be greater than zero");
  await sql(
    `insert into payments (id, invoice_id, amount, payment_date, mode, utr, recorded_by, recorded_by_name)
     values ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [
      newId("pay"),
      invoiceId,
      amount,
      input.payment_date,
      input.mode ?? null,
      input.utr ?? null,
      staff.id,
      staff.name,
    ],
  );
  const paid = invoice.paid_amount + amount;
  await sql(
    `update invoices set paid_amount=$2, payment_date=$3, updated_at=now() where id=$1`,
    [invoiceId, paid, input.payment_date],
  );
  await addApproval(invoiceId, "cleared", "record_payment", staff, `${amount} on ${input.payment_date}`);
  return getInvoice(invoiceId);
}

export async function paymentQueue(dueOnly: boolean) {
  await ensureSeeded();
  const today = todayIso();
  const rows = await sql<InvoiceRow>(
    `${INVOICE_SELECT} where i.stage = 'cleared' order by i.due_date asc nulls last, i.vendor_name`,
  );
  const mapped = rows.map(mapInvoice).map((invoice) => ({
    ...invoice,
    days_to_due: daysToDue(invoice.due_date, today),
    payment_status: paymentStatus({
      dueDate: invoice.due_date,
      grossTotal: invoice.gross_total,
      paidAmount: invoice.paid_amount,
    }),
    balance_due: Math.max(0, invoice.gross_total - invoice.paid_amount),
  }));
  if (!dueOnly) return mapped;
  return mapped
    .filter(
      (row) =>
        row.balance_due > 0.009 && row.due_date != null && row.due_date <= today,
    )
    .sort((a, b) => (a.due_date ?? "").localeCompare(b.due_date ?? ""));
}

export async function getInvoiceFile(id: string) {
  const rows = await sql<{ file_name: string; file_mime: string; file_bytes: Buffer }>(
    `select file_name, file_mime, file_bytes from invoices where id=$1`,
    [id],
  );
  return rows[0] ?? null;
}

export async function getQcPhoto(id: string) {
  const rows = await sql<{ qc_photo_name: string; qc_photo_mime: string; qc_photo_bytes: Buffer }>(
    `select qc_photo_name, qc_photo_mime, qc_photo_bytes from invoices where id=$1`,
    [id],
  );
  return rows[0] ?? null;
}

export async function saveQcPhoto(
  id: string,
  file: { name: string; mime: string; bytes: Buffer },
) {
  const safe = normalizeStoredUpload(file, {
    maxBytes: MAX_QC_PHOTO_BYTES,
    allowPdf: false,
  });
  if (!safe) throw new Error("Photo required");
  await sql(
    `update invoices set qc_photo_name=$2, qc_photo_mime=$3, qc_photo_bytes=$4, updated_at=now() where id=$1`,
    [id, safe.name, safe.mime, safe.bytes],
  );
}

export async function unreadNotifications(role: Role) {
  await ensureSeeded();
  const target = role === "admin" ? null : role;
  const rows = target
    ? await sql(
        `select * from notifications where role=$1 and read_at is null order by created_at desc`,
        [target],
      )
    : await sql(`select * from notifications where read_at is null order by created_at desc`);
  return rows;
}

export async function markNotificationsRead(role: Role) {
  if (role === "admin") {
    await sql(`update notifications set read_at=now() where read_at is null`);
  } else {
    await sql(`update notifications set read_at=now() where role=$1 and read_at is null`, [role]);
  }
}

export { isPriceHiddenRole };
