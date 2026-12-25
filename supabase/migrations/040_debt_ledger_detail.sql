-- Sổ nợ khách hàng chi tiết như KiotViet: hóa đơn, phiếu trả/đổi hàng hiện đủ giá trị,
-- tiền khách trả lúc mua và tiền trả lại khách hiện thành dòng riêng. Tổng cộng vẫn bằng bh_debt_moves
-- (bh_debt_moves giữ nguyên cho báo cáo tuổi nợ, nợ quá hạn, báo cáo công nợ).
create or replace function public.bh_debt_moves_detail(p_type text, p_id bigint)
returns table(t timestamptz, code text, content text, delta bigint, ord int)
language sql stable security definer set search_path to 'public' as $$
  select * from (
    select m.t, m.code, m.content, m.delta, 0 from bh_debt_moves(p_type, p_id) m
      where not (p_type = 'kh' and m.content in ('Bán hàng', 'Khách trả hàng'))
    -- Hóa đơn: cả giá trị (trừ phần COD đang chờ đối tác thu)
    union all select i.created_at, i.code,
        case when i.note like 'Đổi hàng%' then 'Đổi hàng – hóa đơn mới' else 'Bán hàng' end,
        (i.total - case when i.cod_collected then 0 else i.cod end)::bigint, 0
      from bh_invoices i where p_type = 'kh' and i.customer_id = p_id and i.status = 'done'
    -- Tiền khách trả ngay khi mua
    union all select i.created_at, coalesce((select min(c.code) from bh_cash c where c.ref = i.code and c.auto and c.kind = 'thu'), i.code),
        'Khách thanh toán ' || i.code, -i.paid::bigint, 1
      from bh_invoices i where p_type = 'kh' and i.customer_id = p_id and i.status = 'done' and i.paid <> 0
    -- Phiếu trả hàng: cả giá trị hàng trả
    union all select r.created_at, r.code,
        case when r.note like '%Đổi sang%' or r.note like '%Đổi hàng%' then 'Đổi hàng – trả hàng' else 'Trả hàng' end,
        -r.total::bigint, 0
      from bh_returns r where p_type = 'kh' and r.customer_id = p_id
    -- Tiền đã trả lại khách
    union all select r.created_at, coalesce((select min(c.code) from bh_cash c where c.ref = r.code and c.auto and c.kind = 'chi'), r.code),
        'Trả tiền khách ' || r.code, r.refund::bigint, 1
      from bh_returns r where p_type = 'kh' and r.customer_id = p_id and r.refund <> 0
  ) x(t, code, content, delta, ord) where delta <> 0
$$;
revoke all on function public.bh_debt_moves_detail(text, bigint) from public, anon;

create or replace function public.bh_debt_ledger(p_type text, p_id bigint, p_from date, p_to date)
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare tz text := 'Asia/Ho_Chi_Minh'; t0 timestamptz := (p_from::timestamp at time zone tz); t1 timestamptz := ((p_to + 1)::timestamp at time zone tz); cur bigint; after_ bigint; period bigint; rows jsonb;
begin
  perform bh_need(null); if not (bh_can('congno') or bh_can(case when p_type = 'kh' then 'khach' else 'nhap' end)) then raise exception 'Bạn không có quyền xem công nợ'; end if;
  if p_type = 'kh' then select debt into cur from bh_customers where id = p_id; else select debt into cur from bh_suppliers where id = p_id; end if;
  if cur is null then raise exception 'Không tìm thấy đối tác'; end if;
  select coalesce(sum(delta), 0) into after_ from bh_debt_moves_detail(p_type, p_id) where t >= t1;
  select coalesce(sum(delta), 0), coalesce(jsonb_agg(jsonb_build_object('t', t, 'code', code, 'kind', content, 'delta', delta) order by t, ord), '[]') into period, rows
    from bh_debt_moves_detail(p_type, p_id) where t >= t0 and t < t1;
  return jsonb_build_object('open', cur - after_ - period, 'close', cur - after_, 'now', cur, 'rows', rows);
end $function$;
