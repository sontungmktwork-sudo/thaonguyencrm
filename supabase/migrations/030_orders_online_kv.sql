-- 030: Đơn hàng & Bán online giống KiotViet
--  * Thu thêm tiền cọc cho phiếu đặt hàng
--  * Website: đơn tối thiểu, phí giao hàng, miễn phí giao từ X đồng
--  * Hàng hóa: bật/tắt bán trên website cho nhiều hàng

create or replace function bh_order_pay(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me bh_staff; o bh_orders; a bigint := (p ->> 'amount')::bigint; v_code text;
begin
  me := bh_need('dathang');
  select * into o from bh_orders where id = (p ->> 'id')::bigint for update;
  if not found then raise exception 'Không tìm thấy phiếu đặt hàng'; end if;
  if o.status not in ('tam', 'xac_nhan') then raise exception 'Phiếu đã xử lý, không thu thêm được'; end if;
  if a is null or a <= 0 then raise exception 'Số tiền phải lớn hơn 0'; end if;
  if a > o.total - o.deposit then raise exception 'Số tiền lớn hơn số khách còn phải trả (%)', o.total - o.deposit; end if;
  update bh_orders set deposit = deposit + a where id = o.id;
  v_code := bh_code('PT');
  insert into bh_cash (code, staff, kind, method, amount, category, partner_type, partner_id, partner_name, ref, auto, note, branch_id)
  values (v_code, me.username, 'thu', coalesce(nullif(p ->> 'method', ''), 'tien_mat'), a, 'Thu tiền cọc đặt hàng', 'kh', o.customer_id, o.customer_name, o.code, true, left(coalesce(p ->> 'note', ''), 300), o.branch_id);
  return jsonb_build_object('code', v_code);
end $$;
grant execute on function bh_order_pay(jsonb) to authenticated;

create or replace function bh_products_bulk(p jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare me bh_staff; n int; ids bigint[] := array(select (x)::bigint from jsonb_array_elements_text(coalesce(p -> 'ids', '[]')) x);
begin
  me := bh_need('hang');
  if coalesce(array_length(ids, 1), 0) = 0 then raise exception 'Chưa chọn hàng hóa'; end if;
  if p ? 'category_id' then
    if nullif(p ->> 'category_id', '') is not null and not exists (select 1 from bh_categories where id = (p ->> 'category_id')::bigint) then raise exception 'Không tìm thấy nhóm hàng'; end if;
    update bh_products set category_id = nullif(p ->> 'category_id', '')::bigint, updated_at = now() where id = any(ids);
  elsif p ? 'location' then
    update bh_products set location = left(coalesce(p ->> 'location', ''), 100), updated_at = now() where id = any(ids);
  elsif p ? 'online' then
    update bh_products set online = coalesce((p ->> 'online')::boolean, false), updated_at = now() where id = any(ids);
  else raise exception 'Chưa chọn nội dung cập nhật'; end if;
  get diagnostics n = row_count;
  return n;
end $$;

CREATE OR REPLACE FUNCTION public.bh_public_order(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_min bigint; v_ship bigint; v_free bigint; it jsonb; pr bh_products; o bh_orders; cust bh_customers; v_sub bigint := 0; n int := 0; ph text := regexp_replace(coalesce(p ->> 'phone', ''), '[^0-9+]', '', 'g');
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
  -- thiết lập website: đơn tối thiểu, phí giao hàng, miễn phí giao từ
  select coalesce((value ->> 'min_total')::bigint, 0), coalesce((value ->> 'ship_fee')::bigint, 0), coalesce((value ->> 'free_from')::bigint, 0) into v_min, v_ship, v_free from bh_settings where key = 'online';
  if coalesce(v_min, 0) > 0 and v_sub < v_min then raise exception 'Đơn tối thiểu % đ', to_char(v_min, 'FM999,999,999,999'); end if;
  v_ship := coalesce(v_ship, 0); if coalesce(v_free, 0) > 0 and v_sub >= v_free then v_ship := 0; end if;
  update bh_orders set subtotal = v_sub, ship_fee = v_ship, total = v_sub + v_ship, delivery = jsonb_set(coalesce(delivery, '{}'), '{ship_fee}', to_jsonb(v_ship)) where id = o.id;
  return jsonb_build_object('code', o.code, 'total', v_sub + v_ship, 'ship_fee', v_ship);
end $function$;
