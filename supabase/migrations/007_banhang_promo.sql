-- ============================================================
-- Thảo Nguyên Bán Hàng – đợt 1: khuyến mại, voucher, tích điểm, thu khác, thanh toán nhiều phương thức,
-- đặt hàng nhập, hàng nhiều thuộc tính, lịch sử thao tác
-- ============================================================

create table if not exists bh_promotions (
  id bigserial primary key, code text not null unique, name text not null,
  kind text not null check (kind in ('invoice_discount','invoice_gift','item_discount','buy_get')),
  cond jsonb not null default '{}', reward jsonb not null default '{}',
  active boolean not null default true, start_at timestamptz, end_at timestamptz,
  dows int[] not null default '{}', hour_from int, hour_to int, groups text[] not null default '{}',
  note text not null default '', created_at timestamptz not null default now()
);
drop trigger if exists bh_promotions_code on bh_promotions;
create trigger bh_promotions_code before insert on bh_promotions for each row execute function bh_autocode('KM');

create table if not exists bh_voucher_batches (
  id bigserial primary key, code text not null unique, name text not null,
  kind text not null default 'amount' check (kind in ('amount','pct')), value numeric(14,2) not null default 0, max_value bigint not null default 0,
  min_total bigint not null default 0, start_at timestamptz, end_at timestamptz, active boolean not null default true,
  created_at timestamptz not null default now()
);
drop trigger if exists bh_voucher_batches_code on bh_voucher_batches;
create trigger bh_voucher_batches_code before insert on bh_voucher_batches for each row execute function bh_autocode('VC');
create table if not exists bh_vouchers (
  code text primary key, batch_id bigint not null references bh_voucher_batches on delete cascade,
  status text not null default 'new' check (status in ('new','used','cancelled')),
  invoice_code text not null default '', used_at timestamptz, created_at timestamptz not null default now()
);
create index if not exists bh_vouchers_b on bh_vouchers (batch_id);

create table if not exists bh_surcharges (
  id bigserial primary key, name text not null, kind text not null default 'amount' check (kind in ('amount','pct')),
  value numeric(14,2) not null default 0, auto boolean not null default false, active boolean not null default true
);

alter table bh_customers add column if not exists points numeric(14,2) not null default 0;
create table if not exists bh_point_moves (
  id bigserial primary key, created_at timestamptz not null default now(), customer_id bigint not null references bh_customers on delete cascade,
  change numeric(14,2) not null, after numeric(14,2) not null, ref text not null default '', note text not null default '', staff text not null default ''
);
create index if not exists bh_point_moves_c on bh_point_moves (customer_id, created_at desc);

alter table bh_invoices add column if not exists promo_discount bigint not null default 0;
alter table bh_invoices add column if not exists voucher_code text not null default '';
alter table bh_invoices add column if not exists voucher_discount bigint not null default 0;
alter table bh_invoices add column if not exists points_used numeric(14,2) not null default 0;
alter table bh_invoices add column if not exists points_discount bigint not null default 0;
alter table bh_invoices add column if not exists points_earned numeric(14,2) not null default 0;
alter table bh_invoices add column if not exists surcharge bigint not null default 0;
alter table bh_invoices add column if not exists surcharges jsonb not null default '[]';
alter table bh_invoices add column if not exists payments jsonb not null default '[]';
alter table bh_invoices add column if not exists promos jsonb not null default '[]';
alter table bh_invoice_items add column if not exists gift boolean not null default false;
alter table bh_invoice_items add column if not exists promo_id bigint;

create table if not exists bh_purchase_orders (
  id bigserial primary key, code text not null unique, created_at timestamptz not null default now(), staff text not null default '',
  supplier_id bigint references bh_suppliers on delete set null, supplier_name text not null default '',
  items jsonb not null default '[]', total bigint not null default 0, expected_at date,
  status text not null default 'tam' check (status in ('tam','da_dat','hoan_thanh','huy')),
  purchase_code text not null default '', note text not null default ''
);
drop trigger if exists bh_purchase_orders_code on bh_purchase_orders;
create trigger bh_purchase_orders_code before insert on bh_purchase_orders for each row execute function bh_autocode('DHN');
alter table bh_purchases add column if not exists po_id bigint;

alter table bh_products add column if not exists family text not null default '';
alter table bh_products add column if not exists attrs jsonb not null default '{}';

create table if not exists bh_audit (
  id bigserial primary key, created_at timestamptz not null default now(), staff text not null default '',
  tbl text not null, action text not null, ref text not null default '', detail jsonb not null default '{}'
);
create index if not exists bh_audit_t on bh_audit (created_at desc);

