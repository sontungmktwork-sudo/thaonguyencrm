-- Mã tự động không trùng mã nhập từ file (VD hàng KiotViet SP001341):
-- khi lưu mã dạng TIỀN_TỐ + số, đẩy bộ đếm lên ít nhất số đó.
create or replace function public.bh_autocode() returns trigger language plpgsql security definer set search_path = public as $$
declare d text;
begin
  if new.code is null or btrim(new.code) = '' then new.code := bh_code(tg_argv[0]); end if;
  new.code := upper(btrim(new.code));
  d := substring(new.code from '^' || tg_argv[0] || '(\d{1,12})$');
  if d is not null then
    insert into bh_counters as c (prefix, n) values (tg_argv[0], d::bigint)
    on conflict (prefix) do update set n = greatest(c.n, excluded.n);
  end if;
  return new;
end $$;
