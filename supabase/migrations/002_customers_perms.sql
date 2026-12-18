-- Thảo Nguyên Inbox – bản nâng cấp 002: tab Khách hàng + phân quyền chi tiết cho nhân viên.
-- Chạy được nhiều lần (idempotent). Chạy SAU 001_init.sql.

-- ---------- Quyền bảng cơ bản (dự án Supabase mới không tự cấp) ----------
grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
revoke all on public.secrets, public.pending, public.cmt_index from anon, authenticated;
revoke all on all tables in schema public from anon;
revoke insert, update, delete on public.staff from authenticated;
revoke insert, update, delete on public.channels from authenticated;
grant update (settings, "on") on public.channels to authenticated;
revoke insert, update, delete on public.conversations from authenticated;
grant update (unread, tags, assignee, status, note, phones, has_phone, customer_phone, customer_name, address,
  order_count, last_order_at, read_at, read_by, pinned, need_reply) on public.conversations to authenticated;
revoke insert, update, delete on public.messages from authenticated;
revoke insert, update, delete on public.posts from authenticated;
revoke insert, update, delete on public.events from authenticated;
revoke execute on function public.ingest(jsonb) from public, anon, authenticated;
grant execute on function public.ingest(jsonb) to service_role;

-- ---------- Quyền từng nhân viên ----------
-- perms (chỉ áp dụng cho vai trò Nhân viên; Chủ/Quản lý luôn đủ quyền):
--   scope: 'all' (thấy mọi hội thoại) | 'free' (của mình + chưa giao) | 'mine' (chỉ của mình)
--   phone, order, assign, comment, report, customers, custEdit, custImport, custExport: true/false
alter table public.staff add column if not exists perms jsonb not null default '{}';

create or replace function public.my_username() returns text language sql stable security definer set search_path = public as
$$ select username from staff where user_id = auth.uid() and active $$;

create or replace function public.perm(k text) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select case when role in ('owner', 'admin') then true
      else coalesce((perms->>k)::boolean,
        ('{"phone":true,"order":true,"assign":true,"comment":true,"report":true,"customers":true,"custEdit":true,"custImport":false,"custExport":false}'::jsonb->>k)::boolean,
        false) end
    from staff where user_id = auth.uid() and active), false) $$;

-- Nhân viên đang đăng nhập có được thấy mục giao cho người "a" không
create or replace function public.can_see(a text) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select case when role in ('owner', 'admin') then true
      else case coalesce(perms->>'scope', 'all')
        when 'mine' then a = username
        when 'free' then a is null or a = username
        else true end end
    from staff where user_id = auth.uid() and active), false) $$;

grant execute on function public.is_staff(), public.is_admin(), public.my_username(), public.perm(text), public.can_see(text) to authenticated;

-- Không có quyền "Giao hội thoại" thì chỉ được tự nhận mục chưa ai phụ trách
create or replace function public.guard_assignee() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if; -- máy chủ / lịch tự động
  if new.assignee is distinct from old.assignee and not public.perm('assign')
     and not (old.assignee is null and new.assignee = public.my_username()) then
    raise exception 'Bạn không có quyền giao cho người khác';
  end if;
  return new;
end $$;
drop trigger if exists conv_guard_assignee on public.conversations;
create trigger conv_guard_assignee before update of assignee on public.conversations for each row execute function public.guard_assignee();

-- Hội thoại, tin nhắn, đơn hàng: theo phạm vi của nhân viên
drop policy if exists conv_read on public.conversations;
drop policy if exists conv_upd on public.conversations;
create policy conv_read on public.conversations for select to authenticated using (public.can_see(assignee));
create policy conv_upd on public.conversations for update to authenticated using (public.can_see(assignee)) with check (public.is_staff());

drop policy if exists msg_read on public.messages;
create policy msg_read on public.messages for select to authenticated
  using (exists (select 1 from public.conversations c where c.id = conv_id and public.can_see(c.assignee)));

drop policy if exists ord_read on public.orders;
drop policy if exists ord_ins on public.orders;
drop policy if exists ord_upd on public.orders;
create policy ord_read on public.orders for select to authenticated using (public.is_staff() and (
  conv_id is null or created_by = public.my_username()
  or exists (select 1 from public.conversations c where c.id = conv_id and public.can_see(c.assignee))));
create policy ord_ins on public.orders for insert to authenticated with check (public.perm('order'));
create policy ord_upd on public.orders for update to authenticated using (public.perm('order')) with check (public.perm('order'));

-- ---------- Khách hàng ----------
create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  name text not null default '', phone text unique, address text default '', note text default '',
  tags text[] not null default '{}', source text not null default 'manual', avatar text default '',
  zalo_uid text, zalo_channel text, conv_ids text[] not null default '{}', assignee text,
  order_count int not null default 0, total_spent numeric not null default 0, last_order_at bigint,
  last_contact_at bigint, next_care_at bigint, care_note text default '', care_log jsonb not null default '[]',
  created_at bigint not null default (extract(epoch from now())*1000)::bigint, updated_at bigint, created_by text, updated_by text
);
create unique index if not exists customers_zalo on public.customers (zalo_channel, zalo_uid);
create index if not exists customers_convs on public.customers using gin (conv_ids);
create index if not exists customers_contact on public.customers (last_contact_at);

-- Chuẩn hóa: SĐT rỗng → null (để nhiều khách không có SĐT vẫn lưu được)
create or replace function public.cust_norm() returns trigger language plpgsql as $$
begin
  new.phone := nullif(trim(coalesce(new.phone, '')), '');
  new.name := trim(coalesce(new.name, ''));
  return new;