-- Chặn sửa tay điểm tích lũy
create or replace function bh_guard_customer() returns trigger language plpgsql as $$
begin
  if (new.debt is distinct from old.debt or new.total_spent is distinct from old.total_spent or new.total_gross is distinct from old.total_gross or new.points is distinct from old.points)
     and coalesce(current_setting('bh.sys', true), '') <> '1' then
    raise exception 'Công nợ và điểm chỉ đổi qua hóa đơn, phiếu thu/chi hoặc điều chỉnh điểm';
  end if;
  return new;
end $$;

-- ---------- điểm ----------
create or replace function bh_points_add(p_cust bigint, p_change numeric, p_ref text, p_note text, p_staff text) returns void language plpgsql security definer set search_path = public as $$
declare v numeric;
begin
  if p_cust is null or coalesce(p_change, 0) = 0 then return; end if;
  update bh_customers set points = greatest(points + p_change, 0) where id = p_cust returning points into v;
  if found then insert into bh_point_moves (customer_id, change, after, ref, note, staff) values (p_cust, p_change, v, coalesce(p_ref,''), coalesce(p_note,''), coalesce(p_staff,'')); end if;
end $$;
-- Chủ / quản lý điều chỉnh điểm tay
create or replace function bh_points_adjust(p_cust bigint, p_change numeric, p_note text) returns void language plpgsql security definer set search_path = public as $$
declare me bh_staff;
begin
  me := bh_need('khach');
  if not bh_is_admin() then raise exception 'Chỉ chủ / quản lý được điều chỉnh điểm'; end if;
  perform bh_points_add(p_cust, p_change, 'Điều chỉnh', left(coalesce(p_note,''), 200), me.username);
end $$;

-- ---------- tính khuyến mại cho giỏ hàng ----------
-- p_items: [{product_id, qty, price}] (price = đơn giá trước giảm). Trả: {lines:[{i, discount, promo_id}], invoice_discount, invoice_promo, gifts:[{product_id, qty, promo_id}], applied:[{id,name,kind,value}]}
create or replace function bh_promo_eval(p_items jsonb, p_customer bigint default null) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare tz text := 'Asia/Ho_Chi_Minh'; nowl timestamp := now() at time zone tz; v_grp text := ''; pr record; it jsonb; i int; n int := jsonb_array_length(coalesce(p_items, '[]'));
  ld numeric[]; lp bigint[]; d numeric; price numeric; q numeric; pid bigint; cat bigint; sub numeric := 0; times numeric; cq numeric;
  best_inv numeric := 0; best_id bigint; best_name text; lines jsonb := '[]'; gifts jsonb := '[]'; applied jsonb := '[]';
