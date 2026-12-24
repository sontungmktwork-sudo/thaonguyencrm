-- 028: Khách hàng & Báo cáo giống KiotViet
--  * Điều chỉnh công nợ khách hàng / nhà cung cấp (có lịch sử trong sổ nợ)
--  * Sổ nợ NCC: tiền trả thêm cho phiếu nhập hiện đúng ngày trả (trước đây gộp vào ngày nhập)
--  * Báo cáo công nợ: nợ đầu kỳ, phát sinh tăng, phát sinh giảm, nợ cuối kỳ theo từng đối tác

create table if not exists bh_debt_adjusts (
  id bigserial primary key,
  code text not null,
  created_at timestamptz not null default now(),
  staff text,
  partner_type text not null check (partner_type in ('kh', 'ncc')),
  partner_id bigint not null,
  delta bigint not null,
  before_debt bigint not null default 0,
  note text not null default '',
  branch_id bigint default bh_cur_branch()
);
create index if not exists bh_debt_adjusts_p on bh_debt_adjusts (partner_type, partner_id);
alter table bh_debt_adjusts enable row level security;
drop policy if exists bh_read on bh_debt_adjusts;
create policy bh_read on bh_debt_adjusts for select to authenticated using (bh_staff_ok());
grant select on bh_debt_adjusts to authenticated;
grant all on bh_debt_adjusts to service_role;
grant usage, select on sequence bh_debt_adjusts_id_seq to service_role;

create or replace function bh_debt_adjust(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me bh_staff; t text := p ->> 'type'; pid bigint := (p ->> 'id')::bigint; cur bigint; nv bigint := (p ->> 'new_debt')::bigint; v_code text;
begin
  me := bh_need(null);
  if not (bh_can('congno') or me.role in ('owner', 'admin')) then raise exception 'Bạn không có quyền điều chỉnh công nợ'; end if;
  if t not in ('kh', 'ncc') then raise exception 'Loại đối tác không hợp lệ'; end if;
  if nv is null then raise exception 'Nhập số nợ sau điều chỉnh'; end if;
  if t = 'kh' then select debt into cur from bh_customers where id = pid for update; else select debt into cur from bh_suppliers where id = pid for update; end if;
  if cur is null then raise exception 'Không tìm thấy đối tác'; end if;
  if nv = cur then raise exception 'Số nợ mới bằng số nợ hiện tại'; end if;
  v_code := bh_code('DCCN');
  insert into bh_debt_adjusts (code, staff, partner_type, partner_id, delta, before_debt, note)
  values (v_code, me.username, t, pid, nv - cur, cur, left(coalesce(p ->> 'note', ''), 300));
  if t = 'kh' then update bh_customers set debt = nv where id = pid; else update bh_suppliers set debt = nv where id = pid; end if;
  return jsonb_build_object('code', v_code, 'delta', nv - cur);
end $$;
grant execute on function bh_debt_adjust(jsonb) to authenticated;

create or replace function bh_debt_moves(p_type text, p_id bigint)
 returns table(t timestamptz, code text, content text, delta bigint)
 language sql stable security definer set search_path to 'public' as $$
  select * from (
    select i.created_at, i.code, 'Bán hàng'::text, (i.total - i.paid - i.cod)::bigint from bh_invoices i where p_type = 'kh' and i.customer_id = p_id and i.status = 'done'
    union all select r.created_at, r.code, 'Khách trả hàng', -(r.total - r.refund)::bigint from bh_returns r where p_type = 'kh' and r.customer_id = p_id
    union all select c.created_at, c.code, c.category, -c.amount::bigint from bh_cash c where c.status = 'done' and p_type = 'kh' and c.partner_type = 'kh' and c.partner_id = p_id and c.category = 'Thu nợ khách hàng'
    union all select w.returned_at, w.code, 'Phí bảo hành, sửa chữa', (w.fee - w.paid)::bigint from bh_warranty_claims w where p_type = 'kh' and w.customer_id = p_id and w.status = 'da_tra'
    -- Nhập hàng: tổng tiền trừ phần trả ngay lúc nhập; các lần trả thêm sau hiện thành dòng riêng đúng ngày trả
    union all select pu.created_at, pu.code, 'Nhập hàng', (pu.total - coalesce((select sum(c.amount) from bh_cash c where c.ref = pu.code and c.auto and c.status = 'done' and c.category = 'Chi tiền nhập hàng' and c.created_at = pu.created_at), 0))::bigint
      from bh_purchases pu where p_type = 'ncc' and pu.supplier_id = p_id and pu.status = 'done'
    union all select c.created_at, c.code, 'Thanh toán phiếu nhập ' || c.ref, -c.amount::bigint from bh_cash c join bh_purchases pu on pu.code = c.ref
      where p_type = 'ncc' and pu.supplier_id = p_id and pu.status = 'done' and c.auto and c.status = 'done' and c.category = 'Chi tiền nhập hàng' and c.created_at <> pu.created_at
    union all select pr.created_at, pr.code, 'Trả hàng nhập', -(pr.total - pr.received)::bigint from bh_purchase_returns pr where p_type = 'ncc' and pr.supplier_id = p_id and pr.status = 'done'
    union all select c.created_at, c.code, c.category, -c.amount::bigint from bh_cash c where c.status = 'done' and p_type = 'ncc' and c.partner_type = 'ncc' and c.partner_id = p_id and c.category = 'Trả nợ nhà cung cấp'
    union all select s.created_at, s.code, 'Mua dịch vụ', (s.total - s.paid)::bigint from bh_services s where p_type = 'ncc' and s.supplier_id = p_id and s.status = 'done'
    union all select a.created_at, a.code, 'Điều chỉnh công nợ' || case when a.note <> '' then ': ' || a.note else '' end, a.delta from bh_debt_adjusts a where a.partner_type = p_type and a.partner_id = p_id
  ) x(t, code, content, delta) where delta <> 0
$$;

-- Báo cáo công nợ theo kỳ
create or replace function bh_debt_report(p_type text, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare tz text := 'Asia/Ho_Chi_Minh'; t0 timestamptz := (p_from::timestamp at time zone tz); t1 timestamptz := ((p_to + 1)::timestamp at time zone tz); res jsonb;
begin
  perform bh_need(null);
  if not (bh_can('congno') or bh_can('baocao')) then raise exception 'Bạn không có quyền xem báo cáo công nợ'; end if;
  with ps as (
    select id, code, name, phone, debt from bh_customers where p_type = 'kh'
    union all select id, code, name, phone, debt from bh_suppliers where p_type = 'ncc'
  ), agg as (
    select ps.*, m.after_, m.inc, m.dec from ps cross join lateral (
      select coalesce(sum(delta) filter (where t >= t1), 0) after_,
             coalesce(sum(delta) filter (where t >= t0 and t < t1 and delta > 0), 0) inc,
             coalesce(-sum(delta) filter (where t >= t0 and t < t1 and delta < 0), 0) dec
      from bh_debt_moves(p_type, ps.id)) m
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'code', code, 'name', name, 'phone', phone,
      'open', debt - after_ - inc + dec, 'inc', inc, 'dec', dec, 'close', debt - after_) order by (debt - after_) desc, name), '[]') into res
  from agg where (debt - after_) <> 0 or inc <> 0 or dec <> 0 or (debt - after_ - inc + dec) <> 0;
  return res;
end $$;
grant execute on function bh_debt_report(text, date, date) to authenticated;
