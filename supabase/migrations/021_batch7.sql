-- Đợt 7: ghi chú từng dòng hàng, giá bán gần nhất, thông tin xuất hóa đơn của khách
alter table bh_invoice_items add column if not exists note text not null default '';
alter table bh_customers add column if not exists invoice_info jsonb not null default '{}';

-- Giá bán gần nhất của 1 mặt hàng (cho khách đang chọn và cho mọi khách). Cần quyền xem lịch sử cũ.
create or replace function bh_last_prices(p_product bigint, p_customer bigint default null) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  perform bh_need(null);
  if not bh_can('lichsu') then return jsonb_build_object('denied', true); end if;
  select jsonb_build_object(
    'any', (select jsonb_build_object('price', it.price - it.discount, 'qty', it.qty, 'unit', it.unit, 'code', i.code, 'at', i.created_at, 'who', i.customer_name)
            from bh_invoice_items it join bh_invoices i on i.id = it.invoice_id where it.product_id = p_product and not it.gift and i.status = 'done' order by i.created_at desc limit 1),
    'cust', case when p_customer is null then null else (select jsonb_build_object('price', it.price - it.discount, 'qty', it.qty, 'unit', it.unit, 'code', i.code, 'at', i.created_at)
            from bh_invoice_items it join bh_invoices i on i.id = it.invoice_id where it.product_id = p_product and i.customer_id = p_customer and not it.gift and i.status = 'done' order by i.created_at desc limit 1) end,
    'recent', (select coalesce(jsonb_agg(x), '[]') from (select it.price - it.discount price, it.qty, it.unit, i.code, i.created_at at, i.customer_name who
            from bh_invoice_items it join bh_invoices i on i.id = it.invoice_id where it.product_id = p_product and not it.gift and i.status = 'done' order by i.created_at desc limit 5) x)) into r;
  return r;
end $$;
revoke all on function bh_last_prices(bigint, bigint) from public, anon;
grant execute on function bh_last_prices(bigint, bigint) to authenticated, service_role;

-- Bán hàng: lưu ghi chú từng dòng hàng
CREATE OR REPLACE FUNCTION public.bh_checkout(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  if coalesce(p ->> 'client_ref', '') <> '' then
    select * into inv from bh_invoices where client_ref = p ->> 'client_ref';
    if found then return jsonb_build_object('id', inv.id, 'code', inv.code, 'total', inv.total, 'cod', inv.cod, 'points', inv.points_earned, 'dup', true); end if;
  end if;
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
    insert into bh_invoice_items (invoice_id, product_id, code, name, unit, qty, price, discount, cost, rate, unit_id, note, promo_id)
    values (inv.id, pr.id, pr.code, pr.name, v_unit, q, v_price, v_disc, round(v_unitcost * v_rate), v_rate, un.id, left(coalesce(it ->> 'note', ''), 300),
            case when promo_line > 0 and v_disc = promo_line then (select (l ->> 'promo_id')::bigint from jsonb_array_elements(ev -> 'lines') l where (l ->> 'i')::int = i) end);
    v_sub := v_sub + round((v_price - v_disc) * q);
    v_cost := v_cost + round(v_unitcost * v_rate * q);
    perform bh_stock(pr.id, -q * v_rate, 'ban', inv.code, me.username);
    perform bh_serial_sell(pr.id, it, q * v_rate, inv.id, inv.code);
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
    v_earn := floor((v_tot - v_ship) / (lc ->> 'earn_per')::numeric * coalesce((bh_tier_of(cust.id) ->> 'mult')::numeric, 1));
    perform bh_points_add(cust.id, v_earn, inv.code, 'Tích điểm', me.username);
  end if;
  update bh_invoices set subtotal = v_sub, discount = v_promo_inv + v_manual + v_vdisc + v_pdisc, total = v_tot, paid = v_dep + v_paid, cost_total = v_cost, cod = v_cod,
    promo_discount = v_promo_inv, voucher_code = coalesce(upper(btrim(p ->> 'voucher')), ''), voucher_discount = v_vdisc, points_used = v_pts, points_discount = v_pdisc, points_earned = v_earn,
    surcharge = v_sur, surcharges = v_surs, payments = v_pays, promos = coalesce(ev -> 'applied', '[]'), method = v_method where id = inv.id;
  if cust.id is not null then
    update bh_customers set debt = debt + (v_tot - v_dep - v_paid - v_cod), total_spent = total_spent + v_tot, total_gross = total_gross + v_tot, last_tx_at = now() where id = cust.id;
    if cust.debt_limit is not null and (v_tot - v_dep - v_paid - v_cod) > 0 and (select debt from bh_customers where id = cust.id) > cust.debt_limit then
      raise exception 'Khách "%" vượt hạn mức nợ % (nợ sau hóa đơn này: %). Hãy thu thêm tiền hoặc tăng hạn mức.', cust.name,
        to_char(cust.debt_limit, 'FM999,999,999,999'), to_char((select debt from bh_customers where id = cust.id), 'FM999,999,999,999');
    end if;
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
  update bh_invoices set client_ref = left(nullif(p ->> 'client_ref', ''), 64) where id = inv.id;
  return jsonb_build_object('id', inv.id, 'code', inv.code, 'total', v_tot, 'cod', v_cod, 'points', v_earn);
end $function$;

-- Giá bán gần nhất: thêm 5 lần gần nhất bán cho khách đang chọn
create or replace function bh_last_prices(p_product bigint, p_customer bigint default null) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  perform bh_need(null);
  if not bh_can('lichsu') then return jsonb_build_object('denied', true); end if;
  select jsonb_build_object(
    'recent', (select coalesce(jsonb_agg(x), '[]') from (select it.price - it.discount price, it.qty, it.unit, i.code, i.created_at at, i.customer_name who
            from bh_invoice_items it join bh_invoices i on i.id = it.invoice_id where it.product_id = p_product and not it.gift and i.status = 'done' order by i.created_at desc limit 5) x),
    'recent_cust', case when p_customer is null then '[]'::jsonb else (select coalesce(jsonb_agg(x), '[]') from (select it.price - it.discount price, it.qty, it.unit, i.code, i.created_at at, i.customer_name who
            from bh_invoice_items it join bh_invoices i on i.id = it.invoice_id where it.product_id = p_product and i.customer_id = p_customer and not it.gift and i.status = 'done' order by i.created_at desc limit 5) x) end) into r;
  return r;
end $$;