begin
  if n = 0 then return jsonb_build_object('lines', '[]'::jsonb, 'invoice_discount', 0, 'gifts', '[]'::jsonb, 'applied', '[]'::jsonb); end if;
  if p_customer is not null then select coalesce(c.grp, '') into v_grp from bh_customers c where c.id = p_customer; end if;
  ld := array_fill(0::numeric, array[n]); lp := array_fill(null::bigint, array[n]);
  -- 1) giảm giá theo hàng
  for pr in select * from bh_promotions where active and kind = 'item_discount' and (start_at is null or start_at <= now()) and (end_at is null or end_at >= now())
     and (cardinality(dows) = 0 or extract(isodow from nowl)::int = any(dows)) and (hour_from is null or extract(hour from nowl)::int >= hour_from) and (hour_to is null or extract(hour from nowl)::int < hour_to)
     and (cardinality(groups) = 0 or v_grp = any(groups)) loop
    for i in 1..n loop
      it := p_items -> (i - 1); pid := (it ->> 'product_id')::bigint; q := coalesce((it ->> 'qty')::numeric, 0); price := coalesce((it ->> 'price')::numeric, 0);
      if coalesce((it ->> 'gift')::boolean, false) then continue; end if;
      select category_id into cat from bh_products where id = pid;
      if (coalesce((pr.cond ->> 'all')::boolean, false) or coalesce(pr.cond -> 'product_ids', '[]') @> to_jsonb(pid) or (cat is not null and coalesce(pr.cond -> 'cat_ids', '[]') @> to_jsonb(cat)))
         and q >= coalesce((pr.cond ->> 'min_qty')::numeric, 0) then
        d := case when pr.reward ? 'pct' then round(price * (pr.reward ->> 'pct')::numeric / 100)
                  when pr.reward ? 'price' then greatest(price - (pr.reward ->> 'price')::numeric, 0)
                  else least(coalesce((pr.reward ->> 'amount')::numeric, 0), price) end;
        if d > ld[i] then ld[i] := d; lp[i] := pr.id; end if;
      end if;
    end loop;
  end loop;
  for i in 1..n loop
    it := p_items -> (i - 1);
    if coalesce((it ->> 'gift')::boolean, false) then continue; end if;
    sub := sub + (coalesce((it ->> 'price')::numeric, 0) - ld[i]) * coalesce((it ->> 'qty')::numeric, 0);
    if ld[i] > 0 then
      lines := lines || jsonb_build_object('i', i - 1, 'discount', ld[i], 'promo_id', lp[i]);
      if not applied @> jsonb_build_array(jsonb_build_object('id', lp[i])) then
        applied := applied || (select jsonb_build_object('id', id, 'name', name, 'kind', kind) from bh_promotions where id = lp[i]);
      end if;
    end if;
  end loop;
  -- 2) khuyến mại theo hóa đơn, mua X tặng Y
  for pr in select * from bh_promotions where active and kind <> 'item_discount' and (start_at is null or start_at <= now()) and (end_at is null or end_at >= now())
     and (cardinality(dows) = 0 or extract(isodow from nowl)::int = any(dows)) and (hour_from is null or extract(hour from nowl)::int >= hour_from) and (hour_to is null or extract(hour from nowl)::int < hour_to)
     and (cardinality(groups) = 0 or v_grp = any(groups)) order by id loop
    if pr.kind = 'invoice_discount' and sub >= coalesce((pr.cond ->> 'min_total')::numeric, 0) then
      d := case when pr.reward ? 'pct' then round(sub * (pr.reward ->> 'pct')::numeric / 100) else coalesce((pr.reward ->> 'amount')::numeric, 0) end;
      if coalesce((pr.reward ->> 'max')::numeric, 0) > 0 then d := least(d, (pr.reward ->> 'max')::numeric); end if;
      d := least(d, sub);
      if d > best_inv then best_inv := d; best_id := pr.id; best_name := pr.name; end if;
    elsif pr.kind = 'invoice_gift' and sub >= coalesce((pr.cond ->> 'min_total')::numeric, 0) and (pr.reward ->> 'product_id') is not null then
      gifts := gifts || jsonb_build_object('product_id', (pr.reward ->> 'product_id')::bigint, 'qty', coalesce((pr.reward ->> 'qty')::numeric, 1), 'promo_id', pr.id);
      applied := applied || jsonb_build_object('id', pr.id, 'name', pr.name, 'kind', pr.kind);
    elsif pr.kind = 'buy_get' and (pr.cond ->> 'product_id') is not null and (pr.reward ->> 'product_id') is not null then
      select coalesce(sum((e ->> 'qty')::numeric), 0) into cq from jsonb_array_elements(p_items) e where (e ->> 'product_id')::bigint = (pr.cond ->> 'product_id')::bigint and not coalesce((e ->> 'gift')::boolean, false);
      times := floor(cq / greatest(coalesce((pr.cond ->> 'qty')::numeric, 1), 0.001));
      if coalesce((pr.reward ->> 'max_times')::numeric, 0) > 0 then times := least(times, (pr.reward ->> 'max_times')::numeric); end if;
      if times > 0 then
        gifts := gifts || jsonb_build_object('product_id', (pr.reward ->> 'product_id')::bigint, 'qty', times * coalesce((pr.reward ->> 'qty')::numeric, 1), 'promo_id', pr.id);
        applied := applied || jsonb_build_object('id', pr.id, 'name', pr.name, 'kind', pr.kind);
      end if;
    end if;
  end loop;
  if best_inv > 0 then applied := applied || jsonb_build_object('id', best_id, 'name', best_name, 'kind', 'invoice_discount', 'value', best_inv); end if;
  return jsonb_build_object('lines', lines, 'invoice_discount', best_inv, 'invoice_promo', best_id, 'gifts', gifts, 'applied', applied, 'subtotal', sub);
end $$;

-- Kiểm tra voucher: trả {ok, discount, msg}
create or replace function bh_voucher_check(p_code text, p_total numeric) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v bh_vouchers; b bh_voucher_batches; d numeric;
begin
  select * into v from bh_vouchers where code = upper(btrim(coalesce(p_code, '')));
  if not found then return jsonb_build_object('ok', false, 'msg', 'Mã voucher không tồn tại'); end if;
  if v.status <> 'new' then return jsonb_build_object('ok', false, 'msg', 'Voucher đã được sử dụng'); end if;
  select * into b from bh_voucher_batches where id = v.batch_id;
  if not b.active or (b.start_at is not null and b.start_at > now()) or (b.end_at is not null and b.end_at < now()) then return jsonb_build_object('ok', false, 'msg', 'Voucher chưa đến hạn hoặc đã hết hạn'); end if;
  if p_total < b.min_total then return jsonb_build_object('ok', false, 'msg', 'Hóa đơn chưa đạt tối thiểu ' || b.min_total); end if;
  d := case when b.kind = 'pct' then round(p_total * b.value / 100) else b.value end;
  if b.max_value > 0 then d := least(d, b.max_value); end if;
  return jsonb_build_object('ok', true, 'discount', round(least(d, p_total)), 'name', b.name);
