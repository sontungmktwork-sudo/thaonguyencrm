-- Thảo Nguyên Inbox – bản nâng cấp 003: báo cáo chăm khách & trễ khách theo nhân viên.
-- Chạy được nhiều lần. Chạy SAU 002_customers_perms.sql.

-- Báo cáo từ thời điểm p_from (ms). Trả lời sau quá p_late_min phút thì tính là trễ.
-- Chủ/Quản lý thấy mọi nhân viên; nhân viên (có quyền Xem báo cáo) chỉ thấy dòng của mình.
create or replace function public.staff_report(p_from bigint, p_late_min int default 15) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  me text := public.my_username(); adm boolean := public.is_admin();
  t_now bigint := (extract(epoch from clock_timestamp())*1000)::bigint;
  late_ms bigint := greatest(1, coalesce(p_late_min, 15)) * 60000;
  care_days int := coalesce((select (value->>'careDays')::int from settings where key = 'inbox'), 30);
  res jsonb;
begin
  if me is null then raise exception 'Chưa đăng nhập'; end if;
  if not adm and not public.perm('report') then raise exception 'Bạn chưa được cấp quyền xem báo cáo'; end if;
  with
  -- Tin đầu tiên của mỗi lượt khách nhắn (tin trước đó trong hội thoại là của trang, hoặc không có)
  m as (
    select conv_id, sender, at, by_user, auto,
           lag(sender) over (partition by conv_id order by at) prev_sender
    from messages where at >= p_from - 7 * 86400000
  ),
  turns as (
    select m.conv_id, m.at,
      (select r.at from messages r where r.conv_id = m.conv_id and r.sender = 'page' and r.at > m.at and r.auto is null order by r.at limit 1) reply_at,
      (select r.by_user from messages r where r.conv_id = m.conv_id and r.sender = 'page' and r.at > m.at and r.auto is null order by r.at limit 1) reply_by
    from m where m.sender = 'customer' and m.at >= p_from and coalesce(m.prev_sender, 'page') = 'page'
  ),
  t2 as (
    select t.*, c.assignee,
      coalesce(t.reply_by, c.assignee, '') who,
      case when t.reply_at is null then t_now - t.at > late_ms else t.reply_at - t.at > late_ms end is_late
    from turns t join conversations c on c.id = t.conv_id
  ),
  resp as (
    select who u, count(*) filter (where reply_at is not null) replied, count(*) filter (where is_late) late,
           round(avg((reply_at - at) / 60000.0) filter (where reply_at is not null))::int avg_min,
           round(percentile_cont(0.5) within group (order by (reply_at - at) / 60000.0) filter (where reply_at is not null))::int med_min
    from t2 group by who
  ),
  sent as (
    select by_user u, count(*) msgs, count(distinct conv_id) convs
    from messages where sender = 'page' and at >= p_from and auto is null and by_user is not null group by by_user
  ),
  waiting as (
    select coalesce(assignee, '') u, count(*) n from conversations
    where need_reply and last_customer_at is not null and t_now - last_customer_at > late_ms group by coalesce(assignee, '')
  ),
  care as (
    select e->>'by' u, count(*) n from customers, jsonb_array_elements(care_log) e
    where (e->>'at')::bigint >= p_from group by e->>'by'
  ),
  cust as (
    select coalesce(assignee, '') u, count(*) total,
      count(*) filter (where next_care_at is not null and next_care_at < t_now) overdue,
      count(*) filter (where coalesce(last_contact_at, created_at) < t_now - care_days * 86400000::bigint
                         and not (next_care_at is not null and next_care_at > t_now)) stale,
      count(*) filter (where created_at >= p_from) new_cust
    from customers group by coalesce(assignee, '')
  ),
  ords as (
    select created_by u, count(*) n, coalesce(sum(total), 0) rev from orders
    where created_at >= p_from and status not in ('huy', 'hoan') and created_by is not null group by created_by
  ),
  people as (
    select username u from staff where active
    union select u from resp union select u from sent union select u from waiting
    union select u from care union select u from cust union select u from ords
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'u', w.u, 'msgs', coalesce(s.msgs, 0), 'convs', coalesce(s.convs, 0),
      'replied', coalesce(r.replied, 0), 'late', coalesce(r.late, 0), 'avgMin', r.avg_min, 'medMin', r.med_min,
      'waiting', coalesce(wa.n, 0), 'care', coalesce(ca.n, 0),
      'customers', coalesce(cu.total, 0), 'overdue', coalesce(cu.overdue, 0), 'stale', coalesce(cu.stale, 0), 'newCust', coalesce(cu.new_cust, 0),
      'orders', coalesce(o.n, 0), 'revenue', coalesce(o.rev, 0)
    ) order by coalesce(s.msgs, 0) desc), '[]'::jsonb) into res
  from people w
    left join sent s on s.u = w.u left join resp r on r.u = w.u left join waiting wa on wa.u = w.u
    left join care ca on ca.u = w.u left join cust cu on cu.u = w.u left join ords o on o.u = w.u
  where w.u is not null and (adm or w.u = me);
  return jsonb_build_object('rows', res, 'lateMin', greatest(1, coalesce(p_late_min, 15)), 'careDays', care_days, 'at', t_now);
end $$;
revoke execute on function public.staff_report(bigint, int) from public, anon;
grant execute on function public.staff_report(bigint, int) to authenticated, service_role;
