-- Thêm kênh chăm sóc khách hàng: kênh nhập tay (website, seeding, Zalo cá nhân, hotline, khác)
-- + nhận khách tự động từ form trên website (máy chủ inbox gọi crm_lead_public)

-- Chủ / quản lý thêm kênh nhập tay. p = {name, type}
create or replace function public.crm_channel_add(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare v_id text := 'man_' || substr(md5(random()::text || clock_timestamp()::text), 1, 10); v_type text := coalesce(nullif(p ->> 'type', ''), 'other'); v_key text;
begin
  if not public.is_admin() then raise exception 'Chỉ chủ / quản lý được thêm kênh'; end if;
  if coalesce(btrim(p ->> 'name'), '') = '' then raise exception 'Nhập tên kênh'; end if;
  if v_type not in ('website', 'seeding', 'zalo_personal', 'fb_personal', 'hotline', 'shop', 'other') then v_type := 'other'; end if;
  insert into channels (id, platform, name, "on", removed, settings, connected_at, connected_by)
  values (v_id, 'manual', left(btrim(p ->> 'name'), 80), true, false, jsonb_build_object('type', v_type), (extract(epoch from now()) * 1000)::bigint, public.my_username());
  if v_type = 'website' then
    v_key := substr(md5(random()::text || clock_timestamp()::text), 1, 20);
    insert into secrets (channel_id, data) values (v_id, jsonb_build_object('lead_key', v_key));
  end if;
  return jsonb_build_object('id', v_id, 'key', v_key);
end $$;

-- Sửa / tắt / gỡ kênh nhập tay. p = {id, name, on, removed}
create or replace function public.crm_channel_set(p jsonb) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Chỉ chủ / quản lý được sửa kênh'; end if;
  update channels set name = coalesce(nullif(left(btrim(p ->> 'name'), 80), ''), name), "on" = coalesce((p ->> 'on')::boolean, "on"),
    removed = coalesce((p ->> 'removed')::boolean, removed), removed_at = case when (p ->> 'removed')::boolean then (extract(epoch from now()) * 1000)::bigint else removed_at end
  where id = p ->> 'id' and platform = 'manual';
  if not found then raise exception 'Không tìm thấy kênh nhập tay'; end if;
end $$;

-- Mã nhúng form website (chỉ chủ / quản lý xem)
create or replace function public.crm_channel_key(p_id text) returns text language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Chỉ chủ / quản lý xem được mã kênh'; end if;
  return (select data ->> 'lead_key' from secrets where channel_id = p_id);
end $$;

-- Tạo hội thoại cho 1 khách ở kênh nhập tay (dùng chung cho nhân viên và form website)
create or replace function public.crm_lead_make(p_channel text, p jsonb, p_by text) returns text language plpgsql security definer set search_path = public as $$
declare ch channels; t bigint := (extract(epoch from now()) * 1000)::bigint; v_phone text; v_name text; v_text text; v_id text; ex conversations;
begin
  select * into ch from channels where id = p_channel and platform = 'manual' and not removed;
  if not found then raise exception 'Kênh không tồn tại hoặc đã gỡ'; end if;
  v_phone := regexp_replace(coalesce(p ->> 'phone', ''), '\D', '', 'g');
  if v_phone like '84%' and length(v_phone) >= 11 then v_phone := '0' || substr(v_phone, 3); end if;
  if length(v_phone) = 9 then v_phone := '0' || v_phone; end if;
  v_name := left(coalesce(nullif(btrim(p ->> 'name'), ''), 'Khách ' || right(v_phone, 4), 'Khách mới'), 120);
  v_text := left(coalesce(btrim(p ->> 'text'), ''), 2000);
  if v_phone = '' and coalesce(btrim(p ->> 'name'), '') = '' then raise exception 'Nhập tên hoặc số điện thoại khách'; end if;
  -- cùng kênh + cùng số điện thoại: ghi tiếp vào hội thoại cũ
  if v_phone <> '' then select * into ex from conversations where channel_id = ch.id and customer_phone = v_phone limit 1; end if;
  v_id := coalesce(ex.id, ch.id || '_' || substr(md5(random()::text || clock_timestamp()::text), 1, 12));
  if ex.id is null then
    insert into conversations (id, channel_id, platform, page_name, kind, customer, last, created_at, updated_at, unread, need_reply, phones, has_phone, customer_phone, customer_name, address, note, assignee, tags, last_customer_at)
    values (v_id, ch.id, 'manual', ch.name, 'msg', jsonb_build_object('id', coalesce(nullif(v_phone, ''), v_id), 'name', v_name, 'avatar', ''),
      jsonb_build_object('text', coalesce(nullif(v_text, ''), 'Khách mới từ ' || ch.name), 'at', t, 'fromPage', false), t, t, case when p_by is null then 1 else 0 end, true,
      case when v_phone <> '' then array[v_phone] else '{}'::text[] end, v_phone <> '', v_phone, v_name, left(coalesce(p ->> 'address', ''), 300), '',
      nullif(p ->> 'assignee', ''), coalesce((select array_agg(x) from jsonb_array_elements_text(coalesce(p -> 'tags', '[]')) x), '{}'), t);
  else
    update conversations set last = jsonb_build_object('text', coalesce(nullif(v_text, ''), 'Khách quay lại'), 'at', t, 'fromPage', false), updated_at = t, need_reply = true,
      unread = unread + case when p_by is null then 1 else 0 end, last_customer_at = t where id = v_id;
  end if;
  insert into messages (conv_id, id, sender, text, at, by_user)
  values (v_id, 'l_' || t || '_' || substr(md5(random()::text), 1, 6), 'customer',
    btrim(coalesce(nullif(v_text, ''), 'Khách mới từ ' || ch.name) || case when coalesce(p ->> 'page', '') <> '' then E'\n(Trang: ' || left(p ->> 'page', 300) || ')' else '' end), t, p_by);
  return v_id;
end $$;

-- Nhân viên thêm khách vào kênh nhập tay. p = {channel_id, name, phone, address, text, assignee, tags}
create or replace function public.crm_lead_add(p jsonb) returns text language plpgsql security definer set search_path = public as $$
declare me text := public.my_username(); a text := nullif(p ->> 'assignee', '');
begin
  if me is null then raise exception 'Bạn chưa được vào mục Chăm sóc khách hàng'; end if;
  if not (public.perm('custEdit') or public.perm('reply')) then raise exception 'Bạn chưa được cấp quyền thêm khách'; end if;
  if a is not null and a <> me and not public.perm('assign') then raise exception 'Bạn không có quyền giao cho người khác'; end if;
  return public.crm_lead_make(p ->> 'channel_id', p || jsonb_build_object('assignee', coalesce(a, me)), me);
end $$;

-- Khách gửi form trên website (máy chủ inbox gọi, kiểm tra mã kênh)
create or replace function public.crm_lead_public(p_channel text, p_key text, p jsonb) returns text language plpgsql security definer set search_path = public as $$
declare k text; ag jsonb; rr int; cfg jsonb; v_id text; isnew boolean;
begin
  select data ->> 'lead_key' into k from secrets where channel_id = p_channel;
  if k is null or k <> coalesce(p_key, '') then raise exception 'Sai mã kênh'; end if;
  if not exists (select 1 from channels where id = p_channel and "on" and not removed) then raise exception 'Kênh đang tắt'; end if;
  isnew := not exists (select 1 from conversations where channel_id = p_channel and customer_phone <> '' and customer_phone = regexp_replace(coalesce(p ->> 'phone', ''), '\D', '', 'g'));
  v_id := public.crm_lead_make(p_channel, p - 'assignee' - 'tags', null);
  -- tự chia cho nhân viên như hội thoại Facebook
  if isnew then
    select value into cfg from settings where key = 'inbox' for update;
    ag := coalesce(cfg -> 'agents', '[]'::jsonb);
    if coalesce((cfg ->> 'autoAssign')::boolean, false) and jsonb_array_length(ag) > 0 then
      rr := coalesce((cfg ->> 'rr')::int, 0);
      update conversations set assignee = ag ->> (rr % jsonb_array_length(ag)) where id = v_id and assignee is null;
      update settings set value = value || jsonb_build_object('rr', rr + 1) where key = 'inbox';
    end if;
  end if;
  return v_id;
end $$;

-- Ghi chú chăm sóc vào hội thoại kênh nhập tay (thay cho "gửi tin")
create or replace function public.crm_note_add(p_conv text, p_text text) returns void language plpgsql security definer set search_path = public as $$
declare me text := public.my_username(); c conversations; t bigint := (extract(epoch from now()) * 1000)::bigint;
begin
  if me is null then raise exception 'Bạn chưa được vào mục Chăm sóc khách hàng'; end if;
  if not public.perm('reply') then raise exception 'Bạn chưa được cấp quyền trả lời khách'; end if;
  select * into c from conversations where id = p_conv;
  if not found or not public.can_see(c.assignee) then raise exception 'Không thấy hội thoại'; end if;
  if c.platform <> 'manual' then raise exception 'Hội thoại này gửi tin qua Facebook/Zalo, không ghi chú được'; end if;
  if coalesce(btrim(p_text), '') = '' then raise exception 'Nhập nội dung'; end if;
  insert into messages (conv_id, id, sender, text, at, by_user) values (p_conv, 'n_' || t || '_' || substr(md5(random()::text), 1, 6), 'page', left(btrim(p_text), 2000), t, me);
  update conversations set last = jsonb_build_object('text', left(btrim(p_text), 300), 'at', t, 'fromPage', true), updated_at = t, need_reply = false, unread = 0, replied_at = t where id = p_conv;
end $$;

revoke all on function public.crm_channel_add(jsonb), public.crm_channel_set(jsonb), public.crm_channel_key(text), public.crm_lead_add(jsonb), public.crm_note_add(text, text) from public, anon;
grant execute on function public.crm_channel_add(jsonb), public.crm_channel_set(jsonb), public.crm_channel_key(text), public.crm_lead_add(jsonb), public.crm_note_add(text, text) to authenticated, service_role;
revoke all on function public.crm_lead_make(text, jsonb, text), public.crm_lead_public(text, text, jsonb) from public, anon, authenticated;
grant execute on function public.crm_lead_make(text, jsonb, text), public.crm_lead_public(text, text, jsonb) to service_role;