end $$;

-- Xem trước khuyến mại, voucher, điểm cho màn hình bán hàng
create or replace function bh_promo_preview(p jsonb) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r jsonb; lc jsonb := coalesce((select value from bh_settings where key = 'loyalty'), '{}'); pts numeric := 0; sub numeric;
begin
  if not bh_staff_ok() then raise exception 'Bạn chưa đăng nhập'; end if;
  r := bh_promo_eval(p -> 'items', nullif(p ->> 'customer_id', '')::bigint);
  sub := (r ->> 'subtotal')::numeric - (r ->> 'invoice_discount')::numeric;
  if nullif(p ->> 'customer_id', '') is not null then select points into pts from bh_customers where id = (p ->> 'customer_id')::bigint; end if;
  r := r || jsonb_build_object('points', coalesce(pts, 0), 'loyalty', lc,
    'voucher', case when coalesce(p ->> 'voucher', '') <> '' then bh_voucher_check(p ->> 'voucher', sub) end,
    'surcharges', coalesce((select jsonb_agg(to_jsonb(s) order by s.id) from bh_surcharges s where s.active), '[]'));
  return r;
end $$;

-- ============ BÁN HÀNG (thay bản cũ): khuyến mại, voucher, điểm, thu khác, nhiều phương thức thanh toán ============
-- p thêm: use_promo (mặc định có), voucher, points_used, surcharges:[id], payments:[{method, amount}]
create or replace function bh_checkout(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  me bh_staff; it jsonb; pr bh_products; un bh_product_units; cust bh_customers; inv bh_invoices; ord bh_orders;
  q numeric; v_rate numeric; v_price bigint; v_allowed bigint; v_disc bigint; v_sub bigint := 0; v_cost bigint := 0; v_unitcost bigint; v_tot bigint; v_paid bigint := 0; v_dep bigint := 0;
  v_ship bigint := 0; v_cod bigint := 0; v_dlv jsonb := p -> 'delivery'; v_pb bigint := nullif(p ->> 'pricebook_id', '')::bigint; v_unit text;
  neg boolean := coalesce((select (value ->> 'allowNegative')::boolean from bh_settings where key = 'shop'), true);
  edit boolean := bh_can('sua_gia'); use_promo boolean := coalesce((p ->> 'use_promo')::boolean, true);
  lc jsonb := coalesce((select value from bh_settings where key = 'loyalty'), '{}');
  base jsonb := '[]'; ev jsonb; promo_line numeric; i int := 0; g jsonb;
  v_manual bigint; v_promo_inv bigint := 0; v_vc jsonb; v_vdisc bigint := 0; v_pts numeric := 0; v_pdisc bigint := 0; v_sur bigint := 0; v_surs jsonb := '[]'; s record;
  v_pays jsonb := '[]'; pay jsonb; v_earn numeric := 0; v_method text; v_after bigint;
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
  -- giá chuẩn từng dòng để tính khuyến mại
  for it in select * from jsonb_array_elements(p -> 'items') loop
    select * into pr from bh_products where id = (it ->> 'product_id')::bigint;
    un := null;
    if nullif(it ->> 'unit_id', '') is not null then select * into un from bh_product_units where id = (it ->> 'unit_id')::bigint; end if;
    base := base || jsonb_build_object('product_id', pr.id, 'qty', (it ->> 'qty')::numeric,
      'price', case when un.id is not null then un.price else coalesce((select price from bh_pricebook_items where pricebook_id = v_pb and product_id = pr.id), pr.price) end);
  end loop;
  ev := case when use_promo then bh_promo_eval(base, cust.id) else '{"lines":[],"gifts":[],"invoice_discount":0,"applied":[]}'::jsonb end;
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
    v_allowed := (base -> i ->> 'price')::bigint;
    promo_line := coalesce((select (l ->> 'discount')::numeric from jsonb_array_elements(ev -> 'lines') l where (l ->> 'i')::int = i), 0);
    v_price := coalesce((it ->> 'price')::bigint, v_allowed);
    v_disc := greatest(coalesce((it ->> 'discount')::bigint, 0), 0);
    if v_price <> v_allowed and not edit and ord.id is null then raise exception 'Bạn không có quyền sửa giá'; end if;
    if v_disc > promo_line and not edit and ord.id is null then raise exception 'Bạn không có quyền giảm giá'; end if;
    v_disc := least(greatest(v_disc, round(promo_line)::bigint), v_price);
    if v_price < 0 then raise exception 'Giá bán không hợp lệ'; end if;
    if pr.kind <> 'combo' and pr.track_stock and not neg and pr.stock < q * v_rate then raise exception 'Không đủ hàng "%": còn %', pr.name, trim(trailing '.' from trim(trailing '0' from pr.stock::text)); end if;
    v_unitcost := bh_cost_of(pr.id);
    insert into bh_invoice_items (invoice_id, product_id, code, name, unit, qty, price, discount, cost, rate, unit_id, promo_id)
    values (inv.id, pr.id, pr.code, pr.name, v_unit, q, v_price, v_disc, round(v_unitcost * v_rate), v_rate, un.id,
            case when promo_line > 0 and v_disc = promo_line then (select (l ->> 'promo_id')::bigint from jsonb_array_elements(ev -> 'lines') l where (l ->> 'i')::int = i) end);
    v_sub := v_sub + round((v_price - v_disc) * q);
    v_cost := v_cost + round(v_unitcost * v_rate * q);
    perform bh_stock(pr.id, -q * v_rate, 'ban', inv.code, me.username);
    i := i + 1;
  end loop;
  -- hàng tặng
  for g in select * from jsonb_array_elements(coalesce(ev -> 'gifts', '[]')) loop
    select * into pr from bh_products where id = (g ->> 'product_id')::bigint and active for update;
    if not found then continue; end if;
    q := (g ->> 'qty')::numeric; v_unitcost := bh_cost_of(pr.id);
    insert into bh_invoice_items (invoice_id, product_id, code, name, unit, qty, price, discount, cost, gift, promo_id)
    values (inv.id, pr.id, pr.code, pr.name, pr.unit, q, pr.price, pr.price, v_unitcost, true, (g ->> 'promo_id')::bigint);
    v_cost := v_cost + round(v_unitcost * q);
    perform bh_stock(pr.id, -q, 'ban', inv.code, me.username);
  end loop;
  -- giảm giá hóa đơn: khuyến mại + giảm tay + voucher + đổi điểm
  v_promo_inv := least(round(coalesce((ev ->> 'invoice_discount')::numeric, 0))::bigint, v_sub);
  v_manual := greatest(coalesce((p ->> 'discount')::bigint, 0), 0);
  if v_manual > 0 and not edit and ord.id is null then raise exception 'Bạn không có quyền giảm giá'; end if;
  v_manual := least(v_manual, v_sub - v_promo_inv);
  if coalesce(p ->> 'voucher', '') <> '' then
    v_vc := bh_voucher_check(p ->> 'voucher', v_sub - v_promo_inv - v_manual);
    if not (v_vc ->> 'ok')::boolean then raise exception '%', v_vc ->> 'msg'; end if;
    v_vdisc := round((v_vc ->> 'discount')::numeric)::bigint;
    update bh_vouchers set status = 'used', invoice_code = inv.code, used_at = now() where code = upper(btrim(p ->> 'voucher'));
  end if;
  v_pts := greatest(coalesce((p ->> 'points_used')::numeric, 0), 0);
  if v_pts > 0 then
    if cust.id is null then raise exception 'Chọn khách hàng để đổi điểm'; end if;
    if not coalesce((lc ->> 'enabled')::boolean, false) then raise exception 'Cửa hàng chưa bật tích điểm'; end if;
    if v_pts > cust.points then raise exception 'Khách chỉ có % điểm', cust.points; end if;
    v_pdisc := round(v_pts * coalesce((lc ->> 'redeem_value')::numeric, 0));
    v_pdisc := least(v_pdisc, greatest(v_sub - v_promo_inv - v_manual - v_vdisc, 0));
    perform bh_points_add(cust.id, -v_pts, inv.code, 'Đổi điểm', me.username);
  end if;
  v_after := greatest(v_sub - v_promo_inv - v_manual - v_vdisc - v_pdisc, 0);
  -- thu khác
  for s in select * from bh_surcharges where active and id in (select (x #>> '{}')::bigint from jsonb_array_elements(coalesce(p -> 'surcharges', '[]')) x) loop
    v_surs := v_surs || jsonb_build_object('id', s.id, 'name', s.name, 'amount', case when s.kind = 'pct' then round(v_after * s.value / 100) else round(s.value) end);
    v_sur := v_sur + case when s.kind = 'pct' then round(v_after * s.value / 100) else round(s.value) end;
  end loop;
  v_tot := v_after + v_sur + v_ship;
  -- thanh toán (nhiều phương thức)
  if jsonb_typeof(p -> 'payments') = 'array' and jsonb_array_length(p -> 'payments') > 0 then
    for pay in select * from jsonb_array_elements(p -> 'payments') loop
      if coalesce((pay ->> 'amount')::bigint, 0) > 0 then v_pays := v_pays || jsonb_build_object('method', coalesce(nullif(pay ->> 'method', ''), 'tien_mat'), 'amount', (pay ->> 'amount')::bigint); end if;
    end loop;
    select coalesce(sum((x ->> 'amount')::bigint), 0) into v_paid from jsonb_array_elements(v_pays) x;
  else
    v_paid := coalesce((p ->> 'paid')::bigint, v_tot - v_dep);
    if v_paid > 0 then v_pays := jsonb_build_array(jsonb_build_object('method', inv.method, 'amount', v_paid)); end if;
  end if;
  -- không thu quá số cần trả
  if v_paid > greatest(v_tot - v_dep, 0) then
    v_pays := (select coalesce(jsonb_agg(x), '[]') from (select jsonb_build_object('method', e ->> 'method', 'amount', (e ->> 'amount')::bigint - case when rn = 1 then v_paid - greatest(v_tot - v_dep, 0) else 0 end) x
      from (select e, row_number() over (order by (e ->> 'amount')::bigint desc) rn from jsonb_array_elements(v_pays) e) z) y where (x ->> 'amount')::bigint > 0);
    v_paid := greatest(v_tot - v_dep, 0);
  end if;
  v_method := case when jsonb_array_length(v_pays) > 1 then 'nhieu' when jsonb_array_length(v_pays) = 1 then v_pays -> 0 ->> 'method' else inv.method end;
  if v_dlv is not null then v_cod := greatest(v_tot - v_dep - v_paid, 0);
  elsif v_dep + v_paid < v_tot and cust.id is null then raise exception 'Khách lẻ phải trả đủ tiền. Chọn khách hàng để ghi nợ.'; end if;
  -- tích điểm
  if cust.id is not null and coalesce((lc ->> 'enabled')::boolean, false) and coalesce((lc ->> 'earn_per')::numeric, 0) > 0
     and not (coalesce((lc ->> 'no_earn_when_redeem')::boolean, false) and v_pts > 0) then
    v_earn := floor((v_tot - v_ship) / (lc ->> 'earn_per')::numeric);
    perform bh_points_add(cust.id, v_earn, inv.code, 'Tích điểm', me.username);
  end if;
  update bh_invoices set subtotal = v_sub, discount = v_promo_inv + v_manual + v_vdisc + v_pdisc, total = v_tot, paid = v_dep + v_paid, cost_total = v_cost, cod = v_cod,
    promo_discount = v_promo_inv, voucher_code = coalesce(upper(btrim(p ->> 'voucher')), ''), voucher_discount = v_vdisc, points_used = v_pts, points_discount = v_pdisc, points_earned = v_earn,
    surcharge = v_sur, surcharges = v_surs, payments = v_pays, promos = coalesce(ev -> 'applied', '[]'), method = v_method where id = inv.id;
  if cust.id is not null then
    update bh_customers set debt = debt + (v_tot - v_dep - v_paid - v_cod), total_spent = total_spent + v_tot, total_gross = total_gross + v_tot, last_tx_at = now() where id = cust.id;
  end if;
  for pay in select * from jsonb_array_elements(v_pays) loop
    insert into bh_cash (code, staff, kind, method, amount, category, partner_type, partner_id, partner_name, ref, auto, accounting)
    values (bh_code('PT'), me.username, 'thu', pay ->> 'method', (pay ->> 'amount')::bigint, 'Thu tiền bán hàng', 'kh', cust.id, inv.customer_name, inv.code, true, false);
  end loop;
  if ord.id is not null then
    update bh_orders set status = 'hoan_thanh', invoice_id = inv.id, invoice_code = inv.code where id = ord.id;
    update bh_cash set ref = ref || ' → ' || inv.code where ref = ord.code and auto;
  end if;
  if v_cod > 0 and inv.shipper_id is not null then update bh_shippers set debt = debt + v_cod where id = inv.shipper_id; end if;
  return jsonb_build_object('id', inv.id, 'code', inv.code, 'total', v_tot, 'cod', v_cod, 'points', v_earn);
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
    perform bh_points_add(inv.customer_id, inv.points_used - inv.points_earned, inv.code, 'Hủy hóa đơn', me.username);
  end if;
  if inv.voucher_code <> '' then update bh_vouchers set status = 'new', invoice_code = '', used_at = null where code = inv.voucher_code; end if;
  if inv.cod > 0 and not inv.cod_collected and inv.shipper_id is not null then update bh_shippers set debt = debt - inv.cod where id = inv.shipper_id; end if;
  update bh_cash set status = 'cancelled' where (ref = inv.code or ref like '% → ' || inv.code) and auto;
  update bh_invoices set status = 'cancelled', delivery_status = case when delivery is null then '' when delivery_status = 'chuyen_hoan' then 'chuyen_hoan' else 'da_huy' end where id = p_id;
  if inv.order_id is not null then update bh_orders set status = 'huy' where id = inv.order_id; end if;
end $$;

create or replace function bh_return(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare me bh_staff; inv bh_invoices; it jsonb; li bh_invoice_items; q numeric; val numeric := 0; cst bigint := 0; tot bigint; rf bigint; arr jsonb := '[]'; v_code text; base numeric;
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
  base := inv.total - inv.ship_fee - inv.surcharge;
  tot := round(case when inv.subtotal > 0 then val * base / inv.subtotal else val end);
  tot := least(tot, inv.total - inv.returned);
  rf := least(greatest(coalesce((p ->> 'refund')::bigint, tot), 0), tot);
  if inv.customer_id is null then rf := tot; end if;
  insert into bh_returns (code, staff, invoice_id, invoice_code, customer_id, customer_name, total, refund, method, cost_total, items, note)
  values (v_code, me.username, inv.id, inv.code, inv.customer_id, inv.customer_name, tot, rf, coalesce(nullif(p ->> 'method',''), 'tien_mat'), cst, arr, left(coalesce(p ->> 'note',''), 500));
  update bh_invoices set returned = returned + tot where id = inv.id;
  if inv.customer_id is not null then
    update bh_customers set debt = debt - (tot - rf), total_spent = total_spent - tot, last_tx_at = now() where id = inv.customer_id;
    if inv.points_earned > 0 and base > 0 then perform bh_points_add(inv.customer_id, -floor(inv.points_earned * tot / base), v_code, 'Trả hàng', me.username); end if;
  end if;
  if rf > 0 then
    insert into bh_cash (code, staff, kind, method, amount, category, partner_type, partner_id, partner_name, ref, auto, accounting)
    values (bh_code('PC'), me.username, 'chi', coalesce(nullif(p ->> 'method',''), 'tien_mat'), rf, 'Trả tiền khách trả hàng', 'kh', inv.customer_id, inv.customer_name, v_code, true, false);
  end if;
  return jsonb_build_object('code', v_code, 'total', tot, 'refund', rf);
end $$;

-- Tạo mã voucher hàng loạt
create or replace function bh_voucher_generate(p_batch bigint, p_count int, p_prefix text default '') returns int language plpgsql security definer set search_path = public as $$
declare me bh_staff; n int := 0; c text; tries int := 0;
begin
  me := bh_need('ban');
  if not bh_is_admin() then raise exception 'Chỉ chủ / quản lý được phát hành voucher'; end if;
  if p_count < 1 or p_count > 1000 then raise exception 'Số lượng từ 1 đến 1000'; end if;
  while n < p_count and tries < p_count * 5 loop
    tries := tries + 1;
    c := upper(coalesce(nullif(btrim(p_prefix), ''), 'TN')) || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6));
    begin insert into bh_vouchers (code, batch_id) values (c, p_batch); n := n + 1; exception when unique_violation then null; end;
  end loop;
  return n;
end $$;

-- ---------- nhập hàng từ phiếu đặt hàng nhập ----------
do $$ declare src text; begin
  select pg_get_functiondef('bh_purchase(jsonb)'::regprocedure) into src;
  if position('po_id' in src) = 0 then
    src := replace(src, 'return jsonb_build_object(''id'', pu.id, ''code'', pu.code, ''total'', tot);',
      'if nullif(p ->> ''po_id'', '''') is not null then update bh_purchase_orders set status = ''hoan_thanh'', purchase_code = pu.code where id = (p ->> ''po_id'')::bigint; update bh_purchases set po_id = (p ->> ''po_id'')::bigint where id = pu.id; end if;
  return jsonb_build_object(''id'', pu.id, ''code'', pu.code, ''total'', tot);');
    execute src;
  end if;
end $$;

-- ---------- lịch sử thao tác ----------
create or replace function bh_audit_trg() returns trigger language plpgsql security definer set search_path = public as $$
declare who text := coalesce((select username from bh_staff where user_id = auth.uid()), 'hệ thống'); n jsonb; o jsonb; ch jsonb := '{}'; k text; skip text[];
begin
  n := case when tg_op <> 'DELETE' then to_jsonb(new) end; o := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  if tg_table_name = 'bh_cash' and tg_op = 'INSERT' and coalesce((n ->> 'auto')::boolean, false) then return new; end if;
  if tg_op = 'UPDATE' then
    skip := case tg_table_name when 'bh_products' then array['stock','updated_at','cost'] when 'bh_customers' then array['debt','total_spent','total_gross','last_tx_at','points'] when 'bh_suppliers' then array['debt','total_bought'] when 'bh_shippers' then array['debt'] else array[]::text[] end;
    if tg_table_name in ('bh_invoices','bh_purchases','bh_orders','bh_cash','bh_writeoffs','bh_purchase_returns') then
      if (n ->> 'status') is not distinct from (o ->> 'status') then return new; end if;
      ch := jsonb_build_object('status', jsonb_build_array(o ->> 'status', n ->> 'status'));
    else
      for k in select jsonb_object_keys(n) loop
        if not (k = any(skip)) and (n -> k) is distinct from (o -> k) then ch := ch || jsonb_build_object(k, jsonb_build_array(o -> k, n -> k)); end if;
      end loop;
      if ch = '{}' then return new; end if;
    end if;
  end if;
  insert into bh_audit (staff, tbl, action, ref, detail)
  values (who, tg_table_name, tg_op, coalesce(n ->> 'code', o ->> 'code', n ->> 'name', o ->> 'name', n ->> 'username', o ->> 'username', n ->> 'key', o ->> 'key', ''),
          case tg_op when 'INSERT' then jsonb_build_object('total', n -> 'total', 'name', n -> 'name', 'amount', n -> 'amount') when 'DELETE' then jsonb_build_object('name', o -> 'name') else ch end);
  return coalesce(new, old);
end $$;
do $$ declare t text; begin
  foreach t in array array['bh_products','bh_customers','bh_suppliers','bh_invoices','bh_purchases','bh_cash','bh_returns','bh_checks','bh_writeoffs','bh_orders','bh_settings','bh_staff','bh_promotions','bh_voucher_batches','bh_purchase_orders','bh_purchase_returns','bh_categories','bh_pricebooks','bh_shippers'] loop
    execute format('drop trigger if exists bh_audit on %I', t);
    execute format('create trigger bh_audit after insert or update or delete on %I for each row execute function bh_audit_trg()', t);
  end loop;
end $$;

-- ---------- quyền ----------
do $$ declare t text; begin
  foreach t in array array['bh_promotions','bh_voucher_batches','bh_vouchers','bh_surcharges','bh_point_moves','bh_purchase_orders','bh_audit'] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on %I from anon, authenticated', t);
    execute format('grant all on %I to service_role', t);
    execute format('grant select on %I to authenticated', t);
    execute format('drop policy if exists bh_read on %I', t);
    execute format('drop policy if exists bh_w on %I', t);
  end loop;
end $$;
do $$ declare q text; begin
  for q in select sequence_name from information_schema.sequences where sequence_schema = 'public' and sequence_name like 'bh\_%' loop
    execute format('grant usage, select on sequence %I to authenticated', q);
  end loop;
end $$;
grant insert, update, delete on bh_promotions, bh_voucher_batches, bh_vouchers, bh_surcharges, bh_purchase_orders to authenticated;
create policy bh_read on bh_promotions for select to authenticated using (bh_staff_ok());
create policy bh_read on bh_voucher_batches for select to authenticated using (bh_staff_ok());
create policy bh_read on bh_vouchers for select to authenticated using (bh_staff_ok());
create policy bh_read on bh_surcharges for select to authenticated using (bh_staff_ok());
create policy bh_read on bh_point_moves for select to authenticated using (bh_staff_ok());
create policy bh_read on bh_purchase_orders for select to authenticated using (bh_staff_ok());
create policy bh_read on bh_audit for select to authenticated using (bh_is_admin());
create policy bh_w on bh_promotions for all to authenticated using (bh_is_admin()) with check (bh_is_admin());
create policy bh_w on bh_voucher_batches for all to authenticated using (bh_is_admin()) with check (bh_is_admin());
create policy bh_w on bh_vouchers for all to authenticated using (bh_is_admin()) with check (bh_is_admin());
create policy bh_w on bh_surcharges for all to authenticated using (bh_is_admin()) with check (bh_is_admin());
create policy bh_w on bh_purchase_orders for all to authenticated using (bh_can('nhap')) with check (bh_can('nhap'));

do $$ declare f text; begin
  foreach f in array array['bh_points_add(bigint,numeric,text,text,text)','bh_promo_eval(jsonb,bigint)','bh_voucher_check(text,numeric)','bh_audit_trg()'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['bh_points_adjust(bigint,numeric,text)','bh_promo_preview(jsonb)','bh_checkout(jsonb)','bh_cancel_invoice(bigint)','bh_return(jsonb)','bh_voucher_generate(bigint,int,text)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;
