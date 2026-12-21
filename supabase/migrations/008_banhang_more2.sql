-- Xuất dùng nội bộ, hóa đơn đầu vào, mua dịch vụ
alter table bh_writeoffs add column if not exists kind text not null default 'huy';   -- huy | noibo

create or replace function bh_writeoff(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare me bh_staff; it jsonb; pr bh_products; q numeric; v_tot bigint := 0; arr jsonb := '[]'; v_code text; v_kind text := case when p ->> 'kind' = 'noibo' then 'noibo' else 'huy' end;
begin
  me := bh_need('hang');
  v_code := bh_code(case v_kind when 'noibo' then 'XNB' else 'XH' end);
  for it in select * from jsonb_array_elements(coalesce(p -> 'items','[]')) loop
    select * into pr from bh_products where id = (it ->> 'product_id')::bigint for update;
    if not found then continue; end if;
    q := (it ->> 'qty')::numeric; if q is null or q <= 0 then continue; end if;
    perform bh_move(pr.id, -q, case v_kind when 'noibo' then 'xuat_noibo' else 'xuat_huy' end, v_code, me.username, coalesce(p ->> 'reason',''));
    arr := arr || jsonb_build_object('product_id', pr.id, 'code', pr.code, 'name', pr.name, 'unit', pr.unit, 'qty', q, 'cost', pr.cost);
    v_tot := v_tot + round(pr.cost * q);
  end loop;
  if jsonb_array_length(arr) = 0 then raise exception 'Chưa có hàng trong phiếu'; end if;
  insert into bh_writeoffs (code, staff, items, total_cost, reason, note, kind) values (v_code, me.username, arr, v_tot, left(coalesce(p ->> 'reason',''), 200), left(coalesce(p ->> 'note',''), 500), v_kind);
  return jsonb_build_object('code', v_code, 'total', v_tot);
end $$;

create table if not exists bh_input_invoices (
  id bigserial primary key, code text not null unique, created_at timestamptz not null default now(), staff text not null default '',
  supplier_id bigint references bh_suppliers on delete set null, supplier_name text not null default '', tax_code text not null default '',
  serial text not null default '', invoice_no text not null default '', invoice_date date,
  amount bigint not null default 0, vat_rate numeric(5,2) not null default 0, vat bigint not null default 0, total bigint not null default 0,
  purchase_code text not null default '', note text not null default '', status text not null default 'done' check (status in ('done','cancelled'))
);
drop trigger if exists bh_input_invoices_code on bh_input_invoices;
create trigger bh_input_invoices_code before insert on bh_input_invoices for each row execute function bh_autocode('HDV');

create table if not exists bh_services (
  id bigserial primary key, code text not null unique, created_at timestamptz not null default now(), staff text not null default '',
  supplier_id bigint references bh_suppliers on delete set null, supplier_name text not null default 'Nhà cung cấp lẻ',
  items jsonb not null default '[]', total bigint not null default 0, paid bigint not null default 0, method text not null default 'tien_mat',
  status text not null default 'done' check (status in ('done','cancelled')), note text not null default ''
);
-- Mua dịch vụ: p = {supplier_id?, items:[{name, amount}], paid?, method?, note?}
create or replace function bh_service_buy(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare me bh_staff; sup bh_suppliers; it jsonb; arr jsonb := '[]'; v_tot bigint := 0; v_paid bigint; v_code text;
begin
  me := bh_need('nhap');
  if nullif(p ->> 'supplier_id','') is not null then select * into sup from bh_suppliers where id = (p ->> 'supplier_id')::bigint for update; end if;
  for it in select * from jsonb_array_elements(coalesce(p -> 'items','[]')) loop
    if coalesce(btrim(it ->> 'name'),'') = '' or coalesce((it ->> 'amount')::bigint, 0) <= 0 then continue; end if;
    arr := arr || jsonb_build_object('name', left(btrim(it ->> 'name'), 200), 'amount', (it ->> 'amount')::bigint);
    v_tot := v_tot + (it ->> 'amount')::bigint;
  end loop;
  if v_tot <= 0 then raise exception 'Nhập ít nhất 1 dịch vụ có số tiền'; end if;
  v_paid := least(greatest(coalesce((p ->> 'paid')::bigint, v_tot), 0), v_tot);
  if v_paid < v_tot and sup.id is null then raise exception 'Chọn nhà cung cấp để ghi nợ phần chưa trả'; end if;
  v_code := bh_code('MDV');
  insert into bh_services (code, staff, supplier_id, supplier_name, items, total, paid, method, note)
  values (v_code, me.username, sup.id, coalesce(sup.name, 'Nhà cung cấp lẻ'), arr, v_tot, v_paid, coalesce(nullif(p ->> 'method',''),'tien_mat'), left(coalesce(p ->> 'note',''), 500));
  if sup.id is not null then update bh_suppliers set debt = debt + (v_tot - v_paid), total_bought = total_bought + v_tot where id = sup.id; end if;
  if v_paid > 0 then
    insert into bh_cash (code, staff, kind, method, amount, category, partner_type, partner_id, partner_name, ref, auto, accounting)
    values (bh_code('PC'), me.username, 'chi', coalesce(nullif(p ->> 'method',''),'tien_mat'), v_paid, 'Mua dịch vụ', 'ncc', sup.id, coalesce(sup.name, 'Nhà cung cấp lẻ'), v_code, true, true);
  end if;
  return jsonb_build_object('code', v_code, 'total', v_tot);
end $$;
create or replace function bh_service_cancel(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
declare me bh_staff; r bh_services;
begin
  me := bh_need('nhap');
  select * into r from bh_services where id = p_id for update;
  if not found or r.status <> 'done' then raise exception 'Phiếu không còn hiệu lực'; end if;
  if r.supplier_id is not null then update bh_suppliers set debt = debt - (r.total - r.paid), total_bought = total_bought - r.total where id = r.supplier_id; end if;
  update bh_cash set status = 'cancelled' where ref = r.code and auto;
  update bh_services set status = 'cancelled' where id = p_id;
end $$;

do $$ declare t text; begin
  foreach t in array array['bh_input_invoices','bh_services'] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on %I from anon, authenticated', t);
    execute format('grant all on %I to service_role', t);
    execute format('grant select on %I to authenticated', t);
    execute format('drop policy if exists bh_read on %I', t);
    execute format('drop policy if exists bh_w on %I', t);
    execute format('create policy bh_read on %I for select to authenticated using (bh_staff_ok())', t);
    execute format('drop trigger if exists bh_audit on %I', t);
    execute format('create trigger bh_audit after insert or update or delete on %I for each row execute function bh_audit_trg()', t);
  end loop;
end $$;
grant insert, update, delete on bh_input_invoices to authenticated;
create policy bh_w on bh_input_invoices for all to authenticated using (bh_can('nhap')) with check (bh_can('nhap'));
do $$ declare q text; begin
  for q in select sequence_name from information_schema.sequences where sequence_schema = 'public' and sequence_name like 'bh\_%' loop
    execute format('grant usage, select on sequence %I to authenticated', q);
  end loop;
end $$;
revoke all on function bh_service_buy(jsonb) from public, anon; grant execute on function bh_service_buy(jsonb) to authenticated, service_role;
revoke all on function bh_service_cancel(bigint) from public, anon; grant execute on function bh_service_cancel(bigint) to authenticated, service_role;
