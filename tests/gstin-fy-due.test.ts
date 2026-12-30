import { describe, expect, it } from "vitest";
import { calculateDueDate, paymentStatus, resolvePaymentTermsDays } from "../src/lib/due-date";
import { financialYearFromDate, parseIndianDate } from "../src/lib/fy";
import { assertVendorGstin, isCompanyGstin, isValidGstin } from "../src/lib/gstin";

describe("GSTIN, FY, due date", () => {
  it("validates real vendor GSTINs and rejects RES GSTIN as vendor", () => {
    expect(isValidGstin("24AAHFN5613K1Z8")).toBe(true);
    expect(isValidGstin("24ABAPS5276M1Z8")).toBe(true);
    expect(isValidGstin("24AERPP3165J1Z2")).toBe(true);
    expect(isValidGstin("24AIYPC0922B1ZP")).toBe(true);
    expect(isValidGstin("24AIYPS1552K1ZM")).toBe(true);
    expect(isValidGstin("24AHMPP4071B1ZJ")).toBe(true);
    expect(isCompanyGstin("24AHMPP4071B1ZJ")).toBe(true);
    expect(() => assertVendorGstin("24AHMPP4071B1ZJ")).toThrow(/cannot be used as a vendor/);
  });

  it("uses April-March financial year", () => {
    expect(financialYearFromDate("2026-12-08")).toBe("2026-27");
    expect(financialYearFromDate("2026-03-31")).toBe("2025-26");
    expect(financialYearFromDate("2026-04-01")).toBe("2026-27");
  });

  it("parses Indian invoice dates", () => {
    expect(parseIndianDate("08-Dec-26")).toBe("2026-12-08");
    expect(parseIndianDate("9-Dec-26")).toBe("2026-12-09");
    expect(parseIndianDate("08-12-2026")).toBe("2026-12-08");
  });

  it("calculates due date from Store Receipt Date + Payment Terms", () => {
    expect(calculateDueDate("2026-12-12", 15)).toBe("2026-12-27");
    expect(calculateDueDate("2026-12-08", 0)).toBe("2026-12-08");
    expect(
      resolvePaymentTermsDays({
        poPaymentTermsDays: 21,
        invoicePaymentTermsDays: 15,
        vendorDefaultCreditDays: 30,
      }),
    ).toBe(21);
    expect(
      resolvePaymentTermsDays({
        poPaymentTermsDays: null,
        vendorDefaultCreditDays: 30,
      }),
    ).toBe(30);
    expect(
      paymentStatus({
        dueDate: "2026-12-27",
        grossTotal: 100,
        paidAmount: 0,
        today: "2026-12-28",
      }),
    ).toBe("Overdue");
  });
});
