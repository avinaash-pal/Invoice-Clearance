import {
  FINANCIAL_FIELDS,
  isPriceHiddenRole,
  type InvoiceDetail,
  type InvoiceItem,
  type InvoiceRecord,
  type Role,
} from "./types";

const ITEM_FINANCIAL_KEYS: (keyof InvoiceItem)[] = [
  "rate",
  "discount_pct",
  "taxable",
  "gst_rate",
  "gst_amount",
  "line_total",
];

const INVOICE_FINANCIAL_KEYS = [
  "freight",
  "taxable_value",
  "cgst",
  "sgst",
  "igst",
  "round_off",
  "gross_total",
  "paid_amount",
  "tds_note",
  "file_name",
  "file_mime",
  "has_file",
  "file_url",
  "recommended_payable",
] as const;

export function stripInvoiceForRole<T extends Record<string, unknown>>(
  invoice: T,
  role: Role,
): T {
  if (!isPriceHiddenRole(role)) return invoice;
  const copy: Record<string, unknown> = { ...invoice };
  for (const key of INVOICE_FINANCIAL_KEYS) {
    if (key in copy) copy[key] = key === "has_file" ? false : null;
  }
  copy.file_url = null;
  copy.has_file = false;
  if (Array.isArray(copy.items)) {
    copy.items = (copy.items as InvoiceItem[]).map((item) => stripItemForRole(item, role));
  }
  if (Array.isArray(copy.payments)) copy.payments = [];
  copy.gst_check = null;
  copy.privacy = "price_free";
  return copy as T;
}

export function stripItemForRole(item: InvoiceItem, role: Role): InvoiceItem {
  if (!isPriceHiddenRole(role)) return item;
  const copy = { ...item };
  for (const key of ITEM_FINANCIAL_KEYS) {
    (copy as Record<string, unknown>)[key] = key === "discount_pct" ? 0 : null;
  }
  return copy;
}

export function stripListForRole<T extends Record<string, unknown>>(
  rows: T[],
  role: Role,
): T[] {
  return rows.map((row) => stripInvoiceForRole(row, role));
}

export function assertCanSeeFile(role: Role): void {
  if (isPriceHiddenRole(role)) {
    const error = new Error("Invoice PDF is hidden for this role");
    (error as Error & { status: number }).status = 403;
    throw error;
  }
}

export function containsFinancialLeak(payload: unknown): string[] {
  const leaks: string[] = [];
  const visit = (value: unknown, path: string) => {
    if (value == null) return;
    if (Array.isArray(value)) {
      value.forEach((entry, i) => visit(entry, `${path}[${i}]`));
      return;
    }
    if (typeof value === "object") {
      for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
        const next = path ? `${path}.${key}` : key;
        if (
          (FINANCIAL_FIELDS as readonly string[]).includes(key) &&
          child != null &&
          child !== false &&
          child !== "" &&
          child !== 0
        ) {
          leaks.push(next);
        }
        visit(child, next);
      }
    }
  };
  visit(payload, "");
  return leaks;
}

export function publicInvoiceView(invoice: InvoiceDetail, role: Role): InvoiceDetail {
  return stripInvoiceForRole(
    invoice as unknown as Record<string, unknown>,
    role,
  ) as unknown as InvoiceDetail;
}

export function publicRecordView(invoice: InvoiceRecord, role: Role): InvoiceRecord {
  return stripInvoiceForRole(
    invoice as unknown as Record<string, unknown>,
    role,
  ) as unknown as InvoiceRecord;
}
