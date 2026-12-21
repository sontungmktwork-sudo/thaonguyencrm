-- Công nợ: sổ chi tiết (đối soát) và tuổi nợ
create or replace function bh_debt_moves(p_type text, p_id bigint) returns table (t timestamptz, code text, content text, delta bigint) language sql stable security definer set search_path = public as $$
  select * from (
    select i.created_at, i.code, 'Bán hàng'::text, (i.total - i.paid - i.cod)::bigint from bh_invoices i where p_type = 'kh' and i.customer_id = p_id and i.status = 'done'
    union all select r.created_at, r.code, 'Khách trả hàng', -(r.total - r.refund)::bigint from bh_returns r where p_type = 'kh' and r.customer_id = p_id
    union all select c.created_at, c.code, c.category, -c.amount::bigint from bh_cash c where c.status = 'done' and p_type = 'kh' and c.partner_type = 'kh' and c.partner_id = p_id and c.category = 'Thu nợ khách hàng'
    union all select w.returned_at, w.code, 'Phí bảo hành, sửa chữa', (w.fee - w.paid)::bigint from bh_warranty_claims w where p_type = 'kh' and w.customer_id = p_id and w.status = 'da_tra'
    union all select pu.created_at, pu.code, 'Nhập hàng', (pu.total - pu.paid)::bigint from bh_purchases pu where p_type = 'ncc' and pu.supplier_id = p_id and pu.status = 'done'
    union all select pr.created_at, pr.code, 'Trả hàng nhập', -(pr.total - pr.received)::bigint from bh_purchase_returns pr where p_type = 'ncc' and pr.supplier_id = p_id and pr.status = 'done'
    union all select c.created_at, c.code, c.category, -c.amount::bigint from bh_cash c where c.status = 'done' and p_type = 'ncc' and c.partner_type = 'ncc' and c.partner_id = p_id and c.category = 'Trả nợ nhà cung cấp'
    union all select s.created_at, s.code, 'Mua dịch vụ', (s.total - s.paid)::bigint from bh_services s where p_type = 'ncc' and s.supplier_id = p_id and s.status = 'done'
  ) x(t, code, content, delta) where delta <> 0
$$;

-- Đối soát công nợ trong kỳ: nợ đầu kỳ, phát sinh, nợ cuối kỳ (tính ngược từ số nợ hiện tại)
create or replace function bh_debt_ledger(p_type text, p_id bigint, p_from date, p_to date) returns jsonb language plpgsql security definer set search_path = public as $$
declare tz text := 'Asia/Ho_Chi_Minh'; t0 timestamptz := (p_from::timestamp at time zone tz); t1 timestamptz := ((p_to + 1)::timestamp at time zone tz); cur bigint; after_ bigint; period bigint; rows jsonb;
begin
  perform bh_need(case when p_type = 'kh' then 'khach' else 'nhap' end);
  if p_type = 'kh' then select debt into cur from bh_customers where id = p_id; else select debt into cur from bh_suppliers where id = p_id; end if;
  if cur is null then raise exception 'Không tìm thấy đối tác'; end if;
  select coalesce(sum(delta), 0) into after_ from bh_debt_moves(p_type, p_id) where t >= t1;
  select coalesce(sum(delta), 0), coalesce(jsonb_agg(jsonb_build_object('t', t, 'code', code, 'kind', content, 'delta', delta) order by t), '[]') into period, rows
    from bh_debt_moves(p_type, p_id) where t >= t0 and t < t1;
  return jsonb_build_object('open', cur - after_ - period, 'close', cur - after_, 'now', cur, 'rows', rows);
end $$;

-- Danh sách đối tác đang nợ + tuổi nợ (phân bổ số nợ hiện tại cho các khoản tăng nợ gần nhất)
create or replace function bh_debt_aging(p_type text) returns jsonb language plpgsql security definer set search_path = public as $$
declare r record; m record; rem bigint; b jsonb; out_ jsonb := '[]'; d int; oldest timestamptz;
begin
  perform bh_need(case when p_type = 'kh' then 'khach' else 'nhap' end);
  for r in (select id, code, name, phone, debt, case when p_type = 'kh' then debt_limit end debt_limit from bh_customers where p_type = 'kh' and debt <> 0
            union all select id, code, name, phone, debt, null from bh_suppliers where p_type = 'ncc' and debt <> 0) loop
    rem := greatest(r.debt, 0); b := '{"d30":0,"d60":0,"d90":0,"over":0}'; oldest := null;
    for m in select * from bh_debt_moves(p_type, r.id) where delta > 0 order by t desc loop
      exit when rem <= 0;
      d := (current_date - (m.t at time zone 'Asia/Ho_Chi_Minh')::date);
      b := jsonb_set(b, array[case when d <= 30 then 'd30' when d <= 60 then 'd60' when d <= 90 then 'd90' else 'over' end],
        to_jsonb((b ->> case when d <= 30 then 'd30' when d <= 60 then 'd60' when d <= 90 then 'd90' else 'over' end)::bigint + least(rem, m.delta)));
      rem := rem - least(rem, m.delta); oldest := m.t;
    end loop;
    if rem > 0 then b := jsonb_set(b, '{over}', to_jsonb((b ->> 'over')::bigint + rem)); end if;
    out_ := out_ || (jsonb_build_object('id', r.id, 'code', r.code, 'name', r.name, 'phone', r.phone, 'debt', r.debt, 'limit', r.debt_limit, 'oldest', oldest,
      'last_pay', (select max(t) from bh_debt_moves(p_type, r.id) where delta < 0)) || b);
  end loop;
  return out_;
end $$;

revoke all on function bh_debt_moves(text, bigint) from public, anon, authenticated; grant execute on function bh_debt_moves(text, bigint) to service_role;
revoke all on function bh_debt_ledger(text, bigint, date, date) from public, anon; grant execute on function bh_debt_ledger(text, bigint, date, date) to authenticated, service_role;
revoke all on function bh_debt_aging(text) from public, anon; grant execute on function bh_debt_aging(text) to authenticated, service_role;
