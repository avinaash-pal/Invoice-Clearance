import { parsePaymentTermsDays } from "./due-date";
import { findDatesInText, parseIndianDate } from "./fy";
import {
  extractGstins,
  isCompanyGstin,
  recoverGstin,
  vendorGstinFromText,
} from "./gstin";
import type { ExtractedInvoice } from "./types";
import { COMPANY } from "./types";

const KNOWN_VENDORS: Record<string, string> = {
  "24ABAPS5276M1Z8": "Tube Trading Co.",
  "24AAHFN5613K1Z8": "Newtech Technology",
  "24AERPP3165J1Z2": "Patel Tools & Abrasives",
  "24AIYPC0922B1ZP": "Rajeshwar Metal & Fasteners",
  "24AIYPS1552K1ZM": "Aerochem Laboratories",
};

function cleanPo(value: string | null): string | null {
  if (!value) return null;
  const trimmed = value.replace(/\s+/g, " ").trim();
  if (!trimmed) return null;
  if (/^(phone|nil|na|n\/a|none|-|—)$/i.test(trimmed)) return null;
  return trimmed;
}

function money(value: string | undefined): number | null {
  if (!value) return null;
  const n = Number(value.replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
}

function firstMatch(text: string, patterns: RegExp[]): string | null {
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match?.[1]) return match[1].trim();
  }
  return null;
}

function parseInvoiceNo(text: string): string | null {
  const labeled = firstMatch(text, [
    /INV[A-Z]*\s*NO\.?\s*[:\-]?\s*[^A-Z0-9]{0,6}([A-Z0-9][A-Z0-9\/\-]+)/i,
    /Involcs\s*No\.?\s*[:\-]?\s*[^A-Z0-9]{0,6}([A-Z0-9][A-Z0-9\/\-]+)/i,
  ]);
  if (labeled && /\d/.test(labeled) && !/^dated$/i.test(labeled) && labeled.length >= 4) {
    return labeled;
  }
  const preferred = text.match(/\b((?:NT\d{4}|PTA\d+)\/\d{2,6}(?:-\d{2})?)\b/i);
  if (preferred) return preferred[1];
  const patterned = text.match(/\b(\d{3,5}\/\d{2}(?:-\d{2})?)\b/);
  return patterned?.[1] ?? labeled;
}

function parseInvoiceDate(text: string): string | null {
  const labeled = firstMatch(text, [
    /(?:Invoice\s*No\.?[^\n]{0,40}Dated|Dated)\s*[:\-]?\s*([0-9]{1,2}[\-\/\s][A-Za-z0-9]{2,9}[\-\/\s][0-9]{2,4})/i,
    /DATE\s*[:\-]?\s*([0-9]{1,2}[\-\/][A-Za-z0-9]{2,9}[\-\/][0-9]{2,4})/i,
    /Dated\s*[:\-]?\s*([0-9]{1,2}[\-\/][0-9]{1,2}[\-\/][0-9]{2,4})/i,
  ]);
  const parsed = parseIndianDate((labeled ?? "").replace(/\s+/g, "-"));
  if (parsed) return parsed;
  const named = text.match(/\b\d{1,2}-[A-Za-z]{3}-\d{2}\b/);
  if (named) return parseIndianDate(named[0]);
  return findDatesInText(text)[0] ?? null;
}

