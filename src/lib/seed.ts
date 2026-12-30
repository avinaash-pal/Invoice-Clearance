import { readFile } from "node:fs/promises";
import path from "node:path";
import { sql } from "./db";
import { calculateDueDate } from "./due-date";
import { formatGrnNumber } from "./grn";

let seeding: Promise<void> | null = null;

export async function ensureSeeded(): Promise<void> {
  seeding ??= seedIfEmpty().catch((error) => {
    seeding = null;
    throw error;
  });
  await seeding;
}

async function seedIfEmpty() {
  const rows = await sql<{ n: string }>(`select count(*)::text as n from staff`);
  if (Number(rows[0]?.n ?? 0) > 0) return;
  await seed();
}

async function seed() {
  const staff = [
    ["staff_admin", "Avinaash", "admin", "+919825000001"],
    ["staff_store", "Ramesh Store", "store", "+919825000002"],
    ["staff_user", "Piyush User", "user", "+919825000003"],
    ["staff_qc", "Kiran QC", "qc", "+919825000004"],
    ["staff_purchaser", "Mehul Purchaser", "purchaser", "+919825000005"],
    ["staff_manager", "Works Manager", "manager", "+919825000006"],
    ["staff_accounts", "Accounts Desk", "accounts", "+919825000007"],
  ];
  for (const [id, name, role, whatsapp] of staff) {
    await sql(
      `insert into staff (id, name, role, whatsapp) values ($1,$2,$3,$4)`,
      [id, name, role, whatsapp],
    );
  }

  const vendors = [
    ["24ABAPS5276M1Z8", "Tube Trading Co.", "24", 0, "100% against PI"],
    ["24AAHFN5613K1Z8", "Newtech Technology", "24", 0, "Credit Days: 0"],
    ["24AERPP3165J1Z2", "Patel Tools & Abrasives", "24", 30, "30 days"],
    ["24AIYPC0922B1ZP", "Rajeshwar Metal & Fasteners", "24", 15, "15 days"],
    ["24AIYPS1552K1ZM", "Aerochem Laboratories", "24", 15, "15 Days"],
  ];
  for (const [gstin, name, state, days, terms] of vendors) {
    await sql(
      `insert into vendors (gstin, name, state_code, default_credit_days, payment_terms)
       values ($1,$2,$3,$4,$5)`,
      [gstin, name, state, days, terms],
    );
  }

  await sql(
    `insert into purchase_orders (po_no, vendor_gstin, payment_terms_days, payment_terms)
     values ('PO/26-27/0142', '24AERPP3165J1Z2', 21, '21 days from GRN')`,
  );

  type SeedInvoice = {
    id: string;
    seq: number;
    vendor_gstin: string;
    vendor_name: string;
    invoice_no: string;
    invoice_date: string;
    po_no: string | null;
    is_proforma?: boolean;
    delivery_mode: "with_invoice" | "earlier_challan";
    store_receipt_date: string;
    terms: number;
    freight?: number;
    taxable: number;
    cgst: number;
    sgst: number;
    round_off?: number;
    gross: number;
    stage: string;
    held_from?: string | null;
    partial?: boolean;
    partial_summary?: string | null;
    paid?: number;
    payment_date?: string | null;
    grn_status?: "pending_approval" | "registered" | "cancelled";
    cancel_reason?: string;
    items: Array<{
      description: string;
      hsn: string;
      qty: number;
      unit: string;
      rate: number;
      discount_pct?: number;
      taxable: number;
      accepted_qty_user?: number;
      short_qty_user?: number;
      user_note?: string;
      accepted_qty_qc?: number;
      rejected_qty_qc?: number;
      qc_note?: string;
    }>;
    challans?: Array<{ no: string; date: string }>;
  };

  const invoices: SeedInvoice[] = [
    {
      id: "inv_newtech",
      seq: 1,
      vendor_gstin: "24AAHFN5613K1Z8",
      vendor_name: "Newtech Technology",
      invoice_no: "NT2026/2842",
      invoice_date: "2026-12-08",
      po_no: null,
      delivery_mode: "with_invoice",
      store_receipt_date: "2026-12-08",
      terms: 0,
      freight: 100,
      taxable: 1700,
      cgst: 153,
      sgst: 153,
      gross: 2006,
      stage: "pending_user",
      items: [
        {
          description: "P80 PLASMA TORCH HEAD",
          hsn: "85159000",
          qty: 1,
          unit: "PCS",
          rate: 1600,
          taxable: 1600,
        },
      ],
      challans: [{ no: "3195/27", date: "2026-12-08" }],
    },
    {
      id: "inv_patel",
      seq: 2,
      vendor_gstin: "24AERPP3165J1Z2",
      vendor_name: "Patel Tools & Abrasives",
      invoice_no: "PTA7325/26-27",
      invoice_date: "2026-12-09",
      po_no: null,
      delivery_mode: "with_invoice",
      store_receipt_date: "2026-12-09",
      terms: 30,
      taxable: 1723.3,
      cgst: 155.1,
      sgst: 155.1,
      round_off: 0.5,
      gross: 2034,
      stage: "pending_qc",
      items: [
        { description: "S T DRILL 4.0MM HSS INDIAN TOOL IT", hsn: "82075000", qty: 1, unit: "Nos", rate: 177.2, discount_pct: 50, taxable: 88.6 },
        { description: "S T DRILL 4.5MM HSS INDIAN TOOL IT", hsn: "82075000", qty: 1, unit: "Nos", rate: 282.6, discount_pct: 50, taxable: 141.3 },
        { description: "S T DRILL 5.0MM HSS INDIAN TOOL IT", hsn: "82075000", qty: 1, unit: "Nos", rate: 306.8, discount_pct: 50, taxable: 153.4 },
        { description: "ARGON COLLET 3.0MM 600AMP TIGWELD", hsn: "85159000", qty: 5, unit: "Nos", rate: 120, taxable: 600 },
        { description: "5 MTR M TAPE 19MM BASIK", hsn: "90178010", qty: 1, unit: "Nos", rate: 115, taxable: 115 },
        { description: "Black Glass 13No", hsn: "70200090", qty: 5, unit: "Nos", rate: 45, taxable: 225 },
        { description: "Green Duster Bombay", hsn: "34059090", qty: 5, unit: "Nos", rate: 80, taxable: 400 },
      ],
    },
    {
      id: "inv_aerochem",
      seq: 3,
      vendor_gstin: "24AIYPS1552K1ZM",
      vendor_name: "Aerochem Laboratories",
      invoice_no: "1098/26-27",
      invoice_date: "2026-12-12",
      po_no: null,
      delivery_mode: "with_invoice",
      store_receipt_date: "2026-12-12",
      terms: 15,
      taxable: 7875,
      cgst: 709,
      sgst: 709,
      gross: 9293,
      stage: "pending_purchaser",
      partial: true,
      partial_summary:
        "Argon Grade-1: Billed 14 cum / Accepted 12 / Short-Rejected 2 — 2 cylinders leaking, accepted 12 cum only",
      items: [
        {
          description: "Argon Grade-1 02 Nos Cylinder x 07 Cum In Returnable Cylinder",
          hsn: "28042100",
          qty: 14,
          unit: "cumt",
          rate: 175,
          taxable: 2450,
          accepted_qty_user: 12,
          short_qty_user: 2,
          user_note: "2 cylinders leaking, accepted 12 cum only",
        },
        {
          description: "Argon Industrial Gas 05 Nos Cylinder x 07 Cum In Returnable Cylinder",
          hsn: "28042100",
          qty: 35,
          unit: "cumt",
          rate: 155,
          taxable: 5425,
          accepted_qty_user: 35,
          short_qty_user: 0,
        },
      ],
    },
    {
      id: "inv_rajeshwar",
      seq: 4,
      vendor_gstin: "24AIYPC0922B1ZP",
      vendor_name: "Rajeshwar Metal & Fasteners",
      invoice_no: "2064/26",
      invoice_date: "2026-11-22",
      po_no: null,
      delivery_mode: "earlier_challan",
      store_receipt_date: "2026-11-22",
      terms: 15,
      taxable: 5500,
      cgst: 495,
      sgst: 495,
      gross: 6490,
      stage: "pending_manager",
      items: [
        { description: "Ss 304 Hex Nut 16mm", hsn: "73181500", qty: 12, unit: "EA", rate: 11, taxable: 132 },
        { description: "Ss 316 Hex Nut 16mm", hsn: "73181500", qty: 24, unit: "EA", rate: 19, taxable: 456 },
        { description: "SS 316 WASHER 16MM", hsn: "7318", qty: 12, unit: "EA", rate: 5, taxable: 60 },
        { description: "Ss 304 Hex Nut 16mm", hsn: "73181500", qty: 12, unit: "EA", rate: 11, taxable: 132 },
        { description: "Ss 316 Bolt + Washer 20x120mm", hsn: "7318", qty: 16, unit: "EA", rate: 185, taxable: 2960 },
        { description: "Ss 316 Dom Nut 20mm", hsn: "73181500", qty: 16, unit: "EA", rate: 110, taxable: 1760 },
      ],
      challans: [{ no: "DC-2064", date: "2026-11-20" }],
    },
    {
      id: "inv_accounts",
      seq: 5,
      vendor_gstin: "24AERPP3165J1Z2",
      vendor_name: "Patel Tools & Abrasives",
      invoice_no: "PTA7401/26-27",
      invoice_date: "2026-12-18",
      po_no: "PO/26-27/0142",
      delivery_mode: "with_invoice",
      store_receipt_date: "2026-12-18",
      terms: 21,
      taxable: 860,
      cgst: 77.4,
      sgst: 77.4,
      gross: 1015,
      stage: "pending_accounts",
      items: [
        { description: "CUTTING WHEEL 4 INCH", hsn: "68042220", qty: 20, unit: "Nos", rate: 43, taxable: 860 },
      ],
    },
    {
      id: "inv_overdue",
      seq: 6,
      vendor_gstin: "24AIYPC0922B1ZP",
      vendor_name: "Rajeshwar Metal & Fasteners",
      invoice_no: "1988/26",
      invoice_date: "2026-11-10",
      po_no: null,
      delivery_mode: "with_invoice",
      store_receipt_date: "2026-11-10",
      terms: 15,
      taxable: 2400,
      cgst: 216,
      sgst: 216,
      gross: 2832,
      stage: "cleared",
      grn_status: "registered",
      items: [
        { description: "Ss 304 Hex Bolt 12x50", hsn: "73181500", qty: 100, unit: "EA", rate: 24, taxable: 2400 },
      ],
    },
    {
      id: "inv_due_today",
      seq: 7,
      vendor_gstin: "24AAHFN5613K1Z8",
      vendor_name: "Newtech Technology",
      invoice_no: "NT2026/2901",
      invoice_date: "2026-12-13",
      po_no: null,
      delivery_mode: "with_invoice",
      store_receipt_date: "2026-12-13",
      terms: 15,
      taxable: 3200,
      cgst: 288,
      sgst: 288,
      gross: 3776,
      stage: "cleared",
      grn_status: "registered",
      items: [
        { description: "P80 ELECTRODE", hsn: "85159000", qty: 2, unit: "PCS", rate: 1600, taxable: 3200 },
      ],
    },
    {
      id: "inv_not_due",
      seq: 8,
      vendor_gstin: "24AERPP3165J1Z2",
      vendor_name: "Patel Tools & Abrasives",
      invoice_no: "PTA7502/26-27",
      invoice_date: "2026-12-20",
      po_no: null,
      delivery_mode: "with_invoice",
      store_receipt_date: "2026-12-20",
      terms: 30,
      taxable: 500,
      cgst: 45,
      sgst: 45,
      gross: 590,
      stage: "cleared",
      grn_status: "registered",
      items: [
        { description: "WELDING GLOVES", hsn: "42032910", qty: 10, unit: "Nos", rate: 50, taxable: 500 },
      ],
    },
    {
      id: "inv_partial_pay",
      seq: 9,
      vendor_gstin: "24AIYPS1552K1ZM",
      vendor_name: "Aerochem Laboratories",
      invoice_no: "1102/26-27",
      invoice_date: "2026-12-01",
      po_no: null,
      delivery_mode: "with_invoice",
      store_receipt_date: "2026-12-01",
      terms: 15,
      taxable: 3500,
      cgst: 315,
      sgst: 315,
      gross: 4130,
      stage: "cleared",
      grn_status: "registered",
      paid: 2000,
      payment_date: "2026-12-20",
      partial: true,
      partial_summary:
        "Argon Industrial Gas: Billed 21 cum / Accepted 18 / Short-Rejected 3 — QC rejected 3 cum moisture",
      items: [
        {
          description: "Argon Industrial Gas",
          hsn: "28042100",
          qty: 21,
          unit: "cumt",
          rate: 155,
          taxable: 3255,
          accepted_qty_qc: 18,
          rejected_qty_qc: 3,
          qc_note: "QC rejected 3 cum moisture",
        },
      ],
    },
    {
      id: "inv_paid",
      seq: 10,
      vendor_gstin: "24ABAPS5276M1Z8",
      vendor_name: "Tube Trading Co.",
      invoice_no: "88/26-27",
      invoice_date: "2026-11-05",
      po_no: null,
      delivery_mode: "with_invoice",
      store_receipt_date: "2026-11-05",
      terms: 0,
      taxable: 10000,
      cgst: 900,
      sgst: 900,
      gross: 11800,
      stage: "cleared",
      grn_status: "registered",
      paid: 11800,
      payment_date: "2026-11-06",
      items: [
        { description: "MS PIPE C-CLASS 80NB", hsn: "73063090", qty: 10, unit: "Mtr", rate: 1000, taxable: 10000 },
      ],
    },
    {
      id: "inv_rejected",
      seq: 11,
      vendor_gstin: "24ABAPS5276M1Z8",
      vendor_name: "Tube Trading Co.",
      invoice_no: "100/26-27",
      invoice_date: "2026-12-21",
      po_no: null,
      is_proforma: true,
      delivery_mode: "with_invoice",
      store_receipt_date: "2026-12-21",
      terms: 0,
      taxable: 463772.43,
      cgst: 41739.53,
      sgst: 41739.53,
      round_off: -0.49,
      gross: 547251,
      stage: "rejected",
      grn_status: "cancelled",
      cancel_reason: "Proforma invoice — wait for tax invoice before GRN registration",
      items: [
        { description: "MS PIPE (C-CLASS PIPE SIZE : 80NB)", hsn: "73063090", qty: 12, unit: "Mtr", rate: 667.26, taxable: 8007.12 },
      ],
    },
    {
      id: "inv_store",
      seq: 12,
      vendor_gstin: "24AAHFN5613K1Z8",
      vendor_name: "Newtech Technology",
      invoice_no: "NT2026/2910",
      invoice_date: "2026-12-26",
      po_no: null,
      delivery_mode: "with_invoice",
      store_receipt_date: "2026-12-26",
      terms: 0,
      taxable: 900,
      cgst: 81,
      sgst: 81,
      gross: 1062,
      stage: "store_draft",
      items: [
        { description: "PLASMA CONSUMABLE KIT", hsn: "85159000", qty: 1, unit: "SET", rate: 900, taxable: 900 },
      ],
    },
  ];

  await sql(
    `insert into grn_sequences (financial_year, last_value) values ('2026-27', $1)`,
    [invoices.length],
  );

  for (const inv of invoices) {
    const grn = formatGrnNumber("2026-27", inv.seq);
    const due = calculateDueDate(inv.store_receipt_date, inv.terms);
    const grnStatus = inv.grn_status ?? "pending_approval";
    await sql(
      `insert into invoices (
        id, vendor_gstin, vendor_name, invoice_no, invoice_date, financial_year, po_no, is_proforma,
        delivery_mode, store_receipt_date, payment_terms_days, due_date, freight, taxable_value,
        cgst, sgst, igst, round_off, gross_total, stage, held_from_stage, has_partial_acceptance,
        partial_summary, grn_number, grn_status, grn_registered_at, grn_cancelled_at, grn_cancelled_by,
        grn_cancel_reason, paid_amount, payment_date, created_by
      ) values (
        $1,$2,$3,$4,$5,'2026-27',$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,0,$16,$17,$18,$19,$20,$21,$22,$23,
        $24,$25,$26,$27,$28,$29,'staff_store'
      )`,
      [
        inv.id,
        inv.vendor_gstin,
        inv.vendor_name,
        inv.invoice_no,
        inv.invoice_date,
        inv.po_no,
        Boolean(inv.is_proforma),
        inv.delivery_mode,
        inv.store_receipt_date,
        inv.terms,
        due,
        inv.freight ?? 0,
        inv.taxable,
        inv.cgst,
        inv.sgst,
        inv.round_off ?? 0,
        inv.gross,
        inv.stage,
        inv.held_from ?? null,
        Boolean(inv.partial),
        inv.partial_summary ?? null,
        grn,
        grnStatus,
        grnStatus === "registered" ? "2026-12-22T10:00:00Z" : null,
        grnStatus === "cancelled" ? "2026-12-22T11:00:00Z" : null,
        grnStatus === "cancelled" ? "Piyush User" : null,
        inv.cancel_reason ?? null,
        inv.paid ?? 0,
        inv.payment_date ?? null,
      ],
    );
    await sql(
      `insert into grn_registry (
        grn_number, financial_year, seq, invoice_id, status, registered_at, cancelled_at, cancelled_by, cancel_reason
      ) values ($1,'2026-27',$2,$3,$4,$5,$6,$7,$8)`,
      [
        grn,
        inv.seq,
        inv.id,
        grnStatus,
        grnStatus === "registered" ? "2026-12-22T10:00:00Z" : null,
        grnStatus === "cancelled" ? "2026-12-22T11:00:00Z" : null,
        grnStatus === "cancelled" ? "Piyush User" : null,
        inv.cancel_reason ?? null,
      ],
    );
    let line = 1;
    for (const item of inv.items) {
      await sql(
        `insert into invoice_items (
          id, invoice_id, line_no, description, hsn, qty, unit, rate, discount_pct, taxable, gst_rate, gst_amount, line_total,
          accepted_qty_user, short_qty_user, user_note, accepted_qty_qc, rejected_qty_qc, qc_note
        ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,18,$11,$12,$13,$14,$15,$16,$17,$18)`,
        [
          `${inv.id}_itm_${line}`,
          inv.id,
          line,
          item.description,
          item.hsn,
          item.qty,
          item.unit,
          item.rate,
          item.discount_pct ?? 0,
          item.taxable,
          Math.round(item.taxable * 0.18 * 100) / 100,
          item.taxable,
          item.accepted_qty_user ?? null,
          item.short_qty_user ?? null,
          item.user_note ?? null,
          item.accepted_qty_qc ?? null,
          item.rejected_qty_qc ?? null,
          item.qc_note ?? null,
        ],
      );
      line++;
    }
    for (const challan of inv.challans ?? []) {
      await sql(
        `insert into challans (id, invoice_id, challan_no, challan_date) values ($1,$2,$3,$4)`,
        [`${inv.id}_ch_${challan.no}`, inv.id, challan.no, challan.date],
      );
    }
    await sql(
      `insert into approvals (id, invoice_id, stage, action, staff_id, staff_name, role, remarks)
       values ($1,$2,'store_draft','store_log','staff_store','Ramesh Store','store','Seeded sample')`,
      [`${inv.id}_apr_store`, inv.id],
    );
  }

  const sampleFiles: Array<[string, string]> = [
    ["inv_newtech", "Sample-Purchase-Newtech-NT2026-2842_4d75.pdf"],
    ["inv_patel", "Sample-Purchase-PatelTools-PTA7325-26-27_5e00.pdf"],
    ["inv_aerochem", "Sample-Purchase-Aerochem-1098-26-27_b05b.pdf"],
    ["inv_rajeshwar", "Sample-Purchase-RajeshwarMetal-2064-26_7c86.pdf"],
    ["inv_rejected", "Sample-Purchase-TubeTrading-100-26-27-Proforma_3853.pdf"],
  ];
  for (const [invoiceId, filename] of sampleFiles) {
    try {
      const bytes = await readFile(path.join(process.cwd(), "tests/fixtures", filename));
      await sql(
        `update invoices set file_name=$2, file_mime='application/pdf', file_bytes=$3 where id=$1`,
        [invoiceId, filename, bytes],
      );
    } catch {
      // Fixtures may be absent in some deploys; invoices still work without the PDF.
    }
  }

  await sql(
    `insert into payments (id, invoice_id, amount, payment_date, mode, utr, recorded_by, recorded_by_name)
     values
     ('pay_partial','inv_partial_pay',2000,'2026-12-20','NEFT','UTRPARTIAL001','staff_accounts','Accounts Desk'),
     ('pay_full','inv_paid',11800,'2026-11-06','RTGS','UTRPAID001','staff_accounts','Accounts Desk')`,
  );

  await sql(
    `insert into notifications (id, role, invoice_id, title, body) values
     ('ntf_user','user','inv_newtech','Invoice pending your verification','Newtech Technology NT2026/2842 · GRN/26-27/0001'),
     ('ntf_qc','qc','inv_patel','Invoice pending QC','Patel Tools & Abrasives PTA7325/26-27 · GRN/26-27/0002')`,
  );

  await sql(
    `insert into app_settings (key, value) values
     ('whatsapp_webhook_enabled','false'),
     ('whatsapp_webhook_url',''),
     ('company_name','Raj Engineering Services')
     on conflict (key) do nothing`,
  );
}
