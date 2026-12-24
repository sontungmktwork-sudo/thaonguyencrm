-- 027: Xuất hủy & Sổ quỹ giống KiotViet
--  * Phiếu tạm cho xuất hủy / xuất dùng nội bộ, ghi chú từng dòng
--  * Phiếu thu/chi: chọn đúng đối tượng (khách, NCC, nhân viên...), chọn thời gian (chủ/quản lý), sửa phiếu
--  * Hủy phiếu chi tiền nhập hàng ở sổ quỹ: trả lại công nợ NCC và số đã trả của phiếu nhập

alter table bh_drafts drop constraint if exists bh_drafts_kind_check;
alter table bh_drafts add constraint bh_drafts_kind_check check (kind in ('nhap', 'kiem', 'huy', 'noibo'));

create or replace function bh_draft_perm(k text) returns text language sql immutable as $$
  select case k when 'nhap' then 'nhap' when 'kiem' then 'kiemkho' else 'xuathuy' end $$;

create or replace function bh_draft_save(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me bh_staff; d bh_drafts; k text := p ->> 'kind';
begin
  if k not in ('nhap', 'kiem', 'huy', 'noibo') then raise exception 'Loại phiếu không hợp lệ'; end if;
  me := bh_need(bh_draft_perm(k));
  if jsonb_array_length(coalesce(p -> 'data' -> 'items', '[]')) = 0 then raise exception 'Chưa có hàng trong phiếu'; end if;
  if nullif(p ->> 'id', '') is not null then
    update bh_drafts set data = coalesce(p -> 'data', '{}'), summary = coalesce(p -> 'summary', '{}'), updated_at = now()
    where id = (p ->> 'id')::bigint and kind = k returning * into d;
    if not found then raise exception 'Phiếu tạm không còn (có thể đã hoàn thành hoặc bị xóa)'; end if;
  else
    insert into bh_drafts (kind, code, staff, data, summary)
    values (k, bh_code(case k when 'nhap' then 'PN' when 'kiem' then 'KK' when 'noibo' then 'XNB' else 'XH' end), me.username, coalesce(p -> 'data', '{}'), coalesce(p -> 'summary', '{}'))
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
  perform bh_need(bh_draft_perm(d.kind));
  delete from bh_drafts where id = p_id;
end $$;

create or replace function bh_writeoff(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me bh_staff; it jsonb; pr bh_products; q numeric; v_tot bigint := 0; arr jsonb := '[]'; v_code text; v_kind text := case when p ->> 'kind' = 'noibo' then 'noibo' else 'huy' end; dr bh_drafts;
begin
  me := bh_need('xuathuy');
  if nullif(p ->> 'draft_id', '') is not null then
    select * into dr from bh_drafts where id = (p ->> 'draft_id')::bigint and kind = v_kind for update;
    if not found then raise exception 'Phiếu tạm không còn (có thể đã được hoàn thành)'; end if;
  end if;
  v_code := coalesce(dr.code, bh_code(case v_kind when 'noibo' then 'XNB' else 'XH' end));
  for it in select * from jsonb_array_elements(coalesce(p -> 'items','[]')) loop
    select * into pr from bh_products where id = (it ->> 'product_id')::bigint for update;
    if not found then continue; end if;
    q := (it ->> 'qty')::numeric; if q is null or q <= 0 then continue; end if;
    perform bh_move(pr.id, -q, case v_kind when 'noibo' then 'xuat_noibo' else 'xuat_huy' end, v_code, me.username, coalesce(p ->> 'reason',''));
    arr := arr || jsonb_build_object('product_id', pr.id, 'code', pr.code, 'name', pr.name, 'unit', pr.unit, 'qty', q, 'cost', pr.cost, 'note', left(coalesce(it ->> 'note', ''), 300));
    v_tot := v_tot + round(pr.cost * q);
  end loop;
  if jsonb_array_length(arr) = 0 then raise exception 'Chưa có hàng trong phiếu'; end if;
  insert into bh_writeoffs (code, staff, items, total_cost, reason, note, kind) values (v_code, me.username, arr, v_tot, left(coalesce(p ->> 'reason',''), 200), left(coalesce(p ->> 'note',''), 500), v_kind);
  if dr.id is not null then delete from bh_drafts where id = dr.id; end if;
  return jsonb_build_object('code', v_code, 'total', v_tot);
end $$;

-- Thời gian lập phiếu: chỉ chủ/quản lý được chọn lùi ngày, không được chọn ngày tương lai
create or replace function bh_cash_time(me bh_staff, v text) returns timestamptz
language plpgsql stable as $$
declare t timestamptz;
begin
  if nullif(v, '') is null then return now(); end if;
  if me.role not in ('owner', 'admin') then raise exception 'Chỉ chủ cửa hàng hoặc quản lý được chọn thời gian lập phiếu'; end if;
  t := v::timestamptz;
  if t > now() + interval '5 minutes' then raise exception 'Không chọn thời gian trong tương lai'; end if;
  return t;
end $$;

create or replace function bh_cash_add(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me bh_staff; amt bigint := (p ->> 'amount')::bigint; k text := p ->> 'kind'; v_code text; pt text := coalesce(nullif(p ->> 'partner_type',''), 'khac');
begin
  me := bh_need('quy');
  if k not in ('thu','chi') then raise exception 'Chọn phiếu thu hoặc phiếu chi'; end if;
  if amt is null or amt <= 0 then raise exception 'Số tiền phải lớn hơn 0'; end if;
  v_code := bh_code(case k when 'thu' then 'PT' else 'PC' end);
  insert into bh_cash (code, created_at, staff, kind, method, amount, category, partner_type, partner_id, partner_name, note, accounting)
  values (v_code, bh_cash_time(me, p ->> 'created_at'), me.username, k, coalesce(nullif(p ->> 'method',''), 'tien_mat'), amt, coalesce(nullif(btrim(p ->> 'category'),''), 'Khác'),
    pt, case when pt in ('kh','ncc','dtgh') then nullif(p ->> 'partner_id','')::bigint end, left(coalesce(p ->> 'partner_name',''), 200), left(coalesce(p ->> 'note',''), 500), coalesce((p ->> 'accounting')::boolean, true));
  return jsonb_build_object('code', v_code);
end $$;

-- Sửa phiếu thu/chi lập tay (phiếu tự động chỉ sửa được ghi chú)
create or replace function bh_cash_update(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare me bh_staff; c bh_cash; pt text;
begin
  me := bh_need('quy');
  select * into c from bh_cash where id = (p ->> 'id')::bigint for update;
  if not found then raise exception 'Không tìm thấy phiếu'; end if;
  if c.status <> 'done' then raise exception 'Phiếu đã hủy, không sửa được'; end if;
  if c.auto then
    update bh_cash set note = left(coalesce(p ->> 'note', ''), 500) where id = c.id;
    return;
  end if;
  pt := coalesce(nullif(p ->> 'partner_type',''), c.partner_type);
  update bh_cash set note = left(coalesce(p ->> 'note', ''), 500),
    category = coalesce(nullif(btrim(p ->> 'category'), ''), c.category),
    method = coalesce(nullif(p ->> 'method', ''), c.method),
    partner_type = pt, partner_id = case when pt in ('kh','ncc','dtgh') then nullif(p ->> 'partner_id','')::bigint end,
    partner_name = left(coalesce(p ->> 'partner_name', c.partner_name), 200),
    accounting = coalesce((p ->> 'accounting')::boolean, c.accounting),
    created_at = case when nullif(p ->> 'created_at', '') is null then c.created_at else bh_cash_time(me, p ->> 'created_at') end
  where id = c.id;
end $$;
grant execute on function bh_cash_update(jsonb) to authenticated;

create or replace function bh_cash_cancel(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare me bh_staff; c bh_cash; pu bh_purchases;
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
  elsif c.auto and c.category = 'Chi tiền nhập hàng' then
    select * into pu from bh_purchases where code = c.ref for update;
    if not found or pu.status <> 'done' then raise exception 'Phiếu nhập % không còn hiệu lực', c.ref; end if;
    update bh_purchases set paid = greatest(paid - c.amount, 0) where id = pu.id;
    if pu.supplier_id is not null then update bh_suppliers set debt = debt + c.amount where id = pu.supplier_id; end if;
  elsif c.auto then raise exception 'Phiếu này tạo tự động từ % – hãy hủy chứng từ đó', c.ref; end if;
  update bh_cash set status = 'cancelled' where id = p_id;
end $$;
