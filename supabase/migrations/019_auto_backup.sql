-- Sao lưu tự động mỗi đêm: máy chủ "banhang" (/backup) xuất toàn bộ dữ liệu thành 1 file nén,
-- cất trong kho riêng "backups" (không công khai), giữ 30 ngày. Chủ / quản lý tải về được trong app.

-- Khóa nội bộ (chỉ máy chủ đọc được; không có chính sách RLS nào cho người dùng)
create table if not exists bh_sys (k text primary key, v text not null);
alter table bh_sys enable row level security;
revoke all on bh_sys from anon, authenticated;
insert into bh_sys (k, v) values ('backup_key', encode(gen_random_bytes(24), 'hex')) on conflict (k) do nothing;

-- Danh sách bản sao lưu
create table if not exists bh_backups (
  id bigserial primary key,
  path text not null unique,
  at timestamptz not null default now(),
  kind text not null default 'auto',          -- auto: tự động mỗi đêm; manual: chủ bấm "Sao lưu ngay"
  size bigint not null default 0,
  rows jsonb not null default '{}',           -- số dòng từng bảng
  by_user text,
  downloaded_at timestamptz
);
alter table bh_backups enable row level security;
revoke all on bh_backups from anon, authenticated;
grant select on bh_backups to authenticated;
grant all on bh_sys, bh_backups to service_role;
grant usage on sequence bh_backups_id_seq to service_role;
drop policy if exists bh_backups_read on bh_backups;
create policy bh_backups_read on bh_backups for select to authenticated
  using (exists (select 1 from bh_staff s where s.user_id = auth.uid() and s.active and s.role in ('owner', 'admin')));

-- Kho file riêng tư
insert into storage.buckets (id, name, public) values ('backups', 'backups', false) on conflict (id) do update set public = false;

-- Các bảng cần sao lưu (bỏ khóa Facebook/Zalo và khóa nội bộ)
create or replace function bh_backup_tables() returns setof text language sql stable security definer set search_path = public as $$
  select c.relname::text from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r' and c.relname not in ('secrets', 'bh_sys', 'pending')
  order by 1
$$;
create or replace function bh_backup_dump(t text) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  if t not in (select bh_backup_tables()) then raise exception 'Bảng không hợp lệ'; end if;
  execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb) from public.%I x', t) into r;
  return r;
end $$;
revoke all on function bh_backup_tables(), bh_backup_dump(text) from public, anon, authenticated;
grant execute on function bh_backup_tables(), bh_backup_dump(text) to service_role;

-- Lịch: 2 giờ sáng giờ Việt Nam (19:00 UTC) mỗi ngày
do $$ begin perform cron.unschedule('auto-backup'); exception when others then null; end $$;
select cron.schedule('auto-backup', '0 19 * * *', $c$
  select net.http_post(
    url := 'https://nwaptvcdiuiginzsbfxn.supabase.co/functions/v1/banhang/backup',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-backup-key', (select v from public.bh_sys where k = 'backup_key')),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000)
$c$);