function parsePo(text: string): string | null {
  if (/Buyer'?s\s*Order\s*No/i.test(text) && /\bPhone\b/i.test(text)) return null;
  const raw = firstMatch(text, [
    /Buyer'?s\s*Order\s*No\.?\s*[:\-]?\s*([A-Z0-9][A-Z0-9\/\-_. ]{1,40})/i,
    /(?:^|\n)\s*P\.?\s*O\.?\s*No\.?\s*[:\-]?\s*([A-Z0-9][A-Z0-9\/\-_. ]{1,40})/i,
  ]);
  if (!raw) return null;
  const cut = raw.split(/Dated|Delivery|Dispatch|Reference|Other/i)[0] ?? raw;
  const cleaned = cleanPo(cut);
  if (!cleaned || cleaned.length < 3 || /^\[+$/.test(cleaned)) return null;
  return cleaned;
}

function parseChallan(text: string): { no: string | null; date: string | null } {
  const no = firstMatch(text, [
    /CHALLAN\s*NO\.?\s*[:\-]?\s*([A-Z0-9\/\-]+)/i,
    /Delivery\s*Note\s*[:\-]?\s*([A-Z0-9\/\-]+)/i,
  ]);
  const dateRaw = firstMatch(text, [
    /CHALLAN\s*NO\.?[^\n]{0,40}DATE\s*[:\-]?\s*([0-9A-Za-z\-\/]+)/i,
    /Delivery\s*Note\s*Date\s*[:\-]?\s*([0-9A-Za-z\-\/]+)/i,
  ]);
  return { no, date: parseIndianDate(dateRaw ?? "") };
}

function parseVendorName(text: string, gstin: string | null): string | null {
  if (gstin && KNOWN_VENDORS[gstin]) return KNOWN_VENDORS[gstin];
  const lines = text
    .split(/\n/)
    .map((l) => l.replace(/[|]/g, " ").trim())
    .filter(Boolean);
  for (const line of lines.slice(0, 12)) {
    if (/tax invoice|proforma|original|gstin|invoice no/i.test(line)) continue;
    if (line.length < 5 || line.length > 60) continue;
    if (/raj engineering/i.test(line)) continue;
    if (/^[A-Z0-9 .,&'\-]+$/.test(line) && /[A-Z]{3,}/.test(line)) {
      return line.replace(/\s+/g, " ");
    }
  }
  return null;
}

function parseTotals(text: string) {
  const freightLine = text.match(/FREIGHT[^\n]{0,40}/i)?.[0] ?? "";
  const freightNums = [...freightLine.matchAll(/(\d+(?:\.\d+)?)/g)].map((m) => Number(m[1]));
  const freight = freightNums.length ? freightNums[freightNums.length - 1] : null;
  const taxable = money(
    firstMatch(text, [
      /TOTAL\s*TAXABLE\s*VALUE[^\d]{0,12}(\d[\d,]*\.\d{2})/i,
      /Taxable\s*Value[^\d]{0,20}(\d[\d,]*\.\d{2})/i,
    ]) ?? undefined,
  );
  const cgst = money(
    firstMatch(text, [
      /(?:OUTPUT\s*)?CGST[^\d%]{0,20}(?:9\s*%|9\.00\s*%)?[^\d]{0,12}(\d[\d,]*\.\d{2})/i,
      /CGST[^\d]{0,30}(\d[\d,]*\.\d{2})/i,
    ]) ?? undefined,
  );
  const sgst = money(
    firstMatch(text, [
      /(?:OUTPUT\s*)?SGST[^\d%]{0,20}(?:9\s*%|9\.00\s*%)?[^\d]{0,12}(\d[\d,]*\.\d{2})/i,
      /SGST[^\d]{0,30}(\d[\d,]*\.\d{2})/i,
    ]) ?? undefined,
  );
  const igst = money(
    firstMatch(text, [/IGST[^\d]{0,30}(\d[\d,]*\.\d{2})/i]) ?? undefined,
  );
  const roundOff = money(
    firstMatch(text, [
      /ROUND(?:ING)?\s*OFF[^\d\-]{0,12}([\-]?\d+(?:\.\d+)?)/i,
      /R\/off[^\d\-]{0,12}([\-]?\d+(?:\.\d+)?)/i,
    ]) ?? undefined,
  );
  const gross = money(
    firstMatch(text, [
    /BILL\s*AMOUNT[^\d]{0,12}(\d[\d,]*\.\d{2})/i,
    /(?:Grand\s*)?Total[^\n]{0,40}?(\d[\d,]*\.\d{2})\s*$/im,
    /Amount\s*Chargeable[^\n]{0,80}?(\d[\d,]*\.\d{2})/i,
    ]) ?? undefined,
  );
  return { freight, taxable, cgst, sgst, igst, roundOff, gross };
}

function parseItems(text: string): ExtractedInvoice["items"] {
  const items: ExtractedInvoice["items"] = [];
  const lines = text.split(/\n/);
  for (const raw of lines) {
    const line = raw.replace(/[|\]\}]/g, " ").replace(/\s+/g, " ").trim();
    if (/gstin|hsn\/sac|taxable|invoice no|output cgst/i.test(line)) continue;
    const hsnMatch = line.match(/\b(\d{4}\s?\d{2,4}|\d{6,8})\b/);
    if (!hsnMatch) continue;
    const hsn = hsnMatch[1].replace(/\s+/g, "");
    if (hsn.length < 6) continue;
    const after = line.slice((hsnMatch.index ?? 0) + hsnMatch[0].length);
    const nums = [...after.matchAll(/(\d+(?:,\d{3})*(?:\.\d+)?)/g)].map((m) =>
      Number(m[1].replace(/,/g, "")),
    );
    if (nums.length < 3) continue;
    const gstSkip = /%/.test(line) && [5, 12, 18, 28].includes(nums[0]) && nums.length >= 4;
    const qty = gstSkip ? nums[1] : nums[0];
    const rate = gstSkip ? nums[2] : nums[1];
    const taxable = nums[nums.length - 1];
    if (!(qty > 0) || !(taxable > 0)) continue;
    const desc = line
      .slice(0, hsnMatch.index)
      .replace(/^\d+[\)\|\.\s]*/, "")
      .trim();
    if (desc.length < 3) continue;
    if (/vadodara|gstin|invoice|dated|delivery note|pincode/i.test(desc)) continue;
    const unitMatch = after.match(/\b(Nos|PCS|Mtr|EA|cumt|SET|No)\b/i);
    if (!unitMatch && nums.length < 3) continue;
    items.push({
      description: desc,
      hsn,
      qty,
      unit: unitMatch?.[1] ?? null,
      rate,
      discount_pct: /50\s*%/.test(line) ? 50 : 0,
      taxable,
      gst_rate: 18,
      line_total: taxable,
    });
  }
  const unique: ExtractedInvoice["items"] = [];
  for (const item of items) {
    const prev = unique[unique.length - 1];
    if (prev && prev.hsn === item.hsn && prev.qty === item.qty && prev.rate === item.rate) {
      continue;
    }
    unique.push(item);
  }
  return unique;
}

