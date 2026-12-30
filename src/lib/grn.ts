import { fyShort } from "./fy";
import { sql, withTransaction } from "./db";
import type { GrnStatus } from "./types";

export function formatGrnNumber(financialYear: string, seq: number): string {
  return `GRN/${fyShort(financialYear)}/${String(seq).padStart(4, "0")}`;
}

export async function allocateGrn(financialYear: string, invoiceId: string): Promise<string> {
  return withTransaction(async (q) => {
    await q(
      `insert into grn_sequences (financial_year, last_value)
       values ($1, 0)
       on conflict (financial_year) do nothing`,
      [financialYear],
    );
    const rows = await q<{ last_value: number }>(
      `update grn_sequences
       set last_value = last_value + 1
       where financial_year = $1
       returning last_value`,
      [financialYear],
    );
    const seq = Number(rows[0]?.last_value ?? 0);
    if (!seq) throw new Error("Could not allocate GRN sequence");
    const grnNumber = formatGrnNumber(financialYear, seq);
    const existing = await q<{ grn_number: string; status: string }>(
      `select grn_number, status from grn_registry where grn_number = $1`,
      [grnNumber],
    );
    if (existing[0]) {
      throw new Error(`GRN ${grnNumber} already exists and cannot be reused`);
    }
    await q(
      `insert into grn_registry (grn_number, financial_year, seq, invoice_id, status)
       values ($1, $2, $3, $4, 'pending_approval')`,
      [grnNumber, financialYear, seq, invoiceId],
    );
    return grnNumber;
  });
}

export async function registerGrn(grnNumber: string): Promise<void> {
  const rows = await sql<{ status: GrnStatus }>(
    `select status from grn_registry where grn_number = $1`,
    [grnNumber],
  );
  const current = rows[0];
  if (!current) throw new Error(`GRN ${grnNumber} not found`);
  if (current.status === "cancelled") {
    throw new Error(`Cancelled GRN ${grnNumber} cannot be registered or reused`);
  }
  if (current.status === "registered") return;
  await sql(
    `update grn_registry
     set status = 'registered', registered_at = now()
     where grn_number = $1 and status = 'pending_approval'`,
    [grnNumber],
  );
  await sql(
    `update invoices
     set grn_status = 'registered', grn_registered_at = now(), updated_at = now()
     where grn_number = $1 and grn_status = 'pending_approval'`,
    [grnNumber],
  );
}

export async function cancelGrn(
  grnNumber: string,
  cancelledBy: string,
  reason: string,
): Promise<void> {
  const rows = await sql<{ status: GrnStatus }>(
    `select status from grn_registry where grn_number = $1`,
    [grnNumber],
  );
  const current = rows[0];
  if (!current) throw new Error(`GRN ${grnNumber} not found`);
  if (current.status === "cancelled") {
    throw new Error(`GRN ${grnNumber} is already Cancelled (Non-Usable)`);
  }
  if (current.status === "registered") {
    throw new Error(`Registered GRN ${grnNumber} cannot be cancelled from this action`);
  }
  await sql(
    `update grn_registry
     set status = 'cancelled',
         cancelled_at = now(),
         cancelled_by = $2,
         cancel_reason = $3
     where grn_number = $1 and status = 'pending_approval'`,
    [grnNumber, cancelledBy, reason],
  );
  await sql(
    `update invoices
     set grn_status = 'cancelled',
         grn_cancelled_at = now(),
         grn_cancelled_by = $2,
         grn_cancel_reason = $3,
         updated_at = now()
     where grn_number = $1`,
    [grnNumber, cancelledBy, reason],
  );
}

export async function assertGrnReusableForbidden(grnNumber: string): Promise<void> {
  const rows = await sql<{ status: string }>(
    `select status from grn_registry where grn_number = $1`,
    [grnNumber],
  );
  if (rows[0]?.status === "cancelled") {
    throw new Error(
      `GRN ${grnNumber} is Cancelled (Non-Usable) and can never be reused, reassigned, or reactivated`,
    );
  }
}

export async function tryReactivateCancelledGrn(grnNumber: string): Promise<never> {
  await sql(`update grn_registry set status = 'pending_approval' where grn_number = $1`, [
    grnNumber,
  ]);
  throw new Error("Reactivation should have been blocked");
}

export async function tryReassignCancelledGrn(
  grnNumber: string,
  newInvoiceId: string,
): Promise<never> {
  await sql(`update invoices set grn_number = $1 where id = $2`, [grnNumber, newInvoiceId]);
  throw new Error("Reassignment should have been blocked");
}
