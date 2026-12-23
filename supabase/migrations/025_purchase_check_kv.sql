-- 025: Nhập hàng & Kiểm kho giống KiotViet
--  * Phiếu tạm (lưu tạm) cho nhập hàng và kiểm kho
--  * Nhập hàng: giảm giá từng dòng, ghi chú dòng, thanh toán thêm cho phiếu nhập
--  * Kiểm kho: hủy phiếu đã cân bằng (trả tồn kho về như cũ)

create table if not exists bh_drafts (
  id bigserial primary key,
  kind text not null check (kind in ('nhap', 'kiem')),
  code text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  staff text,
  branch_id bigint default bh_cur_branch(),
  data jsonb not null default '{}',
  summary jsonb not null default '{}'
);
alter table bh_drafts enable row level security;
drop policy if exists bh_read on bh_drafts;
create policy bh_read on bh_drafts for select to authenticated using (bh_staff_ok());
grant select on bh_drafts to authenticated;
grant all on bh_drafts to service_role;
grant usage, select on sequence bh_drafts_id_seq to service_role;

create or replace function bh_draft_save(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me bh_staff; d bh_drafts; k text := p ->> 'kind';
begin
  if k not in ('nhap', 'kiem') then raise exception 'Loại phiếu không hợp lệ'; end if;
  me := bh_need(case k when 'nhap' then 'nhap' else 'kiemkho' end);
  if jsonb_array_length(coalesce(p -> 'data' -> 'items', '[]')) = 0 then raise exception 'Chưa có hàng trong phiếu'; end if;
  if nullif(p ->> 'id', '') is not null then
    update bh_drafts set data = coalesce(p -> 'data', '{}'), summary = coalesce(p -> 'summary', '{}'), updated_at = now()
    where id = (p ->> 'id')::bigint and kind = k returning * into d;
    if not found then raise exception 'Phiếu tạm không còn (có thể đã hoàn thành hoặc bị xóa)'; end if;
  else
    insert into bh_drafts (kind, code, staff, data, summary)
    values (k, bh_code(case k when 'nhap' then 'PN' else 'KK' end), me.username, coalesce(p -> 'data', '{}'), coalesce(p -> 'summary', '{}'))
    returning * into d;
  end if;
  return jsonb_build_object('id', d.id, 'code', d.code);
end $$;

create or replace function bh_draft_delete(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare d bh_drafts;
begin
  select * into d from bh_drafts where id = p_id;
  if not found then return; end if;
  perform bh_need(case d.kind when 'nhap' then 'nhap' else 'kiemkho' end);
  delete from bh_drafts where id = p_id;
end $$;
grant execute on function bh_draft_save(jsonb), bh_draft_delete(bigint) to authenticated;

-- ---------- Nhập hàng ----------
alter table bh_purchase_items add column if not exists price bigint;
alter table bh_purchase_items add column if not exists discount bigint not null default 0;
alter table bh_purchase_items add column if not exists note text not null default '';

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
  if nullif(p ->> 'po_id', '') is not null then update bh_purchase_orders set status = 'hoan_thanh', purchase_code = pu.code where id = (p ->> 'po_id')::bigint; update bh_purchases set po_id = (p ->> 'po_id')::bigint where id = pu.id; end if;
  if dr.id is not null then delete from bh_drafts where id = dr.id; end if;
  return jsonb_build_object('id', pu.id, 'code', pu.code, 'total', tot);
end $$;

-- Thanh toán thêm cho phiếu nhập còn nợ
create or replace function bh_purchase_pay(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me bh_staff; pu bh_purchases; a bigint; v_code text;
begin
  me := bh_need('nhap');
  select * into pu from bh_purchases where id = (p ->> 'id')::bigint for update;
  if not found then raise exception 'Không tìm thấy phiếu nhập'; end if;
  if pu.status <> 'done' then raise exception 'Phiếu đã hủy'; end if;
  a := coalesce((p ->> 'amount')::bigint, 0);
  if a <= 0 then raise exception 'Số tiền phải lớn hơn 0'; end if;
  if a > pu.total - pu.paid then raise exception 'Số tiền lớn hơn số còn nợ (%)', pu.total - pu.paid; end if;
  update bh_purchases set paid = paid + a where id = pu.id;
  if pu.supplier_id is not null then update bh_suppliers set debt = debt - a where id = pu.supplier_id; end if;
  v_code := bh_code('PC');
  insert into bh_cash (code, staff, kind, method, amount, category, partner_type, partner_id, partner_name, ref, auto, note, branch_id)
  values (v_code, me.username, 'chi', coalesce(nullif(p ->> 'method', ''), 'tien_mat'), a, 'Chi tiền nhập hàng', 'ncc', pu.supplier_id, pu.supplier_name, pu.code, true, left(coalesce(p ->> 'note', ''), 300), pu.branch_id);
  return jsonb_build_object('code', v_code);
end $$;
grant execute on function bh_purchase_pay(jsonb) to authenticated;

-- ---------- Kiểm kho ----------
alter table bh_checks add column if not exists status text not null default 'done';

create or replace function bh_stock_check(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me bh_staff; it jsonb; pr bh_products; a numeric; bs numeric; df numeric; arr jsonb := '[]'; dq numeric := 0; dv bigint := 0; v_code text; br bigint := bh_cur_branch(); dr bh_drafts;
begin
  me := bh_need('kiemkho');
  if nullif(p ->> 'draft_id', '') is not null then
    select * into dr from bh_drafts where id = (p ->> 'draft_id')::bigint and kind = 'kiem' for update;
    if not found then raise exception 'Phiếu tạm không còn (có thể đã được hoàn thành)'; end if;
  end if;
  v_code := coalesce(dr.code, bh_code('KK'));
  for it in select * from jsonb_array_elements(coalesce(p -> 'items','[]')) loop
    select * into pr from bh_products where id = (it ->> 'product_id')::bigint and track_stock for update;
    if not found then continue; end if;
    a := (it ->> 'actual')::numeric;
    if a is null or a < 0 then raise exception 'Số thực tế của "%" không hợp lệ', pr.name; end if;
    bs := coalesce((select stock from bh_branch_stock where branch_id = br and product_id = pr.id), 0);
    df := a - bs;
    arr := arr || jsonb_build_object('product_id', pr.id, 'code', pr.code, 'name', pr.name, 'unit', pr.unit, 'before', bs, 'actual', a, 'diff', df, 'cost', pr.cost);
    if df <> 0 then perform bh_move(pr.id, df, 'kiem', v_code, me.username, coalesce(p ->> 'note','')); end if;
    dq := dq + df; dv := dv + round(df * pr.cost);
  end loop;
  if jsonb_array_length(arr) = 0 then raise exception 'Chưa có hàng để kiểm'; end if;
  insert into bh_checks (code, staff, items, diff_qty, diff_value, note) values (v_code, me.username, arr, dq, dv, left(coalesce(p ->> 'note',''), 500));
  if dr.id is not null then delete from bh_drafts where id = dr.id; end if;
  return jsonb_build_object('code', v_code, 'diff_qty', dq, 'diff_value', dv);
end $$;

-- Hủy phiếu kiểm kho đã cân bằng: tồn kho trả lại như trước khi cân bằng (cộng/trừ ngược phần lệch)
create or replace function bh_cancel_check(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare me bh_staff; c bh_checks; it jsonb;
begin
  me := bh_need('kiemkho');
  select * into c from bh_checks where id = p_id for update;
  if not found then raise exception 'Không tìm thấy phiếu kiểm kho'; end if;
  if c.status <> 'done' then raise exception 'Phiếu đã hủy rồi'; end if;
  if c.branch_id is not null then perform set_config('bh.branch', c.branch_id::text, true); end if;
  for it in select * from jsonb_array_elements(c.items) loop
    if coalesce((it ->> 'diff')::numeric, 0) <> 0 then
      perform bh_move((it ->> 'product_id')::bigint, -(it ->> 'diff')::numeric, 'huy_kiem', c.code, me.username);
    end if;
  end loop;
  update bh_checks set status = 'cancelled' where id = p_id;
end $$;
grant execute on function bh_cancel_check(bigint) to authenticated;
