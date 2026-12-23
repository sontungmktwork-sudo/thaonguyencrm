-- Trả hàng giống KiotViet: phí trả hàng (cửa hàng giữ lại, trừ vào tiền trả khách)
alter table bh_returns add column if not exists fee bigint not null default 0;

CREATE OR REPLACE FUNCTION public.bh_return(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_fee bigint := 0; me bh_staff; inv bh_invoices; it jsonb; li bh_invoice_items; q numeric; val numeric := 0; cst bigint := 0; tot bigint; rf bigint; arr jsonb := '[]'; v_code text; base numeric;
begin
  me := bh_need('tra');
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
    perform set_config('bh.lotref', inv.code, true);
    if li.product_id is not null then perform bh_stock(li.product_id, q * li.rate, 'tra', v_code, me.username); end if;
    perform set_config('bh.lotref', '', true);
    perform bh_serial_back(li.id, it, q * li.rate);
    arr := arr || jsonb_build_object('name', li.name, 'unit', li.unit, 'qty', q, 'price', li.price - li.discount);
  end loop;
  if jsonb_array_length(arr) = 0 then raise exception 'Chưa chọn hàng trả'; end if;
  base := inv.total - inv.ship_fee - inv.surcharge;
  tot := round(case when inv.subtotal > 0 then val * base / inv.subtotal else val end);
  tot := least(tot, inv.total - inv.returned);
  v_fee := least(greatest(coalesce((p ->> 'fee')::bigint, 0), 0), tot); tot := tot - v_fee;   -- phí trả hàng: cửa hàng giữ lại
  rf := least(greatest(coalesce((p ->> 'refund')::bigint, tot), 0), tot);
  if inv.customer_id is null then rf := tot; end if;
  insert into bh_returns (code, staff, invoice_id, invoice_code, customer_id, customer_name, total, refund, method, cost_total, items, note)
  values (v_code, me.username, inv.id, inv.code, inv.customer_id, inv.customer_name, tot, rf, coalesce(nullif(p ->> 'method',''), 'tien_mat'), cst, arr, left(coalesce(p ->> 'note',''), 500));
  update bh_returns set fee = v_fee where code = v_code;
  update bh_invoices set returned = returned + tot + v_fee where id = inv.id;
  if inv.customer_id is not null then
    update bh_customers set debt = debt - (tot - rf), total_spent = total_spent - tot, last_tx_at = now() where id = inv.customer_id;
    if inv.points_earned > 0 and base > 0 then perform bh_points_add(inv.customer_id, -floor(inv.points_earned * tot / base), v_code, 'Trả hàng', me.username); end if;
  end if;
  if rf > 0 then
    insert into bh_cash (code, staff, kind, method, amount, category, partner_type, partner_id, partner_name, ref, auto, accounting)
    values (bh_code('PC'), me.username, 'chi', coalesce(nullif(p ->> 'method',''), 'tien_mat'), rf, 'Trả tiền khách trả hàng', 'kh', inv.customer_id, inv.customer_name, v_code, true, false);
  end if;
  return jsonb_build_object('code', v_code, 'total', tot, 'refund', rf);
end $function$;

CREATE OR REPLACE FUNCTION public.bh_quick_return(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_fee bigint := 0; me bh_staff; it jsonb; pr bh_products; q numeric; pz bigint; tot bigint := 0; cst bigint := 0; rf bigint; arr jsonb := '[]'; v_code text; cu bh_customers; c jsonb; has_sale boolean;
begin
  me := bh_need('tra');
  has_sale := jsonb_array_length(coalesce(p -> 'sale' -> 'items', '[]')) > 0;
  if has_sale then perform bh_need('ban'); end if;
  if nullif(p ->> 'customer_id', '') is not null then
    select * into cu from bh_customers where id = (p ->> 'customer_id')::bigint for update;
    if not found then raise exception 'Không tìm thấy khách hàng'; end if;
  end if;
  v_code := bh_code('TH');
  for it in select * from jsonb_array_elements(coalesce(p -> 'items', '[]')) loop
    select * into pr from bh_products where id = (it ->> 'product_id')::bigint;
    if not found then continue; end if;
    q := coalesce((it ->> 'qty')::numeric, 0); if q <= 0 then continue; end if;
    if pr.track_serial then raise exception '"%" có Serial/IMEI: hãy trả theo hóa đơn để chọn đúng mã', pr.name; end if;
    pz := greatest(coalesce((it ->> 'price')::bigint, pr.price), 0);
    tot := tot + round(pz * q); cst := cst + round(pr.cost * q);
    perform bh_stock(pr.id, q, 'tra', v_code, me.username);
    arr := arr || jsonb_build_object('product_id', pr.id, 'code', pr.code, 'name', pr.name, 'unit', pr.unit, 'qty', q, 'price', pz);
  end loop;
  if jsonb_array_length(arr) = 0 then raise exception 'Chưa chọn hàng trả'; end if;
  v_fee := least(greatest(coalesce((p ->> 'fee')::bigint, 0), 0), tot); tot := tot - v_fee;
  rf := case when has_sale or cu.id is null then tot else least(greatest(coalesce((p ->> 'refund')::bigint, tot), 0), tot) end;
  insert into bh_returns (code, staff, invoice_id, invoice_code, customer_id, customer_name, total, refund, method, cost_total, items, note)
  values (v_code, me.username, null, '', cu.id, coalesce(cu.name, 'Khách lẻ'), tot, rf, coalesce(nullif(p ->> 'method', ''), 'tien_mat'), cst, arr,
    left(btrim('Trả nhanh. ' || case when has_sale then 'Đổi hàng. ' else '' end || coalesce(p ->> 'note', '')), 500));
  update bh_returns set fee = v_fee where code = v_code;
  if cu.id is not null then update bh_customers set debt = debt - (tot - rf), total_spent = total_spent - tot, last_tx_at = now() where id = cu.id; end if;
  if rf > 0 then
    insert into bh_cash (code, staff, kind, method, amount, category, partner_type, partner_id, partner_name, ref, auto, accounting)
    values (bh_code('PC'), me.username, 'chi', coalesce(nullif(p ->> 'method', ''), 'tien_mat'), rf, 'Trả tiền khách trả hàng', 'kh', cu.id, coalesce(cu.name, 'Khách lẻ'), v_code, true, false);
  end if;
  if not has_sale then return jsonb_build_object('code', v_code, 'total', tot, 'refund', rf); end if;
  c := bh_checkout((p -> 'sale') - 'payments' - 'paid' - 'order_id' - 'delivery' || jsonb_build_object('customer_id', cu.id, 'method', coalesce(nullif(p ->> 'method', ''), 'tien_mat'),
    'note', btrim('Đổi hàng (trả nhanh ' || v_code || '). ' || coalesce(p -> 'sale' ->> 'note', ''))));
  update bh_returns set note = btrim(note || ' Đổi sang ' || (c ->> 'code')) where code = v_code;
  return jsonb_build_object('return', jsonb_build_object('code', v_code, 'total', tot, 'refund', rf), 'sale', c, 'net', (c ->> 'total')::bigint - rf);
end $function$;
