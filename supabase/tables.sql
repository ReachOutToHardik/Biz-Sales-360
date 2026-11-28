-- Biz Sales 360: proper tables for all business data (replaces the single app_data document).
-- Supabase -> SQL Editor -> New query -> paste all of this -> Run. Safe to run more than once.
-- Your existing data is copied into these tables automatically the next time the app loads.
-- The old app_data table is left as it is, as an extra backup.

-- ---------------------------------------------------------------------------------------------
-- Version number: goes up by one on every save, so two people can't overwrite each other.
create table if not exists public.app_meta (
  id int primary key default 1 check (id = 1),
  rev bigint not null default 0,
  updated_at timestamptz not null default now()
);
insert into public.app_meta (id, rev) values (1, 0) on conflict (id) do nothing;

-- Company details and numbering (one row).
create table if not exists public.settings (
  id int primary key default 1 check (id = 1),
  company text not null default '',
  address text,
  gstin text,
  phone text,
  email text,
  unit text not null default 'Nos',
  default_gst numeric(5,2) not null default 18,
  credit_days int not null default 30,
  inv_prefix text not null default '',
  ord_prefix text not null default '',
  next_inv int not null default 1,
  next_ord int not null default 1,
  work_days int not null default 26,
  work_hours numeric(4,1) not null default 8,
  weekly_off int not null default 0 check (weekly_off between -1 and 6),
  updated_at timestamptz not null default now()
);

