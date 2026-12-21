-- ============================================================
-- Thảo Nguyên Bán Hàng – bổ sung đầy đủ: ảnh hàng, loại hàng (combo/dịch vụ), đơn vị quy đổi,
-- vị trí, nhóm khách, loại khách, lịch làm việc, bảng hoa hồng, thiết lập nhân viên,
-- website bán hàng (đặt hàng online), gộp đơn, chiến dịch chăm sóc khách, thuế
-- ============================================================

alter table bh_products add column if not exists image text not null default '';
alter table bh_products add column if not exists kind text not null default 'hang';   -- hang | dichvu | combo
alter table bh_products add column if not exists location text not null default '';
alter table bh_products add column if not exists sell_direct boolean not null default true;
alter table bh_products add column if not exists online boolean not null default true;
alter table bh_products add column if not exists star boolean not null default false;
alter table bh_products add column if not exists created_by text not null default '';

create table if not exists bh_product_units (
  id bigserial primary key, product_id bigint not null references bh_products on delete cascade,
  unit text not null, rate numeric(14,3) not null check (rate > 0), price bigint not null default 0, barcode text not null default ''
);
create index if not exists bh_product_units_p on bh_product_units (product_id);
create table if not exists bh_combo_items (
  combo_id bigint not null references bh_products on delete cascade,
  product_id bigint not null references bh_products on delete cascade,
  qty numeric(14,3) not null check (qty > 0),
  primary key (combo_id, product_id)
);
alter table bh_invoice_items add column if not exists rate numeric(14,3) not null default 1;
alter table bh_invoice_items add column if not exists unit_id bigint;
alter table bh_order_items add column if not exists rate numeric(14,3) not null default 1;
alter table bh_order_items add column if not exists unit_id bigint;

alter table bh_customers add column if not exists kind text not null default 'canhan';  -- canhan | congty
alter table bh_customers add column if not exists company text not null default '';
alter table bh_customers add column if not exists tax_code text not null default '';
alter table bh_customers add column if not exists created_by text not null default '';
alter table bh_customers add column if not exists last_tx_at timestamptz;
alter table bh_customers add column if not exists total_gross bigint not null default 0;
update bh_customers set total_gross = total_spent where total_gross = 0 and total_spent > 0;
alter table bh_suppliers add column if not exists active boolean not null default true;
alter table bh_suppliers add column if not exists company text not null default '';
alter table bh_suppliers add column if not exists tax_code text not null default '';
alter table bh_suppliers add column if not exists created_by text not null default '';
create table if not exists bh_customer_groups (id bigserial primary key, name text not null unique, note text not null default '', created_at timestamptz not null default now());

alter table bh_cash add column if not exists accounting boolean not null default true;   -- hạch toán vào kết quả kinh doanh
alter table bh_orders add column if not exists source text not null default 'pos';       -- pos | online
alter table bh_orders add column if not exists customer_phone text not null default '';

create table if not exists bh_schedules (
  id bigserial primary key, username text not null references bh_staff on delete cascade, work_date date not null,
  shift_id bigint not null references bh_shifts on delete cascade, unique (username, work_date, shift_id)
);
create table if not exists bh_commission_tables (
  id bigserial primary key, name text not null, active boolean not null default true,
  rules jsonb not null default '[]',          -- [{type:'all'|'cat'|'product', id, pct, fixed}]
  staff text[] not null default '{}', created_at timestamptz not null default now()
);
create table if not exists bh_campaigns (
  id bigserial primary key, name text not null, message text not null default '', filter jsonb not null default '{}',
  sent bigint[] not null default '{}', created_at timestamptz not null default now(), staff text not null default ''
);

-- ghi người tạo
create or replace function bh_set_creator() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(new.created_by, '') = '' then new.created_by := coalesce((select username from bh_staff where user_id = auth.uid()), ''); end if;
  return new;
end $$;
drop trigger if exists bh_products_creator on bh_products;
create trigger bh_products_creator before insert on bh_products for each row execute function bh_set_creator();
drop trigger if exists bh_customers_creator on bh_customers;
create trigger bh_customers_creator before insert on bh_customers for each row execute function bh_set_creator();
drop trigger if exists bh_suppliers_creator on bh_suppliers;
create trigger bh_suppliers_creator before insert on bh_suppliers for each row execute function bh_set_creator();

create or replace function bh_guard_customer() returns trigger language plpgsql as $$
begin
  if (new.debt is distinct from old.debt or new.total_spent is distinct from old.total_spent or new.total_gross is distinct from old.total_gross) and coalesce(current_setting('bh.sys', true), '') <> '1' then
    raise exception 'Công nợ chỉ đổi qua hóa đơn hoặc phiếu thu/chi';
  end if;
  return new;
end $$;

-- Xuất / nhập kho có tính combo (combo trừ kho các thành phần)
create or replace function bh_stock(p_id bigint, p_change numeric, p_kind text, p_ref text, p_staff text) returns void language plpgsql security definer set search_path = public as $$
declare r record; k text;
begin
  select kind into k from bh_products where id = p_id;
  if k = 'combo' then
    for r in select * from bh_combo_items where combo_id = p_id loop perform bh_move(r.product_id, p_change * r.qty, p_kind, p_ref, p_staff); end loop;
  else perform bh_move(p_id, p_change, p_kind, p_ref, p_staff); end if;
