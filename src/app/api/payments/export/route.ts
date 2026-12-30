import ExcelJS from "exceljs";
import { paymentQueue } from "@/lib/invoices";
import { errorResponse, requireStaff } from "@/lib/session";
import { isPriceHiddenRole } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const session = await requireStaff(request);
    if (session instanceof Response) return session;
    if (isPriceHiddenRole(session.effectiveRole)) {
      return Response.json(
        { error: "Payment export is hidden for this role" },
        { status: 403, headers: { "cache-control": "private, no-store" } },
      );
    }
    const url = new URL(request.url);
    const dueOnly = url.searchParams.get("due") === "1";
    const rows = await paymentQueue(dueOnly);
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet(dueOnly ? "Due for Payment" : "Cleared for Payment");
    sheet.columns = [
      { header: "GRN", key: "grn", width: 18 },
      { header: "GRN Status", key: "grn_status", width: 22 },
      { header: "Vendor", key: "vendor", width: 32 },
      { header: "GSTIN", key: "gstin", width: 18 },
      { header: "Invoice No", key: "invoice_no", width: 18 },
      { header: "Store Receipt", key: "receipt", width: 14 },
      { header: "Due Date", key: "due", width: 14 },
      { header: "Days", key: "days", width: 10 },
      { header: "Gross Total", key: "gross", width: 14 },
      { header: "Paid", key: "paid", width: 12 },
      { header: "Balance", key: "balance", width: 12 },
      { header: "Status", key: "status", width: 16 },
      { header: "Partial Warning", key: "partial", width: 40 },
    ];
    for (const row of rows) {
      sheet.addRow({
        grn: row.grn_number,
        grn_status: row.grn_status,
        vendor: row.vendor_name,
        gstin: row.vendor_gstin,
        invoice_no: row.invoice_no,
        receipt: row.store_receipt_date,
        due: row.due_date,
        days: row.days_to_due,
        gross: row.gross_total,
        paid: row.paid_amount,
        balance: row.balance_due,
        status: row.payment_status,
        partial: row.has_partial_acceptance
          ? "PARTIAL ACCEPTANCE / SHORTAGE / QC REJECTION"
          : "",
      });
    }
    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
    return new Response(new Uint8Array(buffer), {
      headers: {
        "content-type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "content-disposition": `attachment; filename="${dueOnly ? "due-for-payment" : "cleared-for-payment"}.xlsx"`,
        "cache-control": "private, no-store",
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
