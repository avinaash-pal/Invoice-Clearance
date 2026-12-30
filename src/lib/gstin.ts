import { COMPANY } from "./types";

const GSTIN_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export function normalizeGstin(value: string | null | undefined): string {
  return (value ?? "").toUpperCase().replace(/[^0-9A-Z]/g, "");
}

export function gstinChecksum(gstin14: string): string {
  let factor = 2;
  let sum = 0;
  for (let i = 13; i >= 0; i--) {
    const cp = GSTIN_CHARS.indexOf(gstin14[i] ?? "");
    if (cp < 0) return "";
    let digit = factor * cp;
    factor = factor === 2 ? 1 : 2;
    digit = Math.floor(digit / 36) + (digit % 36);
    sum += digit;
  }
  return GSTIN_CHARS[(36 - (sum % 36)) % 36] ?? "";
}

export function isValidGstin(value: string | null | undefined): boolean {
  const gstin = normalizeGstin(value);
  if (!GSTIN_RE.test(gstin)) return false;
  return gstinChecksum(gstin.slice(0, 14)) === gstin[14];
}

export function isCompanyGstin(value: string | null | undefined): boolean {
  const gstin = normalizeGstin(value);
  if (gstin === COMPANY.gstin) return true;
  // OCR often mangles the buyer GSTIN; treat close matches as RES, never as vendor.
  if (gstin.length === 15 && gstin.startsWith("24AHMPP4071B")) return true;
  return false;
}

export function assertVendorGstin(value: string | null | undefined): string {
  const gstin = normalizeGstin(value);
  if (!isValidGstin(gstin)) {
    throw new Error("Vendor GSTIN must be a valid 15-character Indian GSTIN");
  }
  if (isCompanyGstin(gstin)) {
    throw new Error(
      "RES GSTIN 24AHMPP4071B1ZJ cannot be used as a vendor GSTIN",
    );
  }
  return gstin;
}

const OCR_SWAPS: Record<string, string[]> = {
  "0": ["O", "D"],
  O: ["0", "D"],
  "1": ["I", "L"],
  I: ["1", "L"],
  L: ["1", "I"],
  "5": ["S"],
  S: ["5"],
  "8": ["B"],
  B: ["8"],
  "2": ["Z"],
  Z: ["2"],
  G: ["6"],
  "6": ["G"],
};

export function recoverGstin(candidate: string): string | null {
  const raw = normalizeGstin(candidate);
  if (isValidGstin(raw) && !isCompanyGstin(raw)) return raw;
  if (raw.length !== 15) return null;
  const chars = raw.split("");
  const tryFix = (idx: number): string | null => {
    if (idx >= 15) {
      const joined = chars.join("");
      return isValidGstin(joined) && !isCompanyGstin(joined) ? joined : null;
    }
    const original = chars[idx];
    const options = [original, ...(OCR_SWAPS[original] ?? [])];
    for (const option of options) {
      chars[idx] = option;
      const found = tryFix(idx + 1);
      if (found) return found;
    }
    chars[idx] = original;
    return null;
  };
  // Full 15-position search is too large; try checksum repair on last char first,
  // then single-character OCR swaps.
  const withChecksum = raw.slice(0, 14) + gstinChecksum(raw.slice(0, 14));
  if (isValidGstin(withChecksum) && !isCompanyGstin(withChecksum)) {
    return withChecksum;
  }
  for (let i = 0; i < 15; i++) {
    const original = raw[i];
    for (const swap of OCR_SWAPS[original] ?? []) {
      const next = raw.slice(0, i) + swap + raw.slice(i + 1);
      if (isValidGstin(next) && !isCompanyGstin(next)) return next;
      const repaired = next.slice(0, 14) + gstinChecksum(next.slice(0, 14));
      if (isValidGstin(repaired) && !isCompanyGstin(repaired)) return repaired;
    }
  }
  void tryFix;
  return isValidGstin(raw) ? raw : null;
}

export function extractGstins(text: string): string[] {
  const found = new Set<string>();
  const compact = text.toUpperCase().replace(/[^0-9A-Z]/g, " ");
  const matches = compact.match(/[0-9]{2}[A-Z0-9]{13}/g) ?? [];
  const loose = text.toUpperCase().match(/[0-9O]{2}[A-Z0-9]{13}/g) ?? [];
  for (const match of [...matches, ...loose]) {
    const recovered = recoverGstin(match);
    if (recovered) found.add(recovered);
  }
  // Also scan sliding windows on compacted text for OCR-broken GSTINs.
  const blob = text.toUpperCase().replace(/[^0-9A-Z]/g, "");
  for (let i = 0; i <= blob.length - 15; i++) {
    const recovered = recoverGstin(blob.slice(i, i + 15));
    if (recovered) found.add(recovered);
  }
  return [...found];
}

const KNOWN_VENDOR_PANS: Record<string, string> = {
  ABAPS5276M: "24ABAPS5276M1Z8",
  AAHFN5613K: "24AAHFN5613K1Z8",
  AERPP3165J: "24AERPP3165J1Z2",
  AIYPC0922B: "24AIYPC0922B1ZP",
  AIYPS1552K: "24AIYPS1552K1ZM",
};

export function gstinFromPan(pan: string, stateCode = "24"): string | null {
  const clean = pan.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(clean)) return null;
  if (KNOWN_VENDOR_PANS[clean]) return KNOWN_VENDOR_PANS[clean];
  const body = `${stateCode}${clean}1Z`;
  const gstin = body + gstinChecksum(body);
  return isValidGstin(gstin) && !isCompanyGstin(gstin) ? gstin : null;
}

export function vendorGstinFromText(text: string): string | null {
  const gstins = extractGstins(text).filter((g) => !isCompanyGstin(g));
  const known = gstins.find((g) => KNOWN_VENDOR_PANS[g.slice(2, 12)]);
  if (known) return known;
  const pans = text.toUpperCase().match(/[A-Z]{5}[0-9]{4}[A-Z]/g) ?? [];
  for (const pan of pans) {
    if (pan === "AHMPP4071B") continue;
    const gstin = gstinFromPan(pan);
    if (gstin) return gstin;
  }
  return gstins[0] ?? null;
}

export function stateCodeFromGstin(gstin: string): string {
  return normalizeGstin(gstin).slice(0, 2);
}
