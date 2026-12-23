-- Đợt 6: trả hàng nhanh (không cần hóa đơn), nợ cũ trước 1 chứng từ (để in), quyền xem lịch sử cũ

-- 1) Trả nhanh: khách mang hàng trả mà không cần tìm hóa đơn. p = {customer_id, items:[{product_id, qty, price}], refund, method, note, sale:{items:[...]}}
--    Có "sale" = đổi hàng: trả rồi bán hàng mới, khách trả thêm (hoặc nhận lại) phần chênh.
create or replace function bh_quick_return(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare me bh_staff; it jsonb; pr bh_products; q numeric; pz bigint; tot bigint := 0; cst bigint := 0; rf bigint; arr jsonb := '[]'; v_code text; cu bh_customers; c jsonb; has_sale boolean;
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
  rf := case when has_sale or cu.id is null then tot else least(greatest(coalesce((p ->> 'refund')::bigint, tot), 0), tot) end;
  insert into bh_returns (code, staff, invoice_id, invoice_code, customer_id, customer_name, total, refund, method, cost_total, items, note)
  values (v_code, me.username, null, '', cu.id, coalesce(cu.name, 'Khách lẻ'), tot, rf, coalesce(nullif(p ->> 'method', ''), 'tien_mat'), cst, arr,
    left(btrim('Trả nhanh. ' || case when has_sale then 'Đổi hàng. ' else '' end || coalesce(p ->> 'note', '')), 500));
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
end $$;

-- 2) Nợ của khách / NCC ngay trước 1 thời điểm (in "Nợ cũ" trên hóa đơn, phiếu nhập)
create or replace function bh_debt_before(p_type text, p_id bigint, p_at timestamptz) returns bigint language plpgsql stable security definer set search_path = public as $$
declare cur bigint; after_ bigint;
begin
  perform bh_need(null);
  if p_type = 'kh' then select debt into cur from bh_customers where id = p_id; else select debt into cur from bh_suppliers where id = p_id; end if;
  if cur is null then return 0; end if;
  select coalesce(sum(delta), 0) into after_ from bh_debt_moves(p_type, p_id) where t >= p_at;
  return cur - after_;
end $$;

-- 3) Nhân viên không có quyền "Xem lịch sử cũ" chỉ thấy hóa đơn / phiếu trả hàng trong hôm nay
create or replace function bh_today_start() returns timestamptz language sql stable as $$
  select (date_trunc('day', now() at time zone 'Asia/Ho_Chi_Minh')) at time zone 'Asia/Ho_Chi_Minh'
$$;
drop policy if exists bh_read on bh_invoices;
create policy bh_read on bh_invoices for select to authenticated using (bh_staff_ok() and (bh_can('lichsu') or created_at >= bh_today_start()));
drop policy if exists bh_read on bh_invoice_items;
create policy bh_read on bh_invoice_items for select to authenticated using (bh_staff_ok() and (bh_can('lichsu') or exists (select 1 from bh_invoices i where i.id = invoice_id and i.created_at >= bh_today_start())));
drop policy if exists bh_read on bh_returns;
create policy bh_read on bh_returns for select to authenticated using (bh_staff_ok() and (bh_can('lichsu') or created_at >= bh_today_start()));

revoke all on function bh_quick_return(jsonb), bh_debt_before(text, bigint, timestamptz) from public, anon;
grant execute on function bh_quick_return(jsonb), bh_debt_before(text, bigint, timestamptz) to authenticated, service_role;

-- 4) Báo cáo giao dịch có giá vốn từng đơn (báo cáo lợi nhuận tách theo đơn)
create or replace function bh_report_tx(p_from date, p_to date) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare tz text := 'Asia/Ho_Chi_Minh'; t0 timestamptz := p_from::timestamp at time zone tz; t1 timestamptz := (p_to + 1)::timestamp at time zone tz; gv boolean := bh_can('gia_von');
begin
  if not bh_can('baocao') then raise exception 'Bạn không có quyền xem báo cáo'; end if;
  return coalesce((select jsonb_agg(x order by x.t) from (
    select 'ban' k, i.code, i.created_at t, i.staff, i.customer_name who, i.method,
      (select sum(qty) from bh_invoice_items where invoice_id = i.id) qty, i.subtotal - i.discount rev, i.ship_fee other, i.total, i.paid,
      case when gv then (select coalesce(sum(round(cost * qty)), 0) from bh_invoice_items where invoice_id = i.id) end cost
    from bh_v_invoices i where i.status = 'done' and i.created_at >= t0 and i.created_at < t1
    union all
    select 'tra', r.code, r.created_at, r.staff, r.customer_name, r.method, (select sum((e ->> 'qty')::numeric) from jsonb_array_elements(r.items) e), -r.total, 0, -r.total, -r.refund,
      case when gv then -r.cost_total end
    from bh_v_returns r where r.created_at >= t0 and r.created_at < t1) x), '[]');
end $$;
