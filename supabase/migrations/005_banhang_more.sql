-- ============================================================
-- Thảo Nguyên Bán Hàng – bổ sung: đặt hàng, giao hàng, bảng giá, trả hàng nhập,
-- xuất hủy, ca làm việc, chấm công, bảng lương
-- ============================================================

alter table bh_customers add column if not exists grp text not null default '';
alter table bh_customers add column if not exists email text not null default '';
alter table bh_customers add column if not exists birthday date;
alter table bh_customers add column if not exists gender text not null default '';
alter table bh_suppliers add column if not exists grp text not null default '';
alter table bh_suppliers add column if not exists email text not null default '';

-- ---------- bảng giá ----------
create table if not exists bh_pricebooks (id bigserial primary key, name text not null unique, active boolean not null default true, created_at timestamptz not null default now());
create table if not exists bh_pricebook_items (
  pricebook_id bigint not null references bh_pricebooks on delete cascade,
  product_id bigint not null references bh_products on delete cascade,
  price bigint not null check (price >= 0),
  primary key (pricebook_id, product_id)
);
alter table bh_customers add column if not exists pricebook_id bigint references bh_pricebooks on delete set null;

-- ---------- đối tác giao hàng ----------
create table if not exists bh_shippers (
  id bigserial primary key, code text not null unique, name text not null,
  phone text not null default '', address text not null default '', note text not null default '',
  debt bigint not null default 0,      -- tiền thu hộ (COD) đối tác còn giữ của cửa hàng
  created_at timestamptz not null default now()
);
drop trigger if exists bh_shippers_code on bh_shippers;
create trigger bh_shippers_code before insert on bh_shippers for each row execute function bh_autocode('DTGH');

alter table bh_invoices add column if not exists order_id bigint;
alter table bh_invoices add column if not exists pricebook_id bigint;
alter table bh_invoices add column if not exists ship_fee bigint not null default 0;
alter table bh_invoices add column if not exists cod bigint not null default 0;
alter table bh_invoices add column if not exists delivery jsonb;
alter table bh_invoices add column if not exists delivery_status text not null default '';
alter table bh_invoices add column if not exists shipper_id bigint references bh_shippers on delete set null;
alter table bh_invoices add column if not exists cod_collected boolean not null default false;
alter table bh_invoices add column if not exists delivery_at timestamptz;

-- ---------- đặt hàng ----------
create table if not exists bh_orders (
  id bigserial primary key, code text not null unique, created_at timestamptz not null default now(), staff text not null,
  customer_id bigint references bh_customers on delete set null, customer_name text not null default 'Khách lẻ',
  subtotal bigint not null default 0, discount bigint not null default 0, ship_fee bigint not null default 0, total bigint not null default 0,
  deposit bigint not null default 0, method text not null default 'tien_mat',
  status text not null default 'tam' check (status in ('tam','xac_nhan','hoan_thanh','huy')),
  invoice_id bigint, invoice_code text not null default '', delivery jsonb, pricebook_id bigint, note text not null default ''
);
create table if not exists bh_order_items (
  id bigserial primary key, order_id bigint not null references bh_orders on delete cascade,
  product_id bigint references bh_products on delete set null, code text, name text not null, unit text not null default '',
  qty numeric(14,3) not null, price bigint not null, discount bigint not null default 0
);
create index if not exists bh_order_items_o on bh_order_items (order_id);

-- ---------- trả hàng nhập, xuất hủy ----------
create table if not exists bh_purchase_returns (
  id bigserial primary key, code text not null unique, created_at timestamptz not null default now(), staff text not null,
  supplier_id bigint references bh_suppliers on delete set null, supplier_name text not null default 'Nhà cung cấp lẻ',
  total bigint not null default 0, received bigint not null default 0, method text not null default 'tien_mat',
  items jsonb not null default '[]', note text not null default '',
  status text not null default 'done' check (status in ('done','cancelled'))
);
create table if not exists bh_writeoffs (
  id bigserial primary key, code text not null unique, created_at timestamptz not null default now(), staff text not null,
  items jsonb not null default '[]', total_cost bigint not null default 0, reason text not null default '', note text not null default '',
  status text not null default 'done' check (status in ('done','cancelled'))
);

