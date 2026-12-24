-- 038: Nhắc nợ quá hạn: mỗi khách có số ngày được nợ (để trống = theo thiết lập chung shop.debtDays; 0/trống = không nhắc)
alter table bh_customers add column if not exists debt_days int;

-- Danh sách khách đang nợ quá hạn: tính nợ theo thứ tự cũ trước (khoản nào đã trả coi như trả khoản cũ nhất)
create or replace function bh_debt_overdue(p_id bigint default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r record; m record; rem bigint; over_ bigint; oldest timestamptz; d int; dd int; out_ jsonb := '[]';
  def int := nullif((select value ->> 'debtDays' from bh_settings where key = 'shop'), '')::int;
begin
  perform bh_need(null);
  for r in select id, code, name, phone, debt, debt_days from bh_customers where debt > 0 and (p_id is null or id = p_id) loop
    dd := coalesce(r.debt_days, def);
    if coalesce(dd, 0) <= 0 then continue; end if;
    rem := r.debt; over_ := 0; oldest := null;
    for m in select * from bh_debt_moves('kh', r.id) where delta > 0 order by t desc loop
      exit when rem <= 0;
      d := current_date - (m.t at time zone 'Asia/Ho_Chi_Minh')::date;
      if d > dd then over_ := over_ + least(rem, m.delta); end if;
      rem := rem - least(rem, m.delta); oldest := m.t;
    end loop;
    if rem > 0 then over_ := over_ + rem; end if;   -- nợ cũ chuyển sang (không rõ ngày) coi như quá hạn
    if over_ > 0 then
      out_ := out_ || jsonb_build_object('id', r.id, 'code', r.code, 'name', r.name, 'phone', r.phone, 'debt', r.debt, 'over', over_, 'days', dd,
        'age', case when oldest is null then null else current_date - (oldest at time zone 'Asia/Ho_Chi_Minh')::date end);
    end if;
  end loop;
  return out_;
end $$;
grant execute on function bh_debt_overdue(bigint) to authenticated;
