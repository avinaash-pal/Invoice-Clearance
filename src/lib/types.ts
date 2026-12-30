export const COMPANY = {
  name: "Raj Engineering Services",
  gstin: "24AHMPP4071B1ZJ",
  stateCode: "24",
  sites: "Surendranagar & Ankleshwar",
  business: "Stainless steel fabrication",
} as const;

export const ROLES = [
  "admin",
  "store",
  "user",
  "qc",
  "purchaser",
  "manager",
  "accounts",
] as const;

export type Role = (typeof ROLES)[number];

export const QUEUE_ROLES = [
  "store",
  "user",
  "qc",
  "purchaser",
  "manager",
  "accounts",
] as const;

export type QueueRole = (typeof QUEUE_ROLES)[number];

export const STAGES = [
  "store_draft",
  "pending_user",
  "pending_qc",
  "pending_purchaser",
  "pending_manager",
  "pending_accounts",
  "cleared",
  "held",
  "rejected",
] as const;

export type Stage = (typeof STAGES)[number];

export type GrnStatus = "pending_approval" | "registered" | "cancelled";

export type DeliveryMode = "with_invoice" | "earlier_challan";

export type Staff = {
  id: string;
  name: string;
  role: Role;
  whatsapp: string | null;
  active: boolean;
};

export type SessionStaff = Staff & {
  previewRole: Role | null;
  effectiveRole: Role;
};

export type InvoiceItem = {
  id: string;
  invoice_id: string;
  line_no: number;
  description: string;
  hsn: string | null;
  qty: number;
  unit: string | null;
  rate: number | null;
  discount_pct: number;
  taxable: number | null;
  gst_rate: number | null;
  gst_amount: number | null;
  line_total: number | null;
  accepted_qty_user: number | null;
  short_qty_user: number | null;
  user_note: string | null;
  accepted_qty_qc: number | null;
  rejected_qty_qc: number | null;
  qc_note: string | null;
};

export type Challan = {
  id: string;
  invoice_id: string;
  challan_no: string;
  challan_date: string | null;
};

export type Approval = {
  id: string;
  invoice_id: string;
  stage: string;
  action: string;
  staff_id: string | null;
  staff_name: string;
  role: string;
  remarks: string | null;
  created_at: string;
};

export type Payment = {
  id: string;
  invoice_id: string;
  amount: number;
  payment_date: string;
  mode: string | null;
  utr: string | null;
  recorded_by: string | null;
  recorded_by_name: string | null;
  created_at: string;
};

