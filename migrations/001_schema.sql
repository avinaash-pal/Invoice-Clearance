-- Vendor Invoice Clearance schema for Raj Engineering Services.
-- Designed so a later ERP merge can key vendors by GSTIN and invoices by
-- Vendor GSTIN + Invoice No. + Financial Year.

create table if not exists staff (
  id text primary key,
  name text not null,
  role text not null check (role in ('admin','store','user','qc','purchaser','manager','accounts')),
  whatsapp text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists vendors (
  gstin text primary key,
  name text not null,
  state_code text not null,
  default_credit_days integer not null default 0,
  payment_terms text,
  created_at timestamptz not null default now()
);

create table if not exists purchase_orders (
  po_no text primary key,
  vendor_gstin text not null references vendors(gstin),
  payment_terms_days integer,
  payment_terms text,
  created_at timestamptz not null default now()
);

create table if not exists grn_sequences (
  financial_year text primary key,
  last_value integer not null default 0
);

create table if not exists invoices (
  id text primary key,
  vendor_gstin text not null,
  vendor_name text not null,
  invoice_no text not null,
  invoice_date date not null,
  financial_year text not null,
  po_no text,
  is_proforma boolean not null default false,
  delivery_mode text check (delivery_mode in ('with_invoice','earlier_challan')),
  store_receipt_date date,
  store_notes text,
  payment_terms_days integer,
  due_date date,
  freight numeric(14,2) not null default 0,
  taxable_value numeric(14,2) not null default 0,
  cgst numeric(14,2) not null default 0,
  sgst numeric(14,2) not null default 0,
  igst numeric(14,2) not null default 0,
  round_off numeric(14,2) not null default 0,
  gross_total numeric(14,2) not null default 0,
  tds_note text,
  stage text not null default 'store_draft'
    check (stage in (
      'store_draft','pending_user','pending_qc','pending_purchaser',
      'pending_manager','pending_accounts','cleared','held','rejected'
    )),
  held_from_stage text,
  has_partial_acceptance boolean not null default false,
  partial_summary text,
  grn_number text not null unique,
  grn_status text not null default 'pending_approval'
    check (grn_status in ('pending_approval','registered','cancelled')),
  grn_registered_at timestamptz,
  grn_cancelled_at timestamptz,
  grn_cancelled_by text,
  grn_cancel_reason text,
  file_name text,
  file_mime text,
  file_bytes bytea,
  qc_photo_name text,
  qc_photo_mime text,
  qc_photo_bytes bytea,
  payment_date date,
  paid_amount numeric(14,2) not null default 0,
  created_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists invoices_vendor_invoice_fy_active
  on invoices (vendor_gstin, invoice_no, financial_year)
  where stage <> 'rejected';

create index if not exists invoices_stage_idx on invoices (stage);
create index if not exists invoices_due_date_idx on invoices (due_date);
create index if not exists invoices_grn_idx on invoices (grn_number);

create table if not exists invoice_items (
  id text primary key,
  invoice_id text not null references invoices(id),
  line_no integer not null,
  description text not null,
  hsn text,
  qty numeric(14,3) not null default 0,
  unit text,
  rate numeric(14,4),
  discount_pct numeric(8,2) not null default 0,
  taxable numeric(14,2),
  gst_rate numeric(8,2),
  gst_amount numeric(14,2),
  line_total numeric(14,2),
  accepted_qty_user numeric(14,3),
  short_qty_user numeric(14,3),
  user_note text,
  accepted_qty_qc numeric(14,3),
  rejected_qty_qc numeric(14,3),
  qc_note text
);

create index if not exists invoice_items_invoice_idx on invoice_items (invoice_id);

create table if not exists challans (
  id text primary key,
  invoice_id text not null references invoices(id),
  challan_no text not null,
  challan_date date
);

create table if not exists approvals (
  id text primary key,
  invoice_id text not null references invoices(id),
  stage text not null,
  action text not null,
  staff_id text,
  staff_name text not null,
  role text not null,
  remarks text,
  created_at timestamptz not null default now()
);

create index if not exists approvals_invoice_idx on approvals (invoice_id);

create table if not exists payments (
  id text primary key,
  invoice_id text not null references invoices(id),
  amount numeric(14,2) not null,
  payment_date date not null,
  mode text,
  utr text,
  recorded_by text,
  recorded_by_name text,
  created_at timestamptz not null default now()
);

create table if not exists grn_registry (
  grn_number text primary key,
  financial_year text not null,
  seq integer not null,
  invoice_id text not null,
  status text not null check (status in ('pending_approval','registered','cancelled')),
  created_at timestamptz not null default now(),
  registered_at timestamptz,
  cancelled_at timestamptz,
  cancelled_by text,
  cancel_reason text,
  unique (financial_year, seq)
);

create table if not exists notifications (
  id text primary key,
  role text not null,
  invoice_id text not null,
  title text not null,
  body text not null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists app_settings (
  key text primary key,
  value text not null
);

create table if not exists schema_migrations (
  name text primary key,
  applied_at timestamptz not null default now()
);

-- Cancelled GRNs are permanently retired: status cannot leave cancelled,
-- and the GRN number itself cannot be rewritten.
create or replace function protect_cancelled_grn()
returns trigger as $$
begin
  if old.status = 'cancelled' then
    if new.status is distinct from 'cancelled'
       or new.grn_number is distinct from old.grn_number
       or new.invoice_id is distinct from old.invoice_id then
      raise exception 'Cancelled GRN % is non-usable and cannot be reused, reassigned, or reactivated', old.grn_number;
    end if;
  end if;
  if new.grn_number is distinct from old.grn_number then
    raise exception 'GRN number cannot be changed';
  end if;
  return new;
end;
$$ language plpgsql;

drop trigger if exists grn_registry_protect_cancelled on grn_registry;
create trigger grn_registry_protect_cancelled
  before update on grn_registry
  for each row execute function protect_cancelled_grn();

create or replace function protect_cancelled_invoice_grn()
returns trigger as $$
begin
  if old.grn_status = 'cancelled' then
    if new.grn_status is distinct from 'cancelled'
       or new.grn_number is distinct from old.grn_number then
      raise exception 'Cancelled GRN % is non-usable and cannot be reused, reassigned, or reactivated', old.grn_number;
    end if;
  end if;
  if new.grn_number is distinct from old.grn_number then
    raise exception 'GRN number cannot be changed or reassigned';
  end if;
  return new;
end;
$$ language plpgsql;

drop trigger if exists invoices_protect_cancelled_grn on invoices;
create trigger invoices_protect_cancelled_grn
  before update on invoices
  for each row execute function protect_cancelled_invoice_grn();

create or replace function protect_grn_registry_delete()
returns trigger as $$
begin
  raise exception 'GRN registry rows cannot be deleted; cancelled GRNs stay retired forever';
end;
$$ language plpgsql;

drop trigger if exists grn_registry_no_delete on grn_registry;
create trigger grn_registry_no_delete
  before delete on grn_registry
  for each row execute function protect_grn_registry_delete();
