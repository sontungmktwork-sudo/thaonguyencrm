-- Chăm sóc khách hàng (hộp thư Facebook/Zalo) trong phần mềm bán hàng + phân quyền chi tiết
--
-- 1) Nhân viên của phần mềm bán hàng (bh_staff) dùng được hộp thư nếu là Chủ/Quản lý hoặc có quyền "cs".
--    Quyền hộp thư lưu trong bh_staff.perms với tiền tố cs_: cs_scope, cs_reply, cs_phone, cs_assign, cs_comment,
--    cs_order, cs_customers, cs_custEdit, cs_custImport, cs_custExport, cs_report.
-- 2) Quyền bán hàng chi tiết: quyền con chưa đặt thì theo quyền cha (giữ nguyên quyền cũ của nhân viên).

-- Người đang đăng nhập theo góc nhìn hộp thư: ưu tiên tài khoản Inbox cũ (bảng staff), sau đó tài khoản bán hàng
create or replace function public.crm_ident() returns table (username text, role text, perms jsonb) language sql stable security definer set search_path = public as $$
  (select s.username, s.role, s.perms from staff s where s.user_id = auth.uid() and s.active limit 1)
  union all
  (select b.username, b.role,
      coalesce((select jsonb_object_agg(substr(e.key, 4), e.value) from jsonb_each(b.perms) e where e.key like 'cs\_%'), '{}'::jsonb)
    from bh_staff b
    where b.user_id = auth.uid() and b.active
      and (b.role in ('owner', 'admin') or coalesce((b.perms ->> 'cs')::boolean, false))
      and not exists (select 1 from staff s where s.user_id = auth.uid() and s.active)
    limit 1)
$$;

create or replace function public.is_staff() returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.crm_ident()) $$;
create or replace function public.is_admin() returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.crm_ident() where role in ('owner', 'admin')) $$;
create or replace function public.my_username() returns text language sql stable security definer set search_path = public as
$$ select username from public.crm_ident() limit 1 $$;
create or replace function public.perm(k text) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select case when role in ('owner', 'admin') then true
      else coalesce((perms ->> k)::boolean,
        ('{"reply":true,"phone":true,"order":true,"assign":true,"comment":true,"report":true,"customers":true,"custEdit":true,"custImport":false,"custExport":false}'::jsonb ->> k)::boolean,
        false) end
    from public.crm_ident() limit 1), false) $$;
create or replace function public.can_see(a text) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select case when role in ('owner', 'admin') then true
      else case coalesce(perms ->> 'scope', 'all')
        when 'mine' then a = username
        when 'free' then a is null or a = username
        else true end end
    from public.crm_ident() limit 1), false) $$;
grant execute on function public.crm_ident(), public.is_staff(), public.is_admin(), public.my_username(), public.perm(text), public.can_see(text) to authenticated;

-- ---------------- QUYỀN BÁN HÀNG CHI TIẾT ----------------
-- Quyền con → quyền cha (khi chưa đặt riêng)
create or replace function bh_perm_parent(k text) returns text language sql immutable as $$
  select case k
    when 'dathang' then 'ban' when 'giao' then 'ban' when 'baohanh' then 'ban' when 'chotca' then 'ban'
    when 'tra' then 'huy'
    when 'kiemkho' then 'hang' when 'xuathuy' then 'hang' when 'chuyenhang' then 'hang' when 'sanxuat' then 'hang'
    when 'muadichvu' then 'nhap'
    when 'congno' then 'quy'
    else null end
$$;
create or replace function bh_can(k text) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select role in ('owner', 'admin')
      or coalesce((perms ->> k)::boolean,
                  (perms ->> bh_perm_parent(k))::boolean,
                  coalesce(bh_perm_parent(k), k) in ('ban', 'khach'))   -- mặc định nhân viên: bán hàng + khách hàng
    from bh_staff where user_id = auth.uid() and active), false)
$$;

-- Các hàm dùng quyền con
do $$ declare r record; d text; n text; begin
  for r in select * from (values
    ('bh_order_save(jsonb)', 'ban', 'dathang'), ('bh_order_status(bigint,text)', 'ban', 'dathang'), ('bh_order_merge(bigint[])', 'ban', 'dathang'),
    ('bh_delivery_status(bigint,text)', 'ban', 'giao'),
    ('bh_warranty_save(jsonb)', 'ban', 'baohanh'), ('bh_warranty_return(bigint,bigint,text)', 'ban', 'baohanh'),
    ('bh_shift_open(bigint,text)', 'ban', 'chotca'), ('bh_shift_close(bigint,jsonb,bigint,text)', 'ban', 'chotca'),
    ('bh_return(jsonb)', 'huy', 'tra'), ('bh_exchange(jsonb)', 'huy', 'tra'),
    ('bh_stock_check(jsonb)', 'hang', 'kiemkho'),
    ('bh_writeoff(jsonb)', 'hang', 'xuathuy'), ('bh_cancel_writeoff(bigint)', 'hang', 'xuathuy'),
    ('bh_transfer_save(jsonb)', 'hang', 'chuyenhang'), ('bh_transfer_receive(jsonb)', 'hang', 'chuyenhang'), ('bh_transfer_cancel(bigint)', 'hang', 'chuyenhang'),
    ('bh_produce(jsonb)', 'hang', 'sanxuat'), ('bh_produce_cancel(bigint)', 'hang', 'sanxuat'), ('bh_bom_save(bigint,jsonb)', 'hang', 'sanxuat'),
    ('bh_service_buy(jsonb)', 'nhap', 'muadichvu'), ('bh_service_cancel(bigint)', 'nhap', 'muadichvu'),
    ('bh_pay_debt(jsonb)', 'quy', 'congno'),
    ('bh_voucher_generate(bigint,integer,text)', 'ban', 'khuyenmai')
  ) v(f, o, nw) loop
    begin
      d := pg_get_functiondef(r.f::regprocedure);
    exception when others then raise notice 'Bỏ qua %: %', r.f, sqlerrm; continue; end;
    n := replace(d, format('bh_need(%L)', r.o), format('bh_need(%L)', r.nw));
    if n = d then raise exception 'Không thấy bh_need(%) trong %', r.o, r.f; end if;
    execute n;
  end loop;
end $$;
-- Hai chỗ trong hàm khác: đối soát / tuổi nợ cho người có quyền công nợ
do $$ declare f text; d text; n text; begin
  foreach f in array array['bh_debt_ledger(text,bigint,date,date)', 'bh_debt_aging(text)'] loop
    d := pg_get_functiondef(f::regprocedure);
    n := replace(d, $x$perform bh_need(case when p_type = 'kh' then 'khach' else 'nhap' end);$x$,
      $x$perform bh_need(null); if not (bh_can('congno') or bh_can(case when p_type = 'kh' then 'khach' else 'nhap' end)) then raise exception 'Bạn không có quyền xem công nợ'; end if;$x$);
    if n = d then raise exception 'Không vá được %', f; end if;
    execute n;
  end loop;
end $$;
revoke all on function bh_perm_parent(text) from public, anon; grant execute on function bh_perm_parent(text) to authenticated, service_role;