end $$;
drop trigger if exists cust_norm on public.customers;
create trigger cust_norm before insert or update on public.customers for each row execute function public.cust_norm();
drop trigger if exists cust_guard_assignee on public.customers;
create trigger cust_guard_assignee before update of assignee on public.customers for each row execute function public.guard_assignee();

alter table public.customers enable row level security;
drop policy if exists cust_read on public.customers;
drop policy if exists cust_ins on public.customers;
drop policy if exists cust_upd on public.customers;
drop policy if exists cust_del on public.customers;
create policy cust_read on public.customers for select to authenticated using (public.perm('customers') and public.can_see(assignee));
create policy cust_ins on public.customers for insert to authenticated with check (public.perm('custEdit') or public.perm('custImport'));
create policy cust_upd on public.customers for update to authenticated
  using (public.perm('customers') and public.can_see(assignee)) with check (public.perm('custEdit') or public.perm('custImport'));
create policy cust_del on public.customers for delete to authenticated using (public.is_admin());
grant select, insert, update, delete on public.customers to authenticated;
grant all on public.customers to service_role;

-- Bảng nội bộ của máy chủ (trình duyệt không đọc được)
create table if not exists public.kv (k text primary key, v bigint);
alter table public.kv enable row level security;
revoke all on public.kv from anon, authenticated;
grant all on public.kv to service_role;

-- ---------- Gom khách từ hội thoại + cập nhật số đơn ----------
create or replace function public.sync_customers(full_scan boolean default false) returns int language plpgsql security definer set search_path = public as $$
declare
  since bigint; t0 bigint := (extract(epoch from clock_timestamp())*1000)::bigint;
  r record; cid uuid; ph text; nm text; lc bigint; zuid text; added int := 0;
begin
  if auth.uid() is not null and not public.perm('customers') then raise exception 'Không có quyền xem khách hàng'; end if;
  since := case when full_scan then 0 else coalesce((select v from kv where k = 'cust_sync'), 0) - 3600000 end;
  for r in select * from conversations where updated_at >= since order by created_at loop
    ph := nullif(coalesce(nullif(r.customer_phone, ''), r.phones[1]), '');
    nm := coalesce(nullif(r.customer_name, ''), r.customer->>'name', '');
    lc := nullif(greatest(coalesce(r.last_customer_at, 0), coalesce(r.replied_at, 0)), 0);
    zuid := case when r.platform = 'zalo' and r.kind = 'msg' then r.customer->>'id' end;
    cid := null;
    select id into cid from customers where conv_ids @> array[r.id] limit 1;
    if cid is null and ph is not null then select id into cid from customers where phone = ph; end if;
    if cid is null and zuid is not null then select id into cid from customers where zalo_channel = r.channel_id and zalo_uid = zuid; end if;
    if cid is null then
      insert into customers (name, phone, address, source, avatar, zalo_uid, zalo_channel, conv_ids, assignee, last_contact_at, created_at, updated_at)
        values (nm, ph, coalesce(r.address, ''), 'chat', coalesce(r.customer->>'avatar', ''), zuid, case when zuid is not null then r.channel_id end,
                array[r.id], r.assignee, lc, r.created_at, t0)
        on conflict do nothing;
      if found then added := added + 1; end if;
    else
      update customers set
        conv_ids = case when conv_ids @> array[r.id] then conv_ids else conv_ids || r.id end,
        phone = case when phone is null and ph is not null and not exists (select 1 from customers x where x.phone = ph) then ph else phone end,
        name = case when name = '' or name like 'Khách %' then coalesce(nullif(nm, ''), name) else name end,
        address = case when coalesce(address, '') = '' then coalesce(r.address, '') else address end,
        avatar = case when coalesce(avatar, '') = '' then coalesce(r.customer->>'avatar', '') else avatar end,
        zalo_uid = coalesce(zalo_uid, case when zuid is not null and not exists (select 1 from customers x where x.zalo_channel = r.channel_id and x.zalo_uid = zuid) then zuid end),
        zalo_channel = coalesce(zalo_channel, case when zuid is not null and not exists (select 1 from customers x where x.zalo_channel = r.channel_id and x.zalo_uid = zuid) then r.channel_id end),
        assignee = coalesce(assignee, r.assignee),
        last_contact_at = greatest(coalesce(last_contact_at, 0), coalesce(lc, 0))
      where id = cid;
    end if;
  end loop;
  -- Số đơn, tổng tiền, lần mua cuối (bỏ đơn Hủy/Hoàn)
  update customers c set order_count = s.n, total_spent = s.t, last_order_at = s.l
  from (select cu.id, count(o.id)::int n, coalesce(sum(o.total), 0) t, max(o.created_at) l
        from customers cu left join orders o on o.status not in ('huy', 'hoan')
          and ((cu.phone is not null and o.phone = cu.phone) or o.conv_id = any (cu.conv_ids))
        group by cu.id) s
  where s.id = c.id and (c.order_count, c.total_spent, c.last_order_at) is distinct from (s.n, s.t, s.l);
  insert into kv (k, v) values ('cust_sync', t0) on conflict (k) do update set v = excluded.v;
  return added;
end $$;
revoke execute on function public.sync_customers(boolean) from public, anon;
grant execute on function public.sync_customers(boolean) to authenticated, service_role;

-- Tự gom khách mỗi 30 phút
do $$ begin
  perform cron.unschedule('customer-sync');
exception when others then null; end $$;
select cron.schedule('customer-sync', '*/30 * * * *', $$ select public.sync_customers() $$);

do $$ begin
  begin alter publication supabase_realtime add table public.customers; exception when others then null; end;
end $$;
