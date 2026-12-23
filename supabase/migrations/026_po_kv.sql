-- 026: Đặt hàng nhập giống KiotViet: nhập một phần, giảm giá, lịch sử nhập hàng
alter table bh_purchase_orders add column if not exists subtotal bigint not null default 0;
alter table bh_purchase_orders add column if not exists discount bigint not null default 0;
alter table bh_purchase_orders drop constraint if exists bh_purchase_orders_status_check;
alter table bh_purchase_orders add constraint bh_purchase_orders_status_check check (status in ('tam', 'da_dat', 'nhap_mot_phan', 'hoan_thanh', 'huy'));

-- Tính lại trạng thái phiếu đặt hàng nhập theo số đã nhập (các phiếu nhập chưa hủy)
create or replace function bh_po_refresh(p_po bigint) returns void
language plpgsql security definer set search_path = public as $$
declare po bh_purchase_orders; need numeric := 0; got numeric := 0; it jsonb; r numeric; codes text;
begin
  select * into po from bh_purchase_orders where id = p_po for update;
  if not found or po.status = 'huy' then return; end if;
  for it in select * from jsonb_array_elements(coalesce(po.items, '[]')) loop
    select coalesce(sum(pi.qty), 0) into r from bh_purchase_items pi join bh_purchases pu on pu.id = pi.purchase_id
      where pu.po_id = p_po and pu.status = 'done' and pi.product_id = (it ->> 'product_id')::bigint;
    need := need + coalesce((it ->> 'qty')::numeric, 0);
    got := got + least(r, coalesce((it ->> 'qty')::numeric, 0));
  end loop;
  select string_agg(code, ', ' order by created_at) into codes from bh_purchases where po_id = p_po and status = 'done';
  update bh_purchase_orders set purchase_code = coalesce(codes, ''),
    status = case when got <= 0 then case when po.status in ('hoan_thanh', 'nhap_mot_phan') then 'da_dat' else po.status end
                  when got >= need then 'hoan_thanh' else 'nhap_mot_phan' end
  where id = p_po;
end $$;

create or replace function bh_purchase(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me bh_staff; it jsonb; pr bh_products; sup bh_suppliers; pu bh_purchases; q numeric; c bigint; dc bigint; pz bigint; sub bigint := 0; d bigint; tot bigint; pd bigint; dr bh_drafts;
begin
  me := bh_need('nhap');
  if jsonb_array_length(coalesce(p -> 'items', '[]')) = 0 then raise exception 'Chưa có hàng trong phiếu nhập'; end if;
  if nullif(p ->> 'draft_id', '') is not null then
    select * into dr from bh_drafts where id = (p ->> 'draft_id')::bigint and kind = 'nhap' for update;
    if not found then raise exception 'Phiếu tạm không còn (có thể đã được hoàn thành)'; end if;
  end if;
  if nullif(p ->> 'supplier_id', '') is not null then
    select * into sup from bh_suppliers where id = (p ->> 'supplier_id')::bigint for update;
    if not found then raise exception 'Không tìm thấy nhà cung cấp'; end if;
  end if;
  insert into bh_purchases (code, staff, supplier_id, supplier_name, method, note)
  values (coalesce(dr.code, bh_code('PN')), me.username, sup.id, coalesce(sup.name, 'Nhà cung cấp lẻ'), coalesce(nullif(p ->> 'method',''), 'tien_mat'), left(coalesce(p ->> 'note',''), 500))
  returning * into pu;
  for it in select * from jsonb_array_elements(p -> 'items') loop
    select * into pr from bh_products where id = (it ->> 'product_id')::bigint for update;
    if not found then raise exception 'Có hàng không còn trong danh sách, hãy tải lại trang'; end if;
    q := (it ->> 'qty')::numeric;
    if q is null or q <= 0 then raise exception 'Số lượng "%" phải lớn hơn 0', pr.name; end if;
    -- price = đơn giá, discount = giảm giá mỗi đơn vị; cost = giá nhập thực = đơn giá - giảm giá
    pz := greatest(coalesce((it ->> 'price')::bigint, (it ->> 'cost')::bigint, pr.cost), 0);
    dc := least(greatest(coalesce((it ->> 'discount')::bigint, 0), 0), pz);
    c := case when it ? 'price' then pz - dc else greatest(coalesce((it ->> 'cost')::bigint, pr.cost), 0) end;
    if not (it ? 'price') then pz := c; dc := 0; end if;
    insert into bh_purchase_items (purchase_id, product_id, code, name, unit, qty, cost, price, discount, note)
    values (pu.id, pr.id, pr.code, pr.name, pr.unit, q, c, pz, dc, left(coalesce(it ->> 'note', ''), 300));
    sub := sub + round(c * q);
    update bh_products set cost = case when stock > 0 then round((stock * cost + q * c) / (stock + q)) else c end where id = pr.id;
    perform set_config('bh.lot', coalesce((it -> 'lot')::text, ''), true);
    perform bh_move(pr.id, q, 'nhap', pu.code, me.username);
    perform set_config('bh.lot', '', true);
    perform bh_serial_in(pr.id, it, q, pu.code);
  end loop;
  d := least(greatest(coalesce((p ->> 'discount')::bigint, 0), 0), sub);
  tot := sub - d;
  pd := least(greatest(coalesce((p ->> 'paid')::bigint, tot), 0), tot);
  if pd < tot and sup.id is null then raise exception 'Chọn nhà cung cấp để ghi nợ phần chưa trả'; end if;
  update bh_purchases set subtotal = sub, discount = d, total = tot, paid = pd where id = pu.id;
  if sup.id is not null then update bh_suppliers set debt = debt + (tot - pd), total_bought = total_bought + tot where id = sup.id; end if;
  if pd > 0 then
    insert into bh_cash (code, staff, kind, method, amount, category, partner_type, partner_id, partner_name, ref, auto)
    values (bh_code('PC'), me.username, 'chi', pu.method, pd, 'Chi tiền nhập hàng', 'ncc', sup.id, pu.supplier_name, pu.code, true);
  end if;
  if nullif(p ->> 'po_id', '') is not null then update bh_purchases set po_id = (p ->> 'po_id')::bigint where id = pu.id; perform bh_po_refresh((p ->> 'po_id')::bigint); end if;
  if dr.id is not null then delete from bh_drafts where id = dr.id; end if;
  return jsonb_build_object('id', pu.id, 'code', pu.code, 'total', tot);
end $$;


create or replace function bh_cancel_purchase(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare me bh_staff; pu bh_purchases; r record;
begin
  me := bh_need('nhap');
  select * into pu from bh_purchases where id = p_id for update;
  if not found then raise exception 'Không tìm thấy phiếu nhập'; end if;
  if pu.status <> 'done' then raise exception 'Phiếu đã hủy rồi'; end if;
  for r in select * from bh_purchase_items where purchase_id = p_id and product_id is not null loop
    perform bh_move(r.product_id, -r.qty, 'huy_nhap', pu.code, me.username);
  end loop;
  if pu.supplier_id is not null then update bh_suppliers set debt = debt - (pu.total - pu.paid), total_bought = total_bought - pu.total where id = pu.supplier_id; end if;
  update bh_cash set status = 'cancelled' where ref = pu.code and auto;
  update bh_purchases set status = 'cancelled' where id = p_id;
  if pu.po_id is not null then perform bh_po_refresh(pu.po_id); end if;
end $$;