create table if not exists public.clients (
  id text primary key,
  name text not null,
  contact text,
  phone text,
  email text,
  gstin text,
  city text,
  address text,
  credit_days int,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists clients_name on public.clients (name);

-- Our people and what they cost per hour / month.
create table if not exists public.staff (
  id text primary key,
  name text not null,
  role text,
  hourly_rate numeric(12,2) not null default 0,
  monthly_cost numeric(12,2),
  phone text,
  email text,
  active boolean not null default true,
  access text check (access in ('team', 'manager')),
  auth_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Work orders / projects.
create table if not exists public.orders (
  id text primary key,
  order_no text not null,
  date date not null,
  client_id text not null references public.clients (id),
  service text not null,
  site text,
  qty numeric(14,3) not null default 0,
  rate numeric(14,2) not null default 0,
  status text not null default 'Pending' check (status in ('Pending', 'In Progress', 'Submitted', 'Completed', 'Cancelled')),
  target_date date,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists orders_client on public.orders (client_id);
create index if not exists orders_date on public.orders (date);
create index if not exists orders_status on public.orders (status);

-- Who is assigned to each project.
create table if not exists public.order_team (
  order_id text not null references public.orders (id) on delete cascade,
  staff_id text not null references public.staff (id) on delete cascade,
  primary key (order_id, staff_id)
);
create index if not exists order_team_staff on public.order_team (staff_id);

create table if not exists public.invoices (
  id text primary key,
  invoice_no text not null,
  date date not null,
  due_date date,
  client_id text not null references public.clients (id),
  order_id text references public.orders (id) on delete set null,
  service text,
  reference text,
  qty numeric(14,3) not null default 0,
  rate numeric(14,2) not null default 0,
  gst numeric(5,2) not null default 0,
  other numeric(14,2) not null default 0,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists invoices_client on public.invoices (client_id);
create index if not exists invoices_order on public.invoices (order_id);
create index if not exists invoices_date on public.invoices (date);

create table if not exists public.payments (
  id text primary key,
  invoice_id text not null references public.invoices (id) on delete cascade,
  date date not null,
  amount numeric(14,2) not null,
  mode text,
  ref text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists payments_invoice on public.payments (invoice_id);
create index if not exists payments_date on public.payments (date);

-- Daily reports / hours. The hourly rate is copied in so later pay changes don't change past costs.
create table if not exists public.work_logs (
  id text primary key,
  order_id text not null references public.orders (id) on delete cascade,
  staff_id text not null references public.staff (id),
  date date not null,
  hours numeric(5,2) not null check (hours >= 0),
  hourly_rate numeric(12,2) not null default 0,
  task text,
  notes text,
  status text check (status in ('done', 'progress', 'blocked')),
  entered_by text check (entered_by in ('team', 'manager', 'auto')),
  created_at timestamptz,
  updated_at timestamptz not null default now()
);
create index if not exists work_logs_order on public.work_logs (order_id);
create index if not exists work_logs_staff on public.work_logs (staff_id);
create index if not exists work_logs_date on public.work_logs (date);

-- Travel, stay, lab, printing, govt fees... booked against a project (optionally for one person).
create table if not exists public.expenses (
  id text primary key,
  order_id text not null references public.orders (id) on delete cascade,
  staff_id text references public.staff (id),
  date date not null,
  category text not null,
  amount numeric(14,2) not null,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists expenses_order on public.expenses (order_id);
create index if not exists expenses_date on public.expenses (date);

-- ---------------------------------------------------------------------------------------------
-- Everything in one go, for the app (one call, no row limits).
create or replace function public.load_db() returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object(
    'rev', (select rev from app_meta where id = 1),
    'settings', (select jsonb_strip_nulls(to_jsonb(s) - 'id' - 'updated_at') from settings s where id = 1),
    'clients', coalesce((select jsonb_agg(jsonb_strip_nulls(to_jsonb(c) - 'created_at' - 'updated_at') order by c.name) from clients c), '[]'),
    'staff', coalesce((select jsonb_agg(jsonb_strip_nulls(to_jsonb(p) - 'created_at' - 'updated_at') order by p.name) from staff p), '[]'),
    'orders', coalesce((select jsonb_agg(jsonb_strip_nulls(to_jsonb(o) - 'created_at' - 'updated_at')
                 || jsonb_build_object('team', coalesce((select jsonb_agg(t.staff_id order by t.staff_id) from order_team t where t.order_id = o.id), '[]'))
                 order by o.date, o.order_no) from orders o), '[]'),
    'invoices', coalesce((select jsonb_agg(jsonb_strip_nulls(to_jsonb(i) - 'created_at' - 'updated_at') order by i.date, i.invoice_no) from invoices i), '[]'),
    'payments', coalesce((select jsonb_agg(jsonb_strip_nulls(to_jsonb(p) - 'created_at' - 'updated_at') order by p.date) from payments p), '[]'),
    'work_logs', coalesce((select jsonb_agg(jsonb_strip_nulls(to_jsonb(w) - 'updated_at') order by w.date, w.created_at) from work_logs w), '[]'),
    'expenses', coalesce((select jsonb_agg(jsonb_strip_nulls(to_jsonb(x) - 'created_at' - 'updated_at') order by x.date) from expenses x), '[]')
  );
$$;

-- Apply one save: rows to add/update and ids to delete, per table. All or nothing.
-- Fails with 'stale' if someone else saved since p_base_rev.
create or replace function public.save_changes(p_base_rev bigint, p_changes jsonb) returns bigint
language plpgsql set search_path = public as $$
declare
  new_rev bigint;
  up jsonb;
begin
  update app_meta set rev = rev + 1, updated_at = now() where id = 1 and rev = p_base_rev returning rev into new_rev;
  if new_rev is null then
    raise exception 'stale';
  end if;

  -- Deletes, children first
  delete from payments  where id in (select jsonb_array_elements_text(coalesce(p_changes #> '{payments,delete}', '[]')));
  delete from expenses  where id in (select jsonb_array_elements_text(coalesce(p_changes #> '{expenses,delete}', '[]')));
  delete from work_logs where id in (select jsonb_array_elements_text(coalesce(p_changes #> '{work_logs,delete}', '[]')));
  delete from invoices  where id in (select jsonb_array_elements_text(coalesce(p_changes #> '{invoices,delete}', '[]')));
  delete from orders    where id in (select jsonb_array_elements_text(coalesce(p_changes #> '{orders,delete}', '[]')));
  delete from staff     where id in (select jsonb_array_elements_text(coalesce(p_changes #> '{staff,delete}', '[]')));
  delete from clients   where id in (select jsonb_array_elements_text(coalesce(p_changes #> '{clients,delete}', '[]')));

  -- Settings
  if p_changes ? 'settings' then
    insert into settings (id, company, address, gstin, phone, email, unit, default_gst, credit_days, inv_prefix, ord_prefix, next_inv, next_ord, work_days, work_hours, weekly_off, updated_at)
    select 1, coalesce(company, ''), address, gstin, phone, email, coalesce(unit, 'Nos'), coalesce(default_gst, 0), coalesce(credit_days, 30), coalesce(inv_prefix, ''), coalesce(ord_prefix, ''),
           coalesce(next_inv, 1), coalesce(next_ord, 1), coalesce(work_days, 26), coalesce(work_hours, 8), coalesce(weekly_off, 0), now()
    from jsonb_populate_record(null::settings, p_changes -> 'settings')
    on conflict (id) do update set company = excluded.company, address = excluded.address, gstin = excluded.gstin, phone = excluded.phone, email = excluded.email,
      unit = excluded.unit, default_gst = excluded.default_gst, credit_days = excluded.credit_days, inv_prefix = excluded.inv_prefix, ord_prefix = excluded.ord_prefix,
      next_inv = excluded.next_inv, next_ord = excluded.next_ord, work_days = excluded.work_days, work_hours = excluded.work_hours, weekly_off = excluded.weekly_off, updated_at = now();
  end if;

  -- Upserts, parents first
  insert into clients (id, name, contact, phone, email, gstin, city, address, credit_days)
  select id, name, contact, phone, email, gstin, city, address, credit_days
  from jsonb_populate_recordset(null::clients, coalesce(p_changes #> '{clients,upsert}', '[]'))
  on conflict (id) do update set name = excluded.name, contact = excluded.contact, phone = excluded.phone, email = excluded.email, gstin = excluded.gstin,
    city = excluded.city, address = excluded.address, credit_days = excluded.credit_days, updated_at = now();

  insert into staff (id, name, role, hourly_rate, monthly_cost, phone, email, active, access, auth_id)
  select id, name, role, coalesce(hourly_rate, 0), monthly_cost, phone, email, coalesce(active, true), access, auth_id
  from jsonb_populate_recordset(null::staff, coalesce(p_changes #> '{staff,upsert}', '[]'))
  on conflict (id) do update set name = excluded.name, role = excluded.role, hourly_rate = excluded.hourly_rate, monthly_cost = excluded.monthly_cost, phone = excluded.phone,
    email = excluded.email, active = excluded.active, access = excluded.access, auth_id = excluded.auth_id, updated_at = now();

  up := coalesce(p_changes #> '{orders,upsert}', '[]');
  insert into orders (id, order_no, date, client_id, service, site, qty, rate, status, target_date, notes)
  select id, order_no, date, client_id, service, site, coalesce(qty, 0), coalesce(rate, 0), coalesce(status, 'Pending'), target_date, notes
  from jsonb_populate_recordset(null::orders, up)
  on conflict (id) do update set order_no = excluded.order_no, date = excluded.date, client_id = excluded.client_id, service = excluded.service, site = excluded.site,
    qty = excluded.qty, rate = excluded.rate, status = excluded.status, target_date = excluded.target_date, notes = excluded.notes, updated_at = now();
  delete from order_team where order_id in (select o ->> 'id' from jsonb_array_elements(up) o);
  insert into order_team (order_id, staff_id)
  select o ->> 'id', t from jsonb_array_elements(up) o, jsonb_array_elements_text(coalesce(o -> 'team', '[]')) t
  where exists (select 1 from staff s where s.id = t)
  on conflict do nothing;

  insert into invoices (id, invoice_no, date, due_date, client_id, order_id, service, reference, qty, rate, gst, other, notes)
  select id, invoice_no, date, due_date, client_id, order_id, service, reference, coalesce(qty, 0), coalesce(rate, 0), coalesce(gst, 0), coalesce(other, 0), notes
  from jsonb_populate_recordset(null::invoices, coalesce(p_changes #> '{invoices,upsert}', '[]'))
  on conflict (id) do update set invoice_no = excluded.invoice_no, date = excluded.date, due_date = excluded.due_date, client_id = excluded.client_id, order_id = excluded.order_id,
    service = excluded.service, reference = excluded.reference, qty = excluded.qty, rate = excluded.rate, gst = excluded.gst, other = excluded.other, notes = excluded.notes, updated_at = now();

  insert into payments (id, invoice_id, date, amount, mode, ref, notes)
  select id, invoice_id, date, amount, mode, ref, notes
  from jsonb_populate_recordset(null::payments, coalesce(p_changes #> '{payments,upsert}', '[]'))
  on conflict (id) do update set invoice_id = excluded.invoice_id, date = excluded.date, amount = excluded.amount, mode = excluded.mode, ref = excluded.ref, notes = excluded.notes, updated_at = now();

  insert into work_logs (id, order_id, staff_id, date, hours, hourly_rate, task, notes, status, entered_by, created_at)
  select id, order_id, staff_id, date, hours, coalesce(hourly_rate, 0), task, notes, status, entered_by, coalesce(created_at, now())
  from jsonb_populate_recordset(null::work_logs, coalesce(p_changes #> '{work_logs,upsert}', '[]'))
  on conflict (id) do update set order_id = excluded.order_id, staff_id = excluded.staff_id, date = excluded.date, hours = excluded.hours, hourly_rate = excluded.hourly_rate,
    task = excluded.task, notes = excluded.notes, status = excluded.status, entered_by = excluded.entered_by, created_at = excluded.created_at, updated_at = now();

  insert into expenses (id, order_id, staff_id, date, category, amount, notes)
  select id, order_id, staff_id, date, category, amount, notes
  from jsonb_populate_recordset(null::expenses, coalesce(p_changes #> '{expenses,upsert}', '[]'))
  on conflict (id) do update set order_id = excluded.order_id, staff_id = excluded.staff_id, date = excluded.date, category = excluded.category, amount = excluded.amount,
    notes = excluded.notes, updated_at = now();

  return new_rev;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Lock it down: only the app's server (secret key) can read or write. The public key gets nothing.
do $$
declare t text;
begin
  foreach t in array array['app_meta', 'settings', 'clients', 'staff', 'orders', 'order_team', 'invoices', 'payments', 'work_logs', 'expenses'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;
revoke all on function public.load_db() from public, anon, authenticated;
revoke all on function public.save_changes(bigint, jsonb) from public, anon, authenticated;
grant execute on function public.load_db() to service_role;
grant execute on function public.save_changes(bigint, jsonb) to service_role;
