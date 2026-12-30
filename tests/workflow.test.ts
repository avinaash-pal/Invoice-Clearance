import { beforeAll, describe, expect, it } from "vitest";
import { calculateDueDate } from "../src/lib/due-date";
import { sql } from "../src/lib/db";
import {
  actOnInvoice,
  createStoreInvoice,
  getInvoice,
  paymentQueue,
} from "../src/lib/invoices";
import { publicInvoiceView, containsFinancialLeak } from "../src/lib/privacy";
import { staff } from "./helpers";

const store = staff("store", "Ramesh Store");
const user = staff("user", "Piyush User");
const qc = staff("qc", "Kiran QC");
const purchaser = staff("purchaser", "Mehul Purchaser");
const manager = staff("manager", "Works Manager");
const accounts = staff("accounts", "Accounts Desk");

async function logInvoice(invoiceNo: string, extra?: Partial<Parameters<typeof createStoreInvoice>[0]>) {
  return createStoreInvoice(
    {
      vendor_gstin: "24AAHFN5613K1Z8",
      vendor_name: "Newtech Technology",
      invoice_no: invoiceNo,
      invoice_date: "2026-12-15",
      delivery_mode: "with_invoice",
      store_receipt_date: "2026-12-15",
      payment_terms_days: 10,
      freight: 100,
      taxable_value: 1600,
      cgst: 153,
      sgst: 153,
      gross_total: 2006,
      send_to_user: true,
      items: [
        {
          description: "P80 PLASMA TORCH HEAD",
          hsn: "85159000",
          qty: 2,
          unit: "PCS",
          rate: 800,
          taxable: 1600,
          line_total: 1600,
        },
      ],
      file: {
        name: "invoice.pdf",
        mime: "application/pdf",
        bytes: Buffer.from("%PDF-sample"),
      },
      ...extra,
    },
    store,
  );
}

describe("workflow, privacy, GRN, due dates", () => {
  beforeAll(async () => {
    await sql("select 1");
  });

  it("runs the full 6-stage clearance through Cleared & Due for Payment", async () => {
    const created = await logInvoice("WF-FULL-001");
    expect(created.grn_number).toMatch(/^GRN\/26-27\/\d{4}$/);
    expect(created.grn_status).toBe("pending_approval");
    expect(created.stage).toBe("pending_user");
    expect(created.due_date).toBe(calculateDueDate("2026-12-15", 10));

    await actOnInvoice(created.id, { action: "clear" }, user);
    await actOnInvoice(created.id, { action: "clear" }, qc);
    await actOnInvoice(created.id, { action: "clear" }, purchaser);
    await actOnInvoice(created.id, { action: "clear" }, manager);
    const cleared = await actOnInvoice(created.id, { action: "clear_for_payment" }, accounts);
    expect(cleared.stage).toBe("cleared");
    expect(cleared.grn_status).toBe("registered");
    expect(cleared.grn_registered_at).toBeTruthy();

    const due = await paymentQueue(true);
    expect(due.some((row) => row.id === created.id)).toBe(true);
  });

  it("strips rates and PDF access for user and qc", async () => {
    const created = await logInvoice("WF-PRIV-001");
    const detail = await getInvoice(created.id);
    expect(detail).toBeTruthy();
    const userView = publicInvoiceView(detail!, "user");
    const qcView = publicInvoiceView(detail!, "qc");
    expect(userView.gross_total).toBeNull();
    expect(userView.file_url).toBeNull();
    expect(userView.items[0]?.rate).toBeNull();
    expect(qcView.taxable_value).toBeNull();
    expect(containsFinancialLeak(userView).filter((k) => !k.endsWith("discount_pct"))).toEqual([]);
    const storeView = publicInvoiceView(detail!, "store");
    expect(storeView.gross_total).toBe(2006);
    expect(storeView.file_url).toContain("/file");
  });

  it("keeps partial acceptance warning across later stages and payment lists", async () => {
    const created = await logInvoice("WF-PART-001");
    const afterUser = await actOnInvoice(
      created.id,
      {
        action: "clear_partial",
        remarks: "Shortage of 1 pc",
        items: [
          {
            id: created.items[0].id,
            accepted_qty: 1,
            short_qty: 1,
            note: "Shortage of 1 pc",
          },
        ],
      },
      user,
    );
    expect(afterUser.has_partial_acceptance).toBe(true);
    await actOnInvoice(created.id, { action: "clear" }, qc);
    const purchaserView = await getInvoice(created.id);
    expect(purchaserView?.has_partial_acceptance).toBe(true);
    expect(purchaserView?.partial_summary).toMatch(/Shortage|Accepted/);
    await actOnInvoice(created.id, { action: "clear" }, purchaser);
    await actOnInvoice(created.id, { action: "clear" }, manager);
    const accountsView = await getInvoice(created.id);
    expect(accountsView?.has_partial_acceptance).toBe(true);
    await actOnInvoice(created.id, { action: "clear_for_payment" }, accounts);
    const all = await paymentQueue(false);
    const row = all.find((item) => item.id === created.id);
    expect(row?.has_partial_acceptance).toBe(true);
  });

  it("refuses line-item updates that belong to a different invoice", async () => {
    const first = await logInvoice("WF-ITEM-A");
    const second = await logInvoice("WF-ITEM-B");
    await expect(
      actOnInvoice(
        first.id,
        {
          action: "clear_partial",
          remarks: "Trying another invoice line",
          items: [
            {
              id: second.items[0].id,
              accepted_qty: 0,
              short_qty: 2,
              note: "cross invoice",
            },
          ],
        },
        user,
      ),
    ).rejects.toThrow(/does not belong to this invoice/);
    const untouched = await getInvoice(second.id);
    expect(untouched?.items[0]?.accepted_qty_user).toBeNull();
    expect(untouched?.items[0]?.short_qty_user).toBeNull();
    expect(untouched?.items[0]?.user_note).toBeNull();
  });

  it("generates unique GRNs, registers on Accounts clear, cancels permanently on rejection", async () => {
    const first = await logInvoice("WF-GRN-001");
    const second = await logInvoice("WF-GRN-002");
    expect(first.grn_number).not.toBe(second.grn_number);
    expect(first.grn_status).toBe("pending_approval");

    await actOnInvoice(first.id, { action: "reject", remarks: "Wrong material" }, user);
    const rejected = await getInvoice(first.id);
    expect(rejected?.stage).toBe("rejected");
    expect(rejected?.grn_status).toBe("cancelled");
    expect(rejected?.grn_cancel_reason).toBe("Wrong material");

    await expect(
      sql(`update grn_registry set status='pending_approval' where grn_number=$1`, [
        first.grn_number,
      ]),
    ).rejects.toThrow(/Cancelled GRN|non-usable|cannot/i);

    const resubmitted = await logInvoice("WF-GRN-001");
    expect(resubmitted.grn_number).not.toBe(first.grn_number);
    expect(resubmitted.grn_status).toBe("pending_approval");

    await expect(
      sql(`update invoices set grn_number=$1 where id=$2`, [first.grn_number, resubmitted.id]),
    ).rejects.toThrow(/cannot be changed|reassigned|Cancelled/i);
  });
});
