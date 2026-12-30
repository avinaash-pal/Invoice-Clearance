import { addDays, daysBetween, todayIso } from "./fy";
import type { PaymentStatus } from "./types";

export function resolvePaymentTermsDays(input: {
  poPaymentTermsDays?: number | null;
  vendorDefaultCreditDays?: number | null;
  invoicePaymentTermsDays?: number | null;
}): number {
  if (input.poPaymentTermsDays != null && Number.isFinite(input.poPaymentTermsDays)) {
    return Math.max(0, Number(input.poPaymentTermsDays));
  }
  if (
    input.invoicePaymentTermsDays != null &&
    Number.isFinite(input.invoicePaymentTermsDays)
  ) {
    return Math.max(0, Number(input.invoicePaymentTermsDays));
  }
  if (
    input.vendorDefaultCreditDays != null &&
    Number.isFinite(input.vendorDefaultCreditDays)
  ) {
    return Math.max(0, Number(input.vendorDefaultCreditDays));
  }
  return 0;
}

export function parsePaymentTermsDays(text: string | null | undefined): number | null {
  if (!text) return null;
  const credit = text.match(/credit\s*days?\s*[:\-]?\s*(\d+)/i);
  if (credit) return Number(credit[1]);
  const days = text.match(/(\d+)\s*days?/i);
  if (days) return Number(days[1]);
  if (/advance|ag\s*pi|100\s*%/i.test(text)) return 0;
  return null;
}

/** Payment due date is Store Receipt / GRN Date + Payment Terms. */
export function calculateDueDate(
  storeReceiptDate: string | null | undefined,
  paymentTermsDays: number | null | undefined,
): string | null {
  if (!storeReceiptDate) return null;
  return addDays(storeReceiptDate, Math.max(0, Number(paymentTermsDays ?? 0)));
}

export function paymentStatus(input: {
  dueDate: string | null;
  grossTotal: number;
  paidAmount: number;
  today?: string;
}): PaymentStatus {
  const paid = Number(input.paidAmount ?? 0);
  const gross = Number(input.grossTotal ?? 0);
  if (paid > 0 && paid + 0.009 >= gross) return "Paid";
  if (paid > 0 && paid < gross) return "Partially Paid";
  const today = input.today ?? todayIso();
  if (!input.dueDate) return "Not Yet Due";
  const delta = daysBetween(today, input.dueDate);
  if (delta < 0) return "Overdue";
  if (delta === 0) return "Due Today";
  return "Not Yet Due";
}

export function daysToDue(dueDate: string | null, today = todayIso()): number | null {
  if (!dueDate) return null;
  return daysBetween(today, dueDate);
}

export function isDueOrOverdue(dueDate: string | null, today = todayIso()): boolean {
  if (!dueDate) return false;
  return dueDate <= today;
}
