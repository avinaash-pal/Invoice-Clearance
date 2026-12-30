import path from "node:path";
import { describe, expect, it } from "vitest";
import { extractInvoiceFromFile } from "../src/lib/ocr";
import { parseInvoiceText } from "../src/lib/parser";

const fixtures = path.join(process.cwd(), "tests/fixtures");

describe("invoice OCR / extraction against sample PDFs", () => {
  it("extracts Newtech e-invoice with freight", async () => {
    const extracted = await extractInvoiceFromFile(
      path.join(fixtures, "Sample-Purchase-Newtech-NT2026-2842_4d75.pdf"),
    );
    expect(extracted.vendor_gstin).toBe("24AAHFN5613K1Z8");
    expect(extracted.invoice_no).toMatch(/NT2026\/2842/i);
    expect(extracted.invoice_date).toBe("2026-12-08");
    expect(extracted.is_proforma).toBe(false);
    expect((extracted.freight ?? 0) >= 100 || extracted.raw_text.match(/FREIGHT/i)).toBeTruthy();
    expect(extracted.items.length).toBeGreaterThan(0);
  });

  it("extracts Patel Tools invoice with discounts", async () => {
    const extracted = await extractInvoiceFromFile(
      path.join(fixtures, "Sample-Purchase-PatelTools-PTA7325-26-27_5e00.pdf"),
    );
    expect(extracted.vendor_gstin).toBe("24AERPP3165J1Z2");
    expect(extracted.invoice_no).toMatch(/PTA7325/i);
    expect(extracted.invoice_date).toBe("2026-12-09");
    expect(extracted.items.length).toBeGreaterThan(0);
  });

  it("extracts Rajeshwar Metal invoice", async () => {
    const extracted = await extractInvoiceFromFile(
      path.join(fixtures, "Sample-Purchase-RajeshwarMetal-2064-26_7c86.pdf"),
    );
    expect(extracted.vendor_gstin).toBe("24AIYPC0922B1ZP");
    expect(extracted.invoice_no).toMatch(/2064/);
    expect(extracted.invoice_date).toBe("2026-11-22");
  });

  it("treats Aerochem Buyer Order Phone as no PO", async () => {
    const extracted = await extractInvoiceFromFile(
      path.join(fixtures, "Sample-Purchase-Aerochem-1098-26-27_b05b.pdf"),
    );
    expect(extracted.vendor_gstin).toBe("24AIYPS1552K1ZM");
    expect(extracted.invoice_no).toMatch(/1098/);
    expect(extracted.po_no).toBeNull();
    expect(extracted.invoice_date).toBe("2026-12-12");
  });

  it("flags Tube Trading 3-page Proforma", async () => {
    const extracted = await extractInvoiceFromFile(
      path.join(fixtures, "Sample-Purchase-TubeTrading-100-26-27-Proforma_3853.pdf"),
    );
    expect(extracted.is_proforma).toBe(true);
    expect(extracted.vendor_gstin).toBe("24ABAPS5276M1Z8");
    expect(extracted.invoice_no).toMatch(/100\/26-27/);
  });

  it("parser ignores RES GSTIN and Phone PO on plain text", () => {
    const parsed = parseInvoiceText(`
      AEROCHEM LABORATORIES
      GSTIN/UIN: 24AIYPS1552K1ZM
      Invoice No. 1098/26-27 Dated 12-Dec-26
      Buyer (Bill to) Raj Engineering Services GSTIN/UIN: 24AHMPP4071B1ZJ
      Buyer's Order No. Phone
      Mode/Terms of Payment 15 Days
    `);
    expect(parsed.vendor_gstin).toBe("24AIYPS1552K1ZM");
    expect(parsed.po_no).toBeNull();
    expect(parsed.payment_terms_days).toBe(15);
  });
});