end $$;
create or replace function bh_cost_of(p_id bigint) returns bigint language sql stable security definer set search_path = public as $$
  select case when (select kind from bh_products where id = p_id) = 'combo'
    then coalesce((select sum(round(p.cost * c.qty)) from bh_combo_items c join bh_products p on p.id = c.product_id where c.combo_id = p_id), 0)::bigint
    else (select cost from bh_products where id = p_id) end
$$;

-- ============ BÁN HÀNG (thay bản cũ: thêm đơn vị quy đổi, combo, ngày giao dịch cuối) ============
create or replace function bh_checkout(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  me bh_staff; it jsonb; pr bh_products; un bh_product_units; cust bh_customers; inv bh_invoices; ord bh_orders;
  q numeric; v_rate numeric; v_price bigint; v_allowed bigint; v_disc bigint; v_sub bigint := 0; v_cost bigint := 0; v_unitcost bigint; v_d bigint; v_tot bigint; v_paid bigint; v_dep bigint := 0;
  v_ship bigint := 0; v_cod bigint := 0; v_dlv jsonb := p -> 'delivery'; v_pb bigint := nullif(p ->> 'pricebook_id', '')::bigint; v_unit text; v_stock numeric;
  neg boolean := coalesce((select (value ->> 'allowNegative')::boolean from bh_settings where key = 'shop'), true);
  edit boolean := bh_can('sua_gia');
begin
  me := bh_need('ban');
  if jsonb_array_length(coalesce(p -> 'items', '[]')) = 0 then raise exception 'Chưa có hàng trong hóa đơn'; end if;
  if nullif(p ->> 'customer_id', '') is not null then
    select * into cust from bh_customers where id = (p ->> 'customer_id')::bigint for update;
    if not found then raise exception 'Không tìm thấy khách hàng'; end if;
  end if;
  if nullif(p ->> 'order_id', '') is not null then
    select * into ord from bh_orders where id = (p ->> 'order_id')::bigint for update;
    if not found then raise exception 'Không tìm thấy phiếu đặt hàng'; end if;
    if ord.status not in ('tam','xac_nhan') then raise exception 'Phiếu đặt hàng % đã xử lý rồi', ord.code; end if;
    v_dep := ord.deposit;
  end if;
  if v_dlv is not null and jsonb_typeof(v_dlv) = 'object' then v_ship := greatest(coalesce((v_dlv ->> 'ship_fee')::bigint, 0), 0); else v_dlv := null; end if;
  insert into bh_invoices (code, staff, customer_id, customer_name, method, note, order_id, pricebook_id, delivery, delivery_status, shipper_id, ship_fee)
  values (bh_code('HD'), me.username, cust.id, coalesce(cust.name, 'Khách lẻ'), coalesce(nullif(p ->> 'method',''), 'tien_mat'), left(coalesce(p ->> 'note', ''), 500),
          ord.id, v_pb, v_dlv, case when v_dlv is null then '' else 'cho_lay' end, nullif(v_dlv ->> 'shipper_id', '')::bigint, v_ship)
  returning * into inv;
  for it in select * from jsonb_array_elements(p -> 'items') loop
    select * into pr from bh_products where id = (it ->> 'product_id')::bigint for update;
    if not found then raise exception 'Có hàng không còn trong danh sách, hãy tải lại trang'; end if;
    q := (it ->> 'qty')::numeric;
    if q is null or q <= 0 then raise exception 'Số lượng "%" phải lớn hơn 0', pr.name; end if;
    v_rate := 1; v_unit := pr.unit; un := null;
    if nullif(it ->> 'unit_id', '') is not null then
      select * into un from bh_product_units where id = (it ->> 'unit_id')::bigint and product_id = pr.id;
      if not found then raise exception 'Đơn vị tính của "%" không còn, hãy tải lại trang', pr.name; end if;
      v_rate := un.rate; v_unit := un.unit;
    end if;
    v_allowed := case when un.id is not null then un.price else coalesce((select price from bh_pricebook_items where pricebook_id = v_pb and product_id = pr.id), pr.price) end;
    v_price := coalesce((it ->> 'price')::bigint, v_allowed);
    v_disc := greatest(coalesce((it ->> 'discount')::bigint, 0), 0);
    if (v_price <> v_allowed or v_disc > 0) and not edit and ord.id is null then raise exception 'Bạn không có quyền sửa giá / giảm giá'; end if;
    if v_price < 0 then raise exception 'Giá bán không hợp lệ'; end if;
    v_disc := least(v_disc, v_price);
    if pr.kind <> 'combo' and pr.track_stock and not neg and pr.stock < q * v_rate then raise exception 'Không đủ hàng "%": còn %', pr.name, trim(trailing '.' from trim(trailing '0' from pr.stock::text)); end if;
    v_unitcost := bh_cost_of(pr.id);
    insert into bh_invoice_items (invoice_id, product_id, code, name, unit, qty, price, discount, cost, rate, unit_id)
    values (inv.id, pr.id, pr.code, pr.name, v_unit, q, v_price, v_disc, round(v_unitcost * v_rate), v_rate, un.id);
    v_sub := v_sub + round((v_price - v_disc) * q);
    v_cost := v_cost + round(v_unitcost * v_rate * q);
    perform bh_stock(pr.id, -q * v_rate, 'ban', inv.code, me.username);
  end loop;
  v_d := greatest(coalesce((p ->> 'discount')::bigint, 0), 0);
  if v_d > 0 and not edit and ord.id is null then raise exception 'Bạn không có quyền giảm giá'; end if;
  v_d := least(v_d, v_sub);
  v_tot := v_sub - v_d + v_ship;
  v_paid := least(greatest(coalesce((p ->> 'paid')::bigint, v_tot - v_dep), 0), greatest(v_tot - v_dep, 0));
  if v_dlv is not null then v_cod := greatest(v_tot - v_dep - v_paid, 0);
  elsif v_dep + v_paid < v_tot and cust.id is null then raise exception 'Khách lẻ phải trả đủ tiền. Chọn khách hàng để ghi nợ.'; end if;
  update bh_invoices set subtotal = v_sub, discount = v_d, total = v_tot, paid = v_dep + v_paid, cost_total = v_cost, cod = v_cod where id = inv.id;
  if cust.id is not null then
    update bh_customers set debt = debt + (v_tot - v_dep - v_paid - v_cod), total_spent = total_spent + v_tot, total_gross = total_gross + v_tot, last_tx_at = now() where id = cust.id;
  end if;
  if v_paid > 0 then
    insert into bh_cash (code, staff, kind, method, amount, category, partner_type, partner_id, partner_name, ref, auto, accounting)
    values (bh_code('PT'), me.username, 'thu', inv.method, v_paid, 'Thu tiền bán hàng', 'kh', cust.id, inv.customer_name, inv.code, true, false);
  end if;
  if ord.id is not null then
    update bh_orders set status = 'hoan_thanh', invoice_id = inv.id, invoice_code = inv.code where id = ord.id;
    update bh_cash set ref = ref || ' → ' || inv.code where ref = ord.code and auto;
  end if;
  if v_cod > 0 and inv.shipper_id is not null then update bh_shippers set debt = debt + v_cod where id = inv.shipper_id; end if;
  return jsonb_build_object('id', inv.id, 'code', inv.code, 'total', v_tot, 'cod', v_cod);
end $$;

create or replace function bh_cancel_invoice(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
declare me bh_staff; inv bh_invoices; r record;
begin
  me := bh_need(null);
  select * into inv from bh_invoices where id = p_id for update;
  if not found then raise exception 'Không tìm thấy hóa đơn'; end if;
  if not (bh_can('huy') or (inv.delivery is not null and bh_can('ban'))) then raise exception 'Bạn không có quyền hủy hóa đơn'; end if;
  if inv.status <> 'done' then raise exception 'Hóa đơn đã hủy rồi'; end if;
  if inv.returned > 0 then raise exception 'Hóa đơn đã có trả hàng, không hủy được'; end if;
  for r in select * from bh_invoice_items where invoice_id = p_id and product_id is not null loop
    perform bh_stock(r.product_id, r.qty * r.rate, 'huy_ban', inv.code, me.username);
  end loop;
  if inv.customer_id is not null then
    update bh_customers set debt = debt - (inv.total - inv.paid - case when inv.cod_collected then 0 else inv.cod end), total_spent = total_spent - inv.total, total_gross = total_gross - inv.total where id = inv.customer_id;
  end if;
  if inv.cod > 0 and not inv.cod_collected and inv.shipper_id is not null then update bh_shippers set debt = debt - inv.cod where id = inv.shipper_id; end if;
  update bh_cash set status = 'cancelled' where (ref = inv.code or ref like '% → ' || inv.code) and auto;
  update bh_invoices set status = 'cancelled', delivery_status = case when delivery is null then '' when delivery_status = 'chuyen_hoan' then 'chuyen_hoan' else 'da_huy' end where id = p_id;
  if inv.order_id is not null then update bh_orders set status = 'huy' where id = inv.order_id; end if;
end $$;

create or replace function bh_return(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare me bh_staff; inv bh_invoices; it jsonb; li bh_invoice_items; q numeric; val numeric := 0; cst bigint := 0; tot bigint; rf bigint; arr jsonb := '[]'; v_code text;
begin
  me := bh_need('huy');
  select * into inv from bh_invoices where id = (p ->> 'invoice_id')::bigint for update;
  if not found then raise exception 'Không tìm thấy hóa đơn'; end if;
  if inv.status <> 'done' then raise exception 'Hóa đơn đã hủy'; end if;
  v_code := bh_code('TH');
  for it in select * from jsonb_array_elements(coalesce(p -> 'items', '[]')) loop
    select * into li from bh_invoice_items where id = (it ->> 'item_id')::bigint and invoice_id = inv.id for update;
    if not found then continue; end if;
    q := coalesce((it ->> 'qty')::numeric, 0); if q <= 0 then continue; end if;
    if q > li.qty - li.returned_qty then raise exception '"%" chỉ còn trả được %', li.name, trim(trailing '.' from trim(trailing '0' from (li.qty - li.returned_qty)::text)); end if;
    update bh_invoice_items set returned_qty = returned_qty + q where id = li.id;
    val := val + (li.price - li.discount) * q; cst := cst + round(li.cost * q);
    if li.product_id is not null then perform bh_stock(li.product_id, q * li.rate, 'tra', v_code, me.username); end if;
    arr := arr || jsonb_build_object('name', li.name, 'unit', li.unit, 'qty', q, 'price', li.price - li.discount);
  end loop;
  if jsonb_array_length(arr) = 0 then raise exception 'Chưa chọn hàng trả'; end if;
  tot := round(case when inv.subtotal > 0 then val * (inv.total - inv.ship_fee) / inv.subtotal else val end);
  tot := least(tot, inv.total - inv.returned);
  rf := least(greatest(coalesce((p ->> 'refund')::bigint, tot), 0), tot);
  if inv.customer_id is null then rf := tot; end if;
  insert into bh_returns (code, staff, invoice_id, invoice_code, customer_id, customer_name, total, refund, method, cost_total, items, note)
  values (v_code, me.username, inv.id, inv.code, inv.customer_id, inv.customer_name, tot, rf, coalesce(nullif(p ->> 'method',''), 'tien_mat'), cst, arr, left(coalesce(p ->> 'note',''), 500));
  update bh_invoices set returned = returned + tot where id = inv.id;
  if inv.customer_id is not null then update bh_customers set debt = debt - (tot - rf), total_spent = total_spent - tot, last_tx_at = now() where id = inv.customer_id; end if;
  if rf > 0 then
    insert into bh_cash (code, staff, kind, method, amount, category, partner_type, partner_id, partner_name, ref, auto, accounting)
    values (bh_code('PC'), me.username, 'chi', coalesce(nullif(p ->> 'method',''), 'tien_mat'), rf, 'Trả tiền khách trả hàng', 'kh', inv.customer_id, inv.customer_name, v_code, true, false);
  end if;
  return jsonb_build_object('code', v_code, 'total', tot, 'refund', rf);
end $$;

-- Phiếu thu/chi tay: thêm "hạch toán vào kết quả kinh doanh"
create or replace function bh_cash_add(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare me bh_staff; amt bigint := (p ->> 'amount')::bigint; k text := p ->> 'kind'; v_code text;
begin
  me := bh_need('quy');
  if k not in ('thu','chi') then raise exception 'Chọn phiếu thu hoặc phiếu chi'; end if;
  if amt is null or amt <= 0 then raise exception 'Số tiền phải lớn hơn 0'; end if;
  v_code := bh_code(case k when 'thu' then 'PT' else 'PC' end);
  insert into bh_cash (code, staff, kind, method, amount, category, partner_type, partner_name, note, accounting)
  values (v_code, me.username, k, coalesce(nullif(p ->> 'method',''), 'tien_mat'), amt, coalesce(nullif(btrim(p ->> 'category'),''), 'Khác'),
    coalesce(nullif(p ->> 'partner_type',''), 'khac'), left(coalesce(p ->> 'partner_name',''), 200), left(coalesce(p ->> 'note',''), 500), coalesce((p ->> 'accounting')::boolean, true));
  return jsonb_build_object('code', v_code);
end $$;
update bh_cash set accounting = false where auto;

-- ---------- gộp đơn đặt hàng (cùng khách) ----------
create or replace function bh_order_merge(p_ids bigint[]) returns jsonb language plpgsql security definer set search_path = public as $$
declare me bh_staff; o bh_orders; first bh_orders; n int; v_code text; v_id bigint;
begin
  me := bh_need('ban');
  select count(*) into n from bh_orders where id = any(p_ids) and status in ('tam','xac_nhan');
  if n < 2 then raise exception 'Chọn ít nhất 2 phiếu đặt hàng chưa xử lý'; end if;
  if (select count(distinct coalesce(customer_id, 0)) from bh_orders where id = any(p_ids)) > 1 then raise exception 'Chỉ gộp được các phiếu của cùng một khách hàng'; end if;
  select * into first from bh_orders where id = any(p_ids) order by created_at limit 1;
  v_code := bh_code('DH');
  insert into bh_orders (code, staff, customer_id, customer_name, customer_phone, method, note, delivery, pricebook_id, source)
  values (v_code, me.username, first.customer_id, first.customer_name, first.customer_phone, first.method, 'Gộp từ ' || (select string_agg(code, ', ' order by code) from bh_orders where id = any(p_ids)), first.delivery, first.pricebook_id, first.source)
  returning id into v_id;
  insert into bh_order_items (order_id, product_id, code, name, unit, qty, price, discount, rate, unit_id)
  select v_id, product_id, code, name, unit, qty, price, discount, rate, unit_id from bh_order_items where order_id = any(p_ids);
  update bh_orders set subtotal = (select sum(subtotal) from bh_orders where id = any(p_ids)), discount = (select sum(discount) from bh_orders where id = any(p_ids)),
    ship_fee = (select max(ship_fee) from bh_orders where id = any(p_ids)), deposit = (select sum(deposit) from bh_orders where id = any(p_ids)) where id = v_id;
  update bh_orders set total = subtotal - discount + ship_fee where id = v_id;
  update bh_cash set ref = v_code where ref in (select code from bh_orders where id = any(p_ids)) and auto;
  update bh_orders set status = 'huy', note = trim(note || ' (đã gộp vào ' || v_code || ')') where id = any(p_ids);
  return jsonb_build_object('id', v_id, 'code', v_code);
end $$;

-- ---------- thiết lập nhân viên: số phút đi muộn ----------
create or replace function bh_clock(p_kind text, p_shift bigint default null) returns jsonb language plpgsql security definer set search_path = public as $$
declare me bh_staff; tz text := 'Asia/Ho_Chi_Minh'; d date := (now() at time zone tz)::date; ts bh_timesheets; sh bh_shifts; late boolean := false;
  lm int := coalesce((select (value ->> 'lateMinutes')::int from bh_settings where key = 'hr'), 10);
begin
  me := bh_need(null);
  if coalesce((select (value ->> 'selfClock')::boolean from bh_settings where key = 'hr'), true) = false and not bh_is_admin() then raise exception 'Cửa hàng không cho nhân viên tự chấm công'; end if;
  if p_kind = 'in' then
    if p_shift is not null then select * into sh from bh_shifts where id = p_shift; end if;
    select * into ts from bh_timesheets where username = me.username and work_date = d and coalesce(shift_id, 0) = coalesce(p_shift, 0);
    if found and ts.check_in is not null then raise exception 'Bạn đã vào ca lúc %', to_char(ts.check_in at time zone tz, 'HH24:MI'); end if;
    if sh.id is not null and (now() at time zone tz)::time > sh.start_time + make_interval(mins => lm) then late := true; end if;
    insert into bh_timesheets (username, work_date, shift_id, check_in, status) values (me.username, d, p_shift, now(), case when late then 'muon' else 'du' end)
    on conflict (username, work_date, coalesce(shift_id, 0)) do update set check_in = now(), status = excluded.status returning * into ts;
  elsif p_kind = 'out' then
    select * into ts from bh_timesheets where username = me.username and work_date = d and check_in is not null and check_out is null order by check_in desc limit 1 for update;
    if not found then raise exception 'Bạn chưa vào ca hôm nay'; end if;
    update bh_timesheets set check_out = now() where id = ts.id returning * into ts;
  else raise exception 'Sai thao tác'; end if;
  return to_jsonb(ts);
end $$;

-- ---------- bảng hoa hồng ----------
create or replace function bh_commission_report(p_from date, p_to date) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare tz text := 'Asia/Ho_Chi_Minh'; t0 timestamptz := p_from::timestamp at time zone tz; t1 timestamptz := (p_to + 1)::timestamp at time zone tz;
begin
  if not bh_is_admin() then raise exception 'Chỉ chủ / quản lý xem được hoa hồng'; end if;
  return coalesce((select jsonb_agg(x order by x.amount desc) from (
    select s.username, s.name, ct.id table_id, ct.name table_name,
      coalesce(sum(round((ii.price - ii.discount) * (ii.qty - ii.returned_qty))), 0) revenue,
      coalesce(sum(round(
        (select coalesce(
           (select (r ->> 'pct')::numeric * (ii.price - ii.discount) * (ii.qty - ii.returned_qty) / 100 + coalesce((r ->> 'fixed')::numeric, 0) * (ii.qty - ii.returned_qty)
              from jsonb_array_elements(ct.rules) r where r ->> 'type' = 'product' and (r ->> 'id')::bigint = ii.product_id limit 1),
           (select (r ->> 'pct')::numeric * (ii.price - ii.discount) * (ii.qty - ii.returned_qty) / 100 + coalesce((r ->> 'fixed')::numeric, 0) * (ii.qty - ii.returned_qty)
              from jsonb_array_elements(ct.rules) r join bh_products pp on pp.id = ii.product_id where r ->> 'type' = 'cat' and (r ->> 'id')::bigint = pp.category_id limit 1),
           (select (r ->> 'pct')::numeric * (ii.price - ii.discount) * (ii.qty - ii.returned_qty) / 100 + coalesce((r ->> 'fixed')::numeric, 0) * (ii.qty - ii.returned_qty)
              from jsonb_array_elements(ct.rules) r where r ->> 'type' = 'all' limit 1), 0))
      )), 0) amount
    from bh_staff s join bh_commission_tables ct on ct.active and s.username = any(ct.staff)
    left join bh_invoices i on i.staff = s.username and i.status = 'done' and i.created_at >= t0 and i.created_at < t1
    left join bh_invoice_items ii on ii.invoice_id = i.id
    group by s.username, s.name, ct.id, ct.name) x), '[]');
end $$;

create or replace function bh_payroll_calc(p_from date, p_to date) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare tz text := 'Asia/Ho_Chi_Minh'; t0 timestamptz := p_from::timestamp at time zone tz; t1 timestamptz := (p_to + 1)::timestamp at time zone tz; com jsonb;
begin
  if not bh_is_admin() then raise exception 'Chỉ chủ / quản lý xem được bảng lương'; end if;
  com := bh_commission_report(p_from, p_to);
  return coalesce((select jsonb_agg(x order by x.name) from (
    select s.username, s.name, coalesce(sa.type, 'ca') type, coalesce(sa.rate, 0) rate, coalesce(sa.commission, 0) commission, coalesce(sa.allowance, 0) allowance,
      (select count(*) from bh_timesheets t where t.username = s.username and t.work_date between p_from and p_to and t.status in ('du','muon')) shifts,
      (select count(distinct work_date) from bh_timesheets t where t.username = s.username and t.work_date between p_from and p_to and t.status in ('du','muon')) days,
      (select count(*) from bh_timesheets t where t.username = s.username and t.work_date between p_from and p_to and t.status = 'muon') late,
      (select count(*) from bh_timesheets t where t.username = s.username and t.work_date between p_from and p_to and t.status = 'vang') absent,
      round(coalesce((select sum(extract(epoch from (t.check_out - t.check_in)) / 3600) from bh_timesheets t where t.username = s.username and t.work_date between p_from and p_to and t.check_out is not null), 0)::numeric, 2) hours,
      coalesce((select sum(total) from bh_invoices i where i.staff = s.username and i.status = 'done' and i.created_at >= t0 and i.created_at < t1), 0)
        - coalesce((select sum(total) from bh_returns r where r.staff = s.username and r.created_at >= t0 and r.created_at < t1), 0) revenue,
      coalesce((select sum((c ->> 'amount')::bigint) from jsonb_array_elements(com) c where c ->> 'username' = s.username), null) table_commission
    from bh_staff s left join bh_salary sa on sa.username = s.username where s.active) x), '[]');
end $$;

-- ---------- WEBSITE BÁN HÀNG (khách xem hàng và đặt hàng không cần đăng nhập) ----------
create or replace function bh_public_shop() returns jsonb language sql stable security definer set search_path = public as $$
  select case when coalesce((select (value ->> 'enabled')::boolean from bh_settings where key = 'online'), false) then jsonb_build_object(
    'shop', (select jsonb_build_object('name', value ->> 'name', 'address', value ->> 'address', 'phone', value ->> 'phone') from bh_settings where key = 'shop'),
    'online', (select value from bh_settings where key = 'online'),
    'cats', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by c.name) from bh_categories c where exists (select 1 from bh_products p where p.category_id = c.id and p.active and p.online)), '[]'),
    'products', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'price', price, 'unit', unit, 'image', image, 'category_id', category_id, 'note', note,
        'available', (kind <> 'hang' or not track_stock or stock > 0)) order by star desc, name) from bh_products where active and online), '[]'))
  else jsonb_build_object('closed', true) end