-- ---------- nhân sự ----------
create table if not exists bh_shifts (id bigserial primary key, name text not null, start_time time not null, end_time time not null, active boolean not null default true);
create table if not exists bh_salary (
  username text primary key references bh_staff on delete cascade,
  type text not null default 'ca' check (type in ('ca','ngay','gio','thang')),
  rate bigint not null default 0, commission numeric(5,2) not null default 0, allowance bigint not null default 0
);
create table if not exists bh_timesheets (
  id bigserial primary key, username text not null references bh_staff on delete cascade, work_date date not null,
  shift_id bigint references bh_shifts on delete set null, check_in timestamptz, check_out timestamptz,
  status text not null default 'du' check (status in ('du','muon','vang','phep')), note text not null default '',
  created_at timestamptz not null default now()
);
create unique index if not exists bh_timesheets_u on bh_timesheets (username, work_date, coalesce(shift_id, 0));
create table if not exists bh_payrolls (
  id bigserial primary key, code text not null unique, created_at timestamptz not null default now(), staff text not null,
  name text not null default '', period_from date not null, period_to date not null,
  rows jsonb not null default '[]', total bigint not null default 0, paid bigint not null default 0,
  status text not null default 'tam' check (status in ('tam','chot','huy')), note text not null default ''
);

-- ============ BÁN HÀNG (thay bản cũ) ============
-- p = {items:[{product_id, qty, price?, discount?}], customer_id?, discount?, paid?, method?, note?,
--      order_id?, pricebook_id?, delivery?:{receiver, phone, address, shipper_id, ship_fee, note}}
create or replace function bh_checkout(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  me bh_staff; it jsonb; pr bh_products; cust bh_customers; inv bh_invoices; ord bh_orders;
  q numeric; v_price bigint; v_allowed bigint; v_disc bigint; v_sub bigint := 0; v_cost bigint := 0; v_d bigint; v_tot bigint; v_paid bigint; v_dep bigint := 0;
  v_ship bigint := 0; v_cod bigint := 0; v_dlv jsonb := p -> 'delivery'; v_pb bigint := nullif(p ->> 'pricebook_id', '')::bigint;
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
  if v_dlv is not null and jsonb_typeof(v_dlv) = 'object' then
    v_ship := greatest(coalesce((v_dlv ->> 'ship_fee')::bigint, 0), 0);
  else v_dlv := null; end if;
  insert into bh_invoices (code, staff, customer_id, customer_name, method, note, order_id, pricebook_id, delivery, delivery_status, shipper_id, ship_fee)
  values (bh_code('HD'), me.username, cust.id, coalesce(cust.name, 'Khách lẻ'), coalesce(nullif(p ->> 'method',''), 'tien_mat'), left(coalesce(p ->> 'note', ''), 500),
          ord.id, v_pb, v_dlv, case when v_dlv is null then '' else 'cho_lay' end, nullif(v_dlv ->> 'shipper_id', '')::bigint, v_ship)
  returning * into inv;
  for it in select * from jsonb_array_elements(p -> 'items') loop
    select * into pr from bh_products where id = (it ->> 'product_id')::bigint for update;
    if not found then raise exception 'Có hàng không còn trong danh sách, hãy tải lại trang'; end if;
    q := (it ->> 'qty')::numeric;
    if q is null or q <= 0 then raise exception 'Số lượng "%" phải lớn hơn 0', pr.name; end if;
    v_allowed := coalesce((select price from bh_pricebook_items where pricebook_id = v_pb and product_id = pr.id), pr.price);
    v_price := coalesce((it ->> 'price')::bigint, v_allowed);
    v_disc := greatest(coalesce((it ->> 'discount')::bigint, 0), 0);
    if (v_price <> v_allowed or v_disc > 0) and not edit and ord.id is null then raise exception 'Bạn không có quyền sửa giá / giảm giá'; end if;
    if v_price < 0 then raise exception 'Giá bán không hợp lệ'; end if;
    v_disc := least(v_disc, v_price);
    if pr.track_stock and not neg and pr.stock < q then raise exception 'Không đủ hàng "%": còn %', pr.name, trim(trailing '.' from trim(trailing '0' from pr.stock::text)); end if;
    insert into bh_invoice_items (invoice_id, product_id, code, name, unit, qty, price, discount, cost)
    values (inv.id, pr.id, pr.code, pr.name, pr.unit, q, v_price, v_disc, pr.cost);
    v_sub := v_sub + round((v_price - v_disc) * q);
    v_cost := v_cost + round(pr.cost * q);
    perform bh_move(pr.id, -q, 'ban', inv.code, me.username);
  end loop;
  v_d := greatest(coalesce((p ->> 'discount')::bigint, 0), 0);
  if v_d > 0 and not edit and ord.id is null then raise exception 'Bạn không có quyền giảm giá'; end if;
  v_d := least(v_d, v_sub);
  v_tot := v_sub - v_d + v_ship;
  v_paid := least(greatest(coalesce((p ->> 'paid')::bigint, v_tot - v_dep), 0), greatest(v_tot - v_dep, 0));
  if v_dlv is not null then
    v_cod := greatest(v_tot - v_dep - v_paid, 0);      -- phần còn lại đối tác giao hàng thu hộ
  elsif v_dep + v_paid < v_tot and cust.id is null then
    raise exception 'Khách lẻ phải trả đủ tiền. Chọn khách hàng để ghi nợ.';
  end if;
  update bh_invoices set subtotal = v_sub, discount = v_d, total = v_tot, paid = v_dep + v_paid, cost_total = v_cost, cod = v_cod where id = inv.id;
  if cust.id is not null then
    update bh_customers set debt = debt + (v_tot - v_dep - v_paid - v_cod), total_spent = total_spent + v_tot where id = cust.id;
  end if;
  if v_paid > 0 then
    insert into bh_cash (code, staff, kind, method, amount, category, partner_type, partner_id, partner_name, ref, auto)
    values (bh_code('PT'), me.username, 'thu', inv.method, v_paid, 'Thu tiền bán hàng', 'kh', cust.id, inv.customer_name, inv.code, true);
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
    perform bh_move(r.product_id, r.qty, 'huy_ban', inv.code, me.username);
  end loop;
  if inv.customer_id is not null then
    update bh_customers set debt = debt - (inv.total - inv.paid - case when inv.cod_collected then 0 else inv.cod end), total_spent = total_spent - inv.total where id = inv.customer_id;
  end if;
  if inv.cod > 0 and not inv.cod_collected and inv.shipper_id is not null then update bh_shippers set debt = debt - inv.cod where id = inv.shipper_id; end if;
  update bh_cash set status = 'cancelled' where (ref = inv.code or ref like '% → ' || inv.code) and auto;
  update bh_invoices set status = 'cancelled', delivery_status = case when delivery is null then '' when delivery_status = 'chuyen_hoan' then 'chuyen_hoan' else 'da_huy' end where id = p_id;
  if inv.order_id is not null then update bh_orders set status = 'huy' where id = inv.order_id; end if;
end $$;

-- ---------- giao hàng ----------
-- Đổi trạng thái giao: dang_giao | thanh_cong | chuyen_hoan (hủy hóa đơn, cộng lại kho)
create or replace function bh_delivery_status(p_id bigint, p_status text) returns void language plpgsql security definer set search_path = public as $$
declare me bh_staff; inv bh_invoices;
begin
  me := bh_need('ban');
  select * into inv from bh_invoices where id = p_id for update;
  if not found or inv.delivery is null then raise exception 'Không tìm thấy vận đơn'; end if;
  if inv.status <> 'done' then raise exception 'Hóa đơn đã hủy'; end if;
  if p_status not in ('cho_lay','dang_giao','thanh_cong','chuyen_hoan') then raise exception 'Trạng thái không hợp lệ'; end if;
  if p_status = 'chuyen_hoan' then
    update bh_invoices set delivery_status = 'chuyen_hoan', delivery_at = now() where id = p_id;
    perform bh_cancel_invoice(p_id);
  else
    update bh_invoices set delivery_status = p_status, delivery_at = case when p_status = 'thanh_cong' then now() else delivery_at end where id = p_id;
  end if;
end $$;

-- Nhận tiền thu hộ từ đối tác giao hàng
create or replace function bh_cod_collect(p_id bigint, p_method text default 'tien_mat') returns jsonb language plpgsql security definer set search_path = public as $$
declare me bh_staff; inv bh_invoices; v_code text; nm text;
begin
  me := bh_need('quy');
  select * into inv from bh_invoices where id = p_id for update;
  if not found or inv.delivery is null then raise exception 'Không tìm thấy vận đơn'; end if;
  if inv.status <> 'done' then raise exception 'Hóa đơn đã hủy'; end if;
  if inv.cod <= 0 or inv.cod_collected then raise exception 'Vận đơn không còn tiền thu hộ'; end if;
  select name into nm from bh_shippers where id = inv.shipper_id;
  v_code := bh_code('PT');
  insert into bh_cash (code, staff, kind, method, amount, category, partner_type, partner_id, partner_name, ref, auto)
  values (v_code, me.username, 'thu', coalesce(nullif(p_method,''), 'tien_mat'), inv.cod, 'Thu tiền thu hộ (COD)', 'dtgh', inv.shipper_id, coalesce(nm, inv.customer_name), inv.code, true);
  update bh_invoices set paid = paid + cod, cod_collected = true, delivery_status = case when delivery_status in ('cho_lay','dang_giao') then 'thanh_cong' else delivery_status end where id = p_id;
  if inv.shipper_id is not null then update bh_shippers set debt = debt - inv.cod where id = inv.shipper_id; end if;
  return jsonb_build_object('code', v_code);
end $$;

-- ---------- đặt hàng ----------
-- p = {id?, items, customer_id?, discount?, deposit?, method?, note?, delivery?, pricebook_id?}
create or replace function bh_order_save(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare me bh_staff; it jsonb; pr bh_products; cust bh_customers; o bh_orders; q numeric; v_price bigint; v_disc bigint; v_sub bigint := 0; v_d bigint; v_ship bigint := 0; v_dep bigint;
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
    v_allowed := coalesce((select price from bh_pricebook_items where pricebook_id = v_pb and product_id = pr.id), pr.price);
    v_price := coalesce((it ->> 'price')::bigint, v_allowed);
    v_disc := least(greatest(coalesce((it ->> 'discount')::bigint, 0), 0), v_price);
    if (v_price <> v_allowed or v_disc > 0) and not edit then raise exception 'Bạn không có quyền sửa giá / giảm giá'; end if;
    insert into bh_order_items (order_id, product_id, code, name, unit, qty, price, discount) values (o.id, pr.id, pr.code, pr.name, pr.unit, q, v_price, v_disc);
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

create or replace function bh_order_status(p_id bigint, p_status text) returns void language plpgsql security definer set search_path = public as $$
declare me bh_staff; o bh_orders;
begin
  me := bh_need('ban');
  select * into o from bh_orders where id = p_id for update;
  if not found then raise exception 'Không tìm thấy phiếu đặt hàng'; end if;
  if o.status not in ('tam','xac_nhan') then raise exception 'Phiếu đã xử lý rồi'; end if;
  if p_status = 'xac_nhan' then update bh_orders set status = 'xac_nhan' where id = p_id;
  elsif p_status = 'huy' then
    update bh_orders set status = 'huy' where id = p_id;
    if o.deposit > 0 then
      insert into bh_cash (code, staff, kind, method, amount, category, partner_type, partner_id, partner_name, ref, auto)
      values (bh_code('PC'), me.username, 'chi', o.method, o.deposit, 'Trả lại tiền cọc', 'kh', o.customer_id, o.customer_name, o.code, true);
    end if;
  else raise exception 'Trạng thái không hợp lệ'; end if;
end $$;

-- ---------- trả hàng nhập ----------
-- p = {supplier_id?, items:[{product_id, qty, price}], received?, method?, note?}
create or replace function bh_purchase_return(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare me bh_staff; it jsonb; pr bh_products; sup bh_suppliers; q numeric; c bigint; v_tot bigint := 0; v_rec bigint; arr jsonb := '[]'; v_code text;
begin
  me := bh_need('nhap');
  if nullif(p ->> 'supplier_id','') is not null then select * into sup from bh_suppliers where id = (p ->> 'supplier_id')::bigint for update; end if;
  v_code := bh_code('THN');
  for it in select * from jsonb_array_elements(coalesce(p -> 'items','[]')) loop
    select * into pr from bh_products where id = (it ->> 'product_id')::bigint for update;
    if not found then continue; end if;
    q := (it ->> 'qty')::numeric; if q is null or q <= 0 then continue; end if;
    c := greatest(coalesce((it ->> 'price')::bigint, pr.cost), 0);
    perform bh_move(pr.id, -q, 'tra_ncc', v_code, me.username);
    arr := arr || jsonb_build_object('product_id', pr.id, 'code', pr.code, 'name', pr.name, 'unit', pr.unit, 'qty', q, 'price', c);
    v_tot := v_tot + round(c * q);
  end loop;
  if jsonb_array_length(arr) = 0 then raise exception 'Chưa có hàng trả'; end if;
  v_rec := least(greatest(coalesce((p ->> 'received')::bigint, v_tot), 0), v_tot);
  if sup.id is null then v_rec := v_tot; end if;
  insert into bh_purchase_returns (code, staff, supplier_id, supplier_name, total, received, method, items, note)
  values (v_code, me.username, sup.id, coalesce(sup.name, 'Nhà cung cấp lẻ'), v_tot, v_rec, coalesce(nullif(p ->> 'method',''),'tien_mat'), arr, left(coalesce(p ->> 'note',''), 500));
  if sup.id is not null then update bh_suppliers set debt = debt - (v_tot - v_rec), total_bought = total_bought - v_tot where id = sup.id; end if;
  if v_rec > 0 then
    insert into bh_cash (code, staff, kind, method, amount, category, partner_type, partner_id, partner_name, ref, auto)
    values (bh_code('PT'), me.username, 'thu', coalesce(nullif(p ->> 'method',''),'tien_mat'), v_rec, 'NCC hoàn tiền trả hàng', 'ncc', sup.id, coalesce(sup.name, 'Nhà cung cấp lẻ'), v_code, true);
  end if;
  return jsonb_build_object('code', v_code, 'total', v_tot);
end $$;

create or replace function bh_cancel_purchase_return(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
declare me bh_staff; r bh_purchase_returns; it jsonb;
begin
  me := bh_need('nhap');
  select * into r from bh_purchase_returns where id = p_id for update;
  if not found or r.status <> 'done' then raise exception 'Phiếu không còn hiệu lực'; end if;
  for it in select * from jsonb_array_elements(r.items) loop perform bh_move((it ->> 'product_id')::bigint, (it ->> 'qty')::numeric, 'huy_tra_ncc', r.code, me.username); end loop;
  if r.supplier_id is not null then update bh_suppliers set debt = debt + (r.total - r.received), total_bought = total_bought + r.total where id = r.supplier_id; end if;
  update bh_cash set status = 'cancelled' where ref = r.code and auto;
  update bh_purchase_returns set status = 'cancelled' where id = p_id;
end $$;

-- ---------- xuất hủy ----------
-- p = {items:[{product_id, qty}], reason?, note?}
create or replace function bh_writeoff(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare me bh_staff; it jsonb; pr bh_products; q numeric; v_tot bigint := 0; arr jsonb := '[]'; v_code text;
begin
  me := bh_need('hang');
  v_code := bh_code('XH');
  for it in select * from jsonb_array_elements(coalesce(p -> 'items','[]')) loop
    select * into pr from bh_products where id = (it ->> 'product_id')::bigint for update;
    if not found then continue; end if;
    q := (it ->> 'qty')::numeric; if q is null or q <= 0 then continue; end if;
    perform bh_move(pr.id, -q, 'xuat_huy', v_code, me.username, coalesce(p ->> 'reason',''));
    arr := arr || jsonb_build_object('product_id', pr.id, 'code', pr.code, 'name', pr.name, 'unit', pr.unit, 'qty', q, 'cost', pr.cost);
    v_tot := v_tot + round(pr.cost * q);
  end loop;
  if jsonb_array_length(arr) = 0 then raise exception 'Chưa có hàng xuất hủy'; end if;
  insert into bh_writeoffs (code, staff, items, total_cost, reason, note) values (v_code, me.username, arr, v_tot, left(coalesce(p ->> 'reason',''), 200), left(coalesce(p ->> 'note',''), 500));
  return jsonb_build_object('code', v_code, 'total', v_tot);
end $$;

create or replace function bh_cancel_writeoff(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
declare me bh_staff; r bh_writeoffs; it jsonb;
begin
  me := bh_need('hang');
  select * into r from bh_writeoffs where id = p_id for update;
  if not found or r.status <> 'done' then raise exception 'Phiếu không còn hiệu lực'; end if;
  for it in select * from jsonb_array_elements(r.items) loop perform bh_move((it ->> 'product_id')::bigint, (it ->> 'qty')::numeric, 'huy_xuat_huy', r.code, me.username); end loop;
  update bh_writeoffs set status = 'cancelled' where id = p_id;
end $$;

-- ---------- chấm công ----------
-- Nhân viên tự vào ca / ra ca
create or replace function bh_clock(p_kind text, p_shift bigint default null) returns jsonb language plpgsql security definer set search_path = public as $$
declare me bh_staff; tz text := 'Asia/Ho_Chi_Minh'; d date := (now() at time zone tz)::date; ts bh_timesheets; sh bh_shifts; late boolean := false;
begin
  me := bh_need(null);
  if p_kind = 'in' then
    if p_shift is not null then select * into sh from bh_shifts where id = p_shift; end if;
    select * into ts from bh_timesheets where username = me.username and work_date = d and coalesce(shift_id, 0) = coalesce(p_shift, 0);
    if found and ts.check_in is not null then raise exception 'Bạn đã vào ca lúc %', to_char(ts.check_in at time zone tz, 'HH24:MI'); end if;
    if sh.id is not null and (now() at time zone tz)::time > sh.start_time + interval '10 minutes' then late := true; end if;
    insert into bh_timesheets (username, work_date, shift_id, check_in, status) values (me.username, d, p_shift, now(), case when late then 'muon' else 'du' end)
    on conflict (username, work_date, coalesce(shift_id, 0)) do update set check_in = now(), status = excluded.status
    returning * into ts;
  elsif p_kind = 'out' then
    select * into ts from bh_timesheets where username = me.username and work_date = d and check_in is not null and check_out is null order by check_in desc limit 1 for update;
    if not found then raise exception 'Bạn chưa vào ca hôm nay'; end if;
    update bh_timesheets set check_out = now() where id = ts.id returning * into ts;
  else raise exception 'Sai thao tác'; end if;
  return to_jsonb(ts);
end $$;

-- ---------- bảng lương ----------
create or replace function bh_payroll_calc(p_from date, p_to date) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare tz text := 'Asia/Ho_Chi_Minh'; t0 timestamptz := p_from::timestamp at time zone tz; t1 timestamptz := (p_to + 1)::timestamp at time zone tz;
begin
  if not bh_is_admin() then raise exception 'Chỉ chủ / quản lý xem được bảng lương'; end if;
  return coalesce((select jsonb_agg(x order by x.name) from (
    select s.username, s.name, coalesce(sa.type, 'ca') type, coalesce(sa.rate, 0) rate, coalesce(sa.commission, 0) commission, coalesce(sa.allowance, 0) allowance,
      (select count(*) from bh_timesheets t where t.username = s.username and t.work_date between p_from and p_to and t.status in ('du','muon')) shifts,
      (select count(distinct work_date) from bh_timesheets t where t.username = s.username and t.work_date between p_from and p_to and t.status in ('du','muon')) days,
      (select count(*) from bh_timesheets t where t.username = s.username and t.work_date between p_from and p_to and t.status = 'muon') late,
      (select count(*) from bh_timesheets t where t.username = s.username and t.work_date between p_from and p_to and t.status = 'vang') absent,
      round(coalesce((select sum(extract(epoch from (t.check_out - t.check_in)) / 3600) from bh_timesheets t where t.username = s.username and t.work_date between p_from and p_to and t.check_out is not null), 0)::numeric, 2) hours,
      coalesce((select sum(total) from bh_invoices i where i.staff = s.username and i.status = 'done' and i.created_at >= t0 and i.created_at < t1), 0)
        - coalesce((select sum(total) from bh_returns r where r.staff = s.username and r.created_at >= t0 and r.created_at < t1), 0) revenue
    from bh_staff s left join bh_salary sa on sa.username = s.username where s.active) x), '[]');
end $$;

-- p = {id?, name, period_from, period_to, rows:[{username, name, base, commission, allowance, bonus, deduct, total}], status:'tam'|'chot', note}
create or replace function bh_payroll_save(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare me bh_staff; v_tot bigint; pr bh_payrolls;
begin
  me := bh_need(null);
  if not bh_is_admin() then raise exception 'Chỉ chủ / quản lý được làm bảng lương'; end if;
  select coalesce(sum((r ->> 'total')::bigint), 0) into v_tot from jsonb_array_elements(coalesce(p -> 'rows','[]')) r;
  if nullif(p ->> 'id','') is not null then
    select * into pr from bh_payrolls where id = (p ->> 'id')::bigint for update;
    if not found then raise exception 'Không tìm thấy bảng lương'; end if;
    if pr.status <> 'tam' then raise exception 'Bảng lương đã chốt, không sửa được'; end if;
    update bh_payrolls set name = coalesce(p ->> 'name', name), rows = coalesce(p -> 'rows', rows), total = v_tot, status = coalesce(nullif(p ->> 'status',''), 'tam'), note = coalesce(p ->> 'note', note) where id = pr.id returning * into pr;
  else
    insert into bh_payrolls (code, staff, name, period_from, period_to, rows, total, status, note)
    values (bh_code('BL'), me.username, coalesce(p ->> 'name',''), (p ->> 'period_from')::date, (p ->> 'period_to')::date, coalesce(p -> 'rows','[]'), v_tot, coalesce(nullif(p ->> 'status',''),'tam'), coalesce(p ->> 'note',''))
    returning * into pr;
  end if;
  return to_jsonb(pr);
end $$;

-- Trả lương: lập phiếu chi cho 1 nhân viên trong bảng lương đã chốt
create or replace function bh_payroll_pay(p_id bigint, p_username text, p_amount bigint, p_method text default 'tien_mat') returns jsonb language plpgsql security definer set search_path = public as $$
declare me bh_staff; pr bh_payrolls; v_code text; nm text;
begin
  me := bh_need(null);
  if not bh_is_admin() then raise exception 'Chỉ chủ / quản lý được trả lương'; end if;
  select * into pr from bh_payrolls where id = p_id for update;
  if not found or pr.status <> 'chot' then raise exception 'Chỉ trả lương cho bảng lương đã chốt'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Số tiền phải lớn hơn 0'; end if;
  select name into nm from bh_staff where username = p_username;
  v_code := bh_code('PC');
  insert into bh_cash (code, staff, kind, method, amount, category, partner_type, partner_name, ref, auto)
  values (v_code, me.username, 'chi', coalesce(nullif(p_method,''),'tien_mat'), p_amount, 'Trả lương nhân viên', 'nv', coalesce(nm, p_username), pr.code, true);
  update bh_payrolls set paid = paid + p_amount,
    rows = (select jsonb_agg(case when r ->> 'username' = p_username then r || jsonb_build_object('paid', coalesce((r ->> 'paid')::bigint, 0) + p_amount) else r end) from jsonb_array_elements(rows) r)
  where id = p_id;
  return jsonb_build_object('code', v_code);
end $$;

-- Hủy phiếu chi lương tự động được (khác các phiếu tự động khác)
create or replace function bh_cash_cancel(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
declare me bh_staff; c bh_cash;
begin
  me := bh_need('quy');
  select * into c from bh_cash where id = p_id for update;
  if not found then raise exception 'Không tìm thấy phiếu'; end if;
  if c.status <> 'done' then raise exception 'Phiếu đã hủy rồi'; end if;
  if c.auto and c.category in ('Thu nợ khách hàng','Trả nợ nhà cung cấp') then
    if c.partner_type = 'kh' then update bh_customers set debt = debt + c.amount where id = c.partner_id;
    else update bh_suppliers set debt = debt + c.amount where id = c.partner_id; end if;
  elsif c.auto and c.category = 'Trả lương nhân viên' then
    update bh_payrolls set paid = paid - c.amount where code = c.ref;
  elsif c.auto then raise exception 'Phiếu này tạo tự động từ % – hãy hủy chứng từ đó', c.ref; end if;
  update bh_cash set status = 'cancelled' where id = p_id;
end $$;

-- ---------- báo cáo: thêm nhà cung cấp, đặt hàng, xuất hủy, giao hàng ----------
create or replace function bh_report2(p_from date, p_to date) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare tz text := 'Asia/Ho_Chi_Minh'; t0 timestamptz := p_from::timestamp at time zone tz; t1 timestamptz := (p_to + 1)::timestamp at time zone tz;
begin
  if not bh_can('baocao') then raise exception 'Bạn không có quyền xem báo cáo'; end if;
  return jsonb_build_object(
    'bySupplier', coalesce((select jsonb_agg(x order by x.total desc) from (
        select supplier_name name, count(*) cnt, sum(total) total, sum(total - paid) debt from bh_purchases where status = 'done' and created_at >= t0 and created_at < t1 group by supplier_id, supplier_name) x), '[]'),
    'supReturns', coalesce((select sum(total) from bh_purchase_returns where status = 'done' and created_at >= t0 and created_at < t1), 0),
    'writeoff', coalesce((select sum(total_cost) from bh_writeoffs where status = 'done' and created_at >= t0 and created_at < t1), 0),
    'orders', jsonb_build_object(
      'count', (select count(*) from bh_orders where created_at >= t0 and created_at < t1),
      'done', (select count(*) from bh_orders where created_at >= t0 and created_at < t1 and status = 'hoan_thanh'),
      'open', (select count(*) from bh_orders where status in ('tam','xac_nhan')),
      'value', coalesce((select sum(total) from bh_orders where created_at >= t0 and created_at < t1 and status <> 'huy'), 0)),
    'delivery', coalesce((select jsonb_agg(x) from (
        select delivery_status st, count(*) cnt, sum(total) total, sum(case when cod_collected then 0 else cod end) cod
        from bh_invoices where delivery is not null and created_at >= t0 and created_at < t1 group by delivery_status) x), '[]'),
    'byShipper', coalesce((select jsonb_agg(x) from (
        select coalesce(s.name, 'Tự giao') name, count(*) cnt, sum(i.ship_fee) fee, sum(case when i.cod_collected or i.status <> 'done' then 0 else i.cod end) cod
        from bh_invoices i left join bh_shippers s on s.id = i.shipper_id where i.delivery is not null and i.created_at >= t0 and i.created_at < t1 group by s.name) x), '[]')
  );
end $$;

-- ---------- quyền truy cập ----------
do $$ declare t text; begin
  foreach t in array array['bh_pricebooks','bh_pricebook_items','bh_shippers','bh_orders','bh_order_items','bh_purchase_returns','bh_writeoffs','bh_shifts','bh_salary','bh_timesheets','bh_payrolls'] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on %I from anon, authenticated', t);
    execute format('grant all on %I to service_role', t);
    execute format('grant select on %I to authenticated', t);
    execute format('drop policy if exists bh_read on %I', t);
  end loop;
end $$;
do $$ declare q text; begin
  for q in select sequence_name from information_schema.sequences where sequence_schema = 'public' and sequence_name like 'bh\_%' loop
    execute format('grant usage, select on sequence %I to authenticated', q);
  end loop;
end $$;
create policy bh_read on bh_pricebooks for select to authenticated using (bh_staff_ok());
create policy bh_read on bh_pricebook_items for select to authenticated using (bh_staff_ok());
create policy bh_read on bh_shippers for select to authenticated using (bh_staff_ok());
create policy bh_read on bh_orders for select to authenticated using (bh_staff_ok());
create policy bh_read on bh_order_items for select to authenticated using (bh_staff_ok());
create policy bh_read on bh_purchase_returns for select to authenticated using (bh_staff_ok());
create policy bh_read on bh_writeoffs for select to authenticated using (bh_staff_ok());
create policy bh_read on bh_shifts for select to authenticated using (bh_staff_ok());
create policy bh_read on bh_salary for select to authenticated using (bh_is_admin() or username = (select username from bh_staff where user_id = auth.uid()));
create policy bh_read on bh_timesheets for select to authenticated using (bh_is_admin() or username = (select username from bh_staff where user_id = auth.uid()));
create policy bh_read on bh_payrolls for select to authenticated using (bh_is_admin());

grant insert, update, delete on bh_pricebooks, bh_pricebook_items, bh_shippers, bh_shifts, bh_salary, bh_timesheets to authenticated;
drop policy if exists bh_w on bh_pricebooks;
create policy bh_w on bh_pricebooks for all to authenticated using (bh_can('hang')) with check (bh_can('hang'));
drop policy if exists bh_w on bh_pricebook_items;
create policy bh_w on bh_pricebook_items for all to authenticated using (bh_can('hang')) with check (bh_can('hang'));
drop policy if exists bh_w on bh_shippers;
create policy bh_w on bh_shippers for all to authenticated using (bh_can('ban') or bh_can('khach')) with check (bh_can('ban') or bh_can('khach'));
drop policy if exists bh_w on bh_shifts;
create policy bh_w on bh_shifts for all to authenticated using (bh_is_admin()) with check (bh_is_admin());
drop policy if exists bh_w on bh_salary;
create policy bh_w on bh_salary for all to authenticated using (bh_is_admin()) with check (bh_is_admin());
drop policy if exists bh_w on bh_timesheets;
create policy bh_w on bh_timesheets for all to authenticated using (bh_is_admin()) with check (bh_is_admin());

create or replace function bh_guard_shipper() returns trigger language plpgsql as $$
begin
  if new.debt is distinct from old.debt and coalesce(current_setting('bh.sys', true), '') <> '1' then raise exception 'Công nợ chỉ đổi qua vận đơn'; end if;
  return new;
end $$;
drop trigger if exists bh_shippers_guard on bh_shippers;
create trigger bh_shippers_guard before update on bh_shippers for each row execute function bh_guard_shipper();

do $$ declare f text; begin
  foreach f in array array['bh_checkout(jsonb)','bh_cancel_invoice(bigint)','bh_delivery_status(bigint,text)','bh_cod_collect(bigint,text)','bh_order_save(jsonb)','bh_order_status(bigint,text)',
    'bh_purchase_return(jsonb)','bh_cancel_purchase_return(bigint)','bh_writeoff(jsonb)','bh_cancel_writeoff(bigint)','bh_clock(text,bigint)','bh_payroll_calc(date,date)',
    'bh_payroll_save(jsonb)','bh_payroll_pay(bigint,text,bigint,text)','bh_cash_cancel(bigint)','bh_report2(date,date)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;