export type InvoiceRecord = {
  id: string;
  vendor_gstin: string;
  vendor_name: string;
  invoice_no: string;
  invoice_date: string;
  financial_year: string;
  po_no: string | null;
  is_proforma: boolean;
  delivery_mode: DeliveryMode | null;
  store_receipt_date: string | null;
  store_notes: string | null;
  payment_terms_days: number | null;
  due_date: string | null;
  freight: number;
  taxable_value: number;
  cgst: number;
  sgst: number;
  igst: number;
  round_off: number;
  gross_total: number;
  tds_note: string | null;
  stage: Stage;
  held_from_stage: string | null;
  has_partial_acceptance: boolean;
  partial_summary: string | null;
  grn_number: string;
  grn_status: GrnStatus;
  grn_registered_at: string | null;
  grn_cancelled_at: string | null;
  grn_cancelled_by: string | null;
  grn_cancel_reason: string | null;
  file_name: string | null;
  file_mime: string | null;
  has_file: boolean;
  qc_photo_name: string | null;
  has_qc_photo: boolean;
  payment_date: string | null;
  paid_amount: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type InvoiceDetail = InvoiceRecord & {
  items: InvoiceItem[];
  challans: Challan[];
  approvals: Approval[];
  payments: Payment[];
  gst_check: GstCheck | null;
  duplicate: boolean;
  recommended_payable: number | null;
  days_to_due: number | null;
  payment_status: PaymentStatus | null;
  file_url: string | null;
  qc_photo_url: string | null;
};

export type GstCheck = {
  vendor_state: string;
  intra_state: boolean;
  expected: "CGST+SGST" | "IGST";
  ok: boolean;
  message: string;
};

export type PaymentStatus =
  | "Not Yet Due"
  | "Due Today"
  | "Overdue"
  | "Partially Paid"
  | "Paid";

export type ExtractedInvoice = {
  vendor_name: string | null;
  vendor_gstin: string | null;
  invoice_no: string | null;
  invoice_date: string | null;
  po_no: string | null;
  is_proforma: boolean;
  challan_no: string | null;
  challan_date: string | null;
  payment_terms: string | null;
  payment_terms_days: number | null;
  freight: number | null;
  taxable_value: number | null;
  cgst: number | null;
  sgst: number | null;
  igst: number | null;
  round_off: number | null;
  gross_total: number | null;
  items: Array<{
    description: string;
    hsn: string | null;
    qty: number;
    unit: string | null;
    rate: number | null;
    discount_pct: number;
    taxable: number | null;
    gst_rate: number | null;
    line_total: number | null;
  }>;
  raw_text: string;
  warnings: string[];
};

export const FINANCIAL_FIELDS = [
  "rate",
  "discount_pct",
  "taxable",
  "gst_rate",
  "gst_amount",
  "line_total",
  "freight",
  "taxable_value",
  "cgst",
  "sgst",
  "igst",
  "round_off",
  "gross_total",
  "paid_amount",
  "recommended_payable",
  "tds_note",
  "file_url",
  "file_name",
  "file_mime",
  "has_file",
] as const;

export function isPriceHiddenRole(role: Role): boolean {
  return role === "user" || role === "qc";
}

export function stageForRole(role: Role): Stage | null {
  switch (role) {
    case "store":
      return "store_draft";
    case "user":
      return "pending_user";
    case "qc":
      return "pending_qc";
    case "purchaser":
      return "pending_purchaser";
    case "manager":
      return "pending_manager";
    case "accounts":
      return "pending_accounts";
    default:
      return null;
  }
}

export function roleForStage(stage: Stage): QueueRole | null {
  switch (stage) {
    case "store_draft":
      return "store";
    case "pending_user":
      return "user";
    case "pending_qc":
      return "qc";
    case "pending_purchaser":
      return "purchaser";
    case "pending_manager":
      return "manager";
    case "pending_accounts":
      return "accounts";
    default:
      return null;
  }
}

export function nextStage(stage: Stage): Stage | null {
  switch (stage) {
    case "store_draft":
      return "pending_user";
    case "pending_user":
      return "pending_qc";
    case "pending_qc":
      return "pending_purchaser";
    case "pending_purchaser":
      return "pending_manager";
    case "pending_manager":
      return "pending_accounts";
    case "pending_accounts":
      return "cleared";
    default:
      return null;
  }
}

export function previousStage(stage: Stage): Stage | null {
  switch (stage) {
    case "pending_user":
      return "store_draft";
    case "pending_qc":
      return "pending_user";
    case "pending_purchaser":
      return "pending_qc";
    case "pending_manager":
      return "pending_purchaser";
    case "pending_accounts":
      return "pending_manager";
    default:
      return null;
  }
}

export function grnStatusLabel(status: GrnStatus): string {
  if (status === "registered") return "Registered";
  if (status === "cancelled") return "Cancelled (Non-Usable)";
  return "Pending Approval";
}

export function stageLabel(stage: Stage): string {
  switch (stage) {
    case "store_draft":
      return "Pending with Store";
    case "pending_user":
      return "Pending with User";
    case "pending_qc":
      return "Pending with QC";
    case "pending_purchaser":
      return "Pending with Purchaser";
    case "pending_manager":
      return "Pending with Manager";
    case "pending_accounts":
      return "Pending with Accounts";
    case "cleared":
      return "Cleared for Payment";
    case "held":
      return "On Hold";
    case "rejected":
      return "Rejected";
  }
}