$$;
-- p = {name, phone, address, note, items:[{product_id, qty}]}
create or replace function bh_public_order(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare it jsonb; pr bh_products; o bh_orders; cust bh_customers; v_sub bigint := 0; n int := 0; ph text := regexp_replace(coalesce(p ->> 'phone', ''), '[^0-9+]', '', 'g');
begin
  if not coalesce((select (value ->> 'enabled')::boolean from bh_settings where key = 'online'), false) then raise exception 'Cửa hàng chưa mở bán online'; end if;
  if length(ph) < 9 then raise exception 'Vui lòng nhập số điện thoại đúng'; end if;
  if coalesce(btrim(p ->> 'name'), '') = '' then raise exception 'Vui lòng nhập họ tên'; end if;
  if jsonb_array_length(coalesce(p -> 'items', '[]')) = 0 or jsonb_array_length(p -> 'items') > 50 then raise exception 'Giỏ hàng không hợp lệ'; end if;
  if (select count(*) from bh_orders where source = 'online' and customer_phone = ph and created_at > now() - interval '10 minutes') >= 3 then raise exception 'Bạn vừa đặt nhiều đơn, vui lòng chờ ít phút'; end if;
  perform set_config('bh.sys', '1', true);
  select * into cust from bh_customers where regexp_replace(phone, '[^0-9+]', '', 'g') = ph limit 1;
  if not found then
    insert into bh_customers (name, phone, address, note, created_by) values (left(btrim(p ->> 'name'), 100), ph, left(coalesce(p ->> 'address', ''), 300), 'Khách đặt online', 'online') returning * into cust;
  end if;
  insert into bh_orders (code, staff, customer_id, customer_name, customer_phone, note, delivery, source)
  values (bh_code('DH'), 'online', cust.id, cust.name, ph, left(coalesce(p ->> 'note', ''), 500),
    jsonb_build_object('receiver', left(btrim(p ->> 'name'), 100), 'phone', ph, 'address', left(coalesce(p ->> 'address', ''), 300), 'ship_fee', 0), 'online')
  returning * into o;
  for it in select * from jsonb_array_elements(p -> 'items') loop
    select * into pr from bh_products where id = (it ->> 'product_id')::bigint and active and online;
    if not found then continue; end if;
    if coalesce((it ->> 'qty')::numeric, 0) <= 0 or (it ->> 'qty')::numeric > 1000 then continue; end if;
    insert into bh_order_items (order_id, product_id, code, name, unit, qty, price) values (o.id, pr.id, pr.code, pr.name, pr.unit, (it ->> 'qty')::numeric, pr.price);
    v_sub := v_sub + round(pr.price * (it ->> 'qty')::numeric); n := n + 1;
  end loop;
  if n = 0 then raise exception 'Các món đã chọn không còn bán'; end if;
  update bh_orders set subtotal = v_sub, total = v_sub where id = o.id;
  return jsonb_build_object('code', o.code, 'total', v_sub);
end $$;

-- ---------- báo cáo: giao dịch trong kỳ (cho báo cáo cuối ngày) ----------
create or replace function bh_report_tx(p_from date, p_to date) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare tz text := 'Asia/Ho_Chi_Minh'; t0 timestamptz := p_from::timestamp at time zone tz; t1 timestamptz := (p_to + 1)::timestamp at time zone tz;
begin
  if not bh_can('baocao') then raise exception 'Bạn không có quyền xem báo cáo'; end if;
  return coalesce((select jsonb_agg(x order by x.t) from (
    select 'ban' k, i.code, i.created_at t, i.staff, i.customer_name who, i.method,
      (select sum(qty) from bh_invoice_items where invoice_id = i.id) qty, i.subtotal - i.discount rev, i.ship_fee other, i.total, i.paid
    from bh_invoices i where i.status = 'done' and i.created_at >= t0 and i.created_at < t1
    union all
    select 'tra', r.code, r.created_at, r.staff, r.customer_name, r.method, (select sum((e ->> 'qty')::numeric) from jsonb_array_elements(r.items) e), -r.total, 0, -r.total, -r.refund
    from bh_returns r where r.created_at >= t0 and r.created_at < t1) x), '[]');
end $$;

-- ---------- quyền ----------
do $$ declare t text; begin
  foreach t in array array['bh_product_units','bh_combo_items','bh_customer_groups','bh_schedules','bh_commission_tables','bh_campaigns'] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on %I from anon, authenticated', t);
    execute format('grant all on %I to service_role', t);
    execute format('grant select, insert, update, delete on %I to authenticated', t);
    execute format('drop policy if exists bh_read on %I', t);
    execute format('drop policy if exists bh_w on %I', t);
    execute format('create policy bh_read on %I for select to authenticated using (bh_staff_ok())', t);
  end loop;
end $$;
do $$ declare q text; begin
  for q in select sequence_name from information_schema.sequences where sequence_schema = 'public' and sequence_name like 'bh\_%' loop
    execute format('grant usage, select on sequence %I to authenticated', q);
  end loop;
end $$;
create policy bh_w on bh_product_units for all to authenticated using (bh_can('hang')) with check (bh_can('hang'));
create policy bh_w on bh_combo_items for all to authenticated using (bh_can('hang')) with check (bh_can('hang'));
create policy bh_w on bh_customer_groups for all to authenticated using (bh_can('khach')) with check (bh_can('khach'));
create policy bh_w on bh_schedules for all to authenticated using (bh_is_admin()) with check (bh_is_admin());
create policy bh_w on bh_commission_tables for all to authenticated using (bh_is_admin()) with check (bh_is_admin());
create policy bh_w on bh_campaigns for all to authenticated using (bh_can('khach')) with check (bh_can('khach'));

do $$ declare f text; begin
  foreach f in array array['bh_stock(bigint,numeric,text,text,text)','bh_cost_of(bigint)','bh_set_creator()'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['bh_checkout(jsonb)','bh_cancel_invoice(bigint)','bh_return(jsonb)','bh_cash_add(jsonb)','bh_order_merge(bigint[])','bh_clock(text,bigint)',
    'bh_commission_report(date,date)','bh_payroll_calc(date,date)','bh_report_tx(date,date)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;
revoke all on function bh_public_shop() from public;
revoke all on function bh_public_order(jsonb) from public;
grant execute on function bh_public_shop() to anon, authenticated, service_role;
grant execute on function bh_public_order(jsonb) to anon, authenticated, service_role;

-- ---------- kho ảnh hàng hóa ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('bh-images', 'bh-images', true, 2097152, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
drop policy if exists bh_img_read on storage.objects;
create policy bh_img_read on storage.objects for select to public using (bucket_id = 'bh-images');
drop policy if exists bh_img_write on storage.objects;
create policy bh_img_write on storage.objects for insert to authenticated with check (bucket_id = 'bh-images' and bh_can('hang'));
drop policy if exists bh_img_del on storage.objects;
create policy bh_img_del on storage.objects for delete to authenticated using (bucket_id = 'bh-images' and bh_can('hang'));

-- Số lượng bán mỗi hàng trong N ngày (để tính "Dự kiến hết hàng")
create or replace function bh_sales_qty(p_days int default 30) returns jsonb language sql stable security definer set search_path = public as $$
  select case when bh_staff_ok() then coalesce((select jsonb_object_agg(product_id, q) from (
    select ii.product_id, sum((ii.qty - ii.returned_qty) * ii.rate) q from bh_invoice_items ii join bh_invoices i on i.id = ii.invoice_id
    where i.status = 'done' and i.created_at > now() - make_interval(days => p_days) and ii.product_id is not null group by ii.product_id) x), '{}') end
$$;
revoke all on function bh_sales_qty(int) from public, anon;
grant execute on function bh_sales_qty(int) to authenticated, service_role;
-- Nhà cung cấp của từng hàng (theo các lần nhập)
create or replace function bh_product_suppliers() returns jsonb language sql stable security definer set search_path = public as $$
  select case when bh_staff_ok() then coalesce((select jsonb_object_agg(product_id, sups) from (
    select pi.product_id, jsonb_agg(distinct p.supplier_id) sups from bh_purchase_items pi join bh_purchases p on p.id = pi.purchase_id
    where p.status = 'done' and p.supplier_id is not null and pi.product_id is not null group by pi.product_id) x), '{}') end
$$;
revoke all on function bh_product_suppliers() from public, anon;
grant execute on function bh_product_suppliers() to authenticated, service_role;

-- Đặt hàng theo đơn vị quy đổi
create or replace function bh_order_save(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare me bh_staff; it jsonb; pr bh_products; un bh_product_units; v_rate numeric; v_unit text; cust bh_customers; o bh_orders; q numeric; v_price bigint; v_disc bigint; v_sub bigint := 0; v_d bigint; v_ship bigint := 0; v_dep bigint;
  edit boolean := bh_can('sua_gia'); v_pb bigint := nullif(p ->> 'pricebook_id', '')::bigint; v_allowed bigint;
begin
  me := bh_need('ban');
  if jsonb_array_length(coalesce(p -> 'items', '[]')) = 0 then raise exception 'Chưa có hàng trong phiếu đặt'; end if;
  if nullif(p ->> 'customer_id', '') is not null then select * into cust from bh_customers where id = (p ->> 'customer_id')::bigint; end if;
  if jsonb_typeof(p -> 'delivery') = 'object' then v_ship := greatest(coalesce((p -> 'delivery' ->> 'ship_fee')::bigint, 0), 0); end if;
  if nullif(p ->> 'id', '') is not null then
    select * into o from bh_orders where id = (p ->> 'id')::bigint for update;
    if not found then raise exception 'Không tìm thấy phiếu đặt hàng'; end if;
    if o.status not in ('tam','xac_nhan') then raise exception 'Phiếu đã xử lý, không sửa được'; end if;
    delete from bh_order_items where order_id = o.id;
    update bh_orders set customer_id = cust.id, customer_name = coalesce(cust.name, 'Khách lẻ'), note = left(coalesce(p ->> 'note',''), 500),
      delivery = case when jsonb_typeof(p -> 'delivery') = 'object' then p -> 'delivery' end, pricebook_id = v_pb where id = o.id returning * into o;
  else
    insert into bh_orders (code, staff, customer_id, customer_name, method, note, delivery, pricebook_id)
    values (bh_code('DH'), me.username, cust.id, coalesce(cust.name, 'Khách lẻ'), coalesce(nullif(p ->> 'method',''), 'tien_mat'), left(coalesce(p ->> 'note',''), 500),
            case when jsonb_typeof(p -> 'delivery') = 'object' then p -> 'delivery' end, v_pb)
    returning * into o;
  end if;
  for it in select * from jsonb_array_elements(p -> 'items') loop
    select * into pr from bh_products where id = (it ->> 'product_id')::bigint;
    if not found then raise exception 'Có hàng không còn trong danh sách, hãy tải lại trang'; end if;
    q := (it ->> 'qty')::numeric; if q is null or q <= 0 then raise exception 'Số lượng "%" phải lớn hơn 0', pr.name; end if;
    un := null; v_rate := 1; v_unit := pr.unit;
    if nullif(it ->> 'unit_id', '') is not null then select * into un from bh_product_units where id = (it ->> 'unit_id')::bigint and product_id = pr.id; if found then v_rate := un.rate; v_unit := un.unit; end if; end if;
    v_allowed := case when un.id is not null then un.price else coalesce((select price from bh_pricebook_items where pricebook_id = v_pb and product_id = pr.id), pr.price) end;
    v_price := coalesce((it ->> 'price')::bigint, v_allowed);
    v_disc := least(greatest(coalesce((it ->> 'discount')::bigint, 0), 0), v_price);
    if (v_price <> v_allowed or v_disc > 0) and not edit then raise exception 'Bạn không có quyền sửa giá / giảm giá'; end if;
    insert into bh_order_items (order_id, product_id, code, name, unit, qty, price, discount, rate, unit_id) values (o.id, pr.id, pr.code, pr.name, v_unit, q, v_price, v_disc, v_rate, un.id);
    v_sub := v_sub + round((v_price - v_disc) * q);
  end loop;
  v_d := least(greatest(coalesce((p ->> 'discount')::bigint, 0), 0), v_sub);
  if v_d > 0 and not edit then raise exception 'Bạn không có quyền giảm giá'; end if;
  update bh_orders set subtotal = v_sub, discount = v_d, ship_fee = v_ship, total = v_sub - v_d + v_ship where id = o.id;
  -- tiền cọc (chỉ thêm, không bớt)
  v_dep := greatest(coalesce((p ->> 'deposit')::bigint, 0), 0);
  if v_dep > 0 then
    update bh_orders set deposit = deposit + v_dep where id = o.id;
    insert into bh_cash (code, staff, kind, method, amount, category, partner_type, partner_id, partner_name, ref, auto)
    values (bh_code('PT'), me.username, 'thu', coalesce(nullif(p ->> 'method',''), 'tien_mat'), v_dep, 'Thu tiền cọc đặt hàng', 'kh', cust.id, coalesce(cust.name, 'Khách lẻ'), o.code, true);
  end if;
  return jsonb_build_object('id', o.id, 'code', o.code);
end $$;