export function parseInvoiceText(text: string): ExtractedInvoice {
  const warnings: string[] = [];
  const gstins = extractGstins(text);
  const vendorGstin = vendorGstinFromText(text);
  if (gstins.some((g) => isCompanyGstin(g))) {
    warnings.push(`Buyer GSTIN ${COMPANY.gstin} ignored as vendor`);
  }
  if (!vendorGstin) warnings.push("Vendor GSTIN not confidently extracted");

  const invoiceNo = parseInvoiceNo(text);
  const invoiceDate = parseInvoiceDate(text);
  const poNo = parsePo(text);
  const isProforma = /proforma|performa/i.test(text);
  if (isProforma) warnings.push("Proforma invoice detected");
  if (!poNo && /Buyer'?s Order No/i.test(text) && /Phone/i.test(text)) {
    warnings.push('Buyer Order No. "Phone" treated as no PO');
  }
  const challan = parseChallan(text);
  const termsRaw = firstMatch(text, [
    /Mode\/Terms of Payment\s*[:\-]?\s*([^\n]+)/i,
    /Terms of Payment\s*[:\-]?\s*([^\n]+)/i,
    /Credit Days\s*[:\-]?\s*(\d+)/i,
  ]);
  const paymentTermsDays = parsePaymentTermsDays(termsRaw);
  const totals = parseTotals(text);
  const items = parseItems(text);
  if (items.length === 0) warnings.push("Line items need review");

  return {
    vendor_name: parseVendorName(text, vendorGstin),
    vendor_gstin: vendorGstin,
    invoice_no: invoiceNo,
    invoice_date: invoiceDate,
    po_no: poNo,
    is_proforma: isProforma,
    challan_no: challan.no,
    challan_date: challan.date,
    payment_terms: termsRaw,
    payment_terms_days: paymentTermsDays,
    freight: totals.freight,
    taxable_value: totals.taxable,
    cgst: totals.cgst,
    sgst: totals.sgst,
    igst: totals.igst && totals.igst > 0 ? totals.igst : 0,
    round_off: totals.roundOff,
    gross_total: totals.gross,
    items,
    raw_text: text,
    warnings,
  };
}

export function matchKnownVendor(gstin: string | null): string | null {
  if (!gstin) return null;
  const recovered = recoverGstin(gstin) ?? gstin;
  return KNOWN_VENDORS[recovered] ?? null;
}

export { KNOWN_VENDORS };
