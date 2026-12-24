-- 029: Nhân viên & Hàng hóa giống KiotViet
--  * Hồ sơ nhân viên (mã NV, điện thoại, ngày sinh, giới tính, CCCD, địa chỉ, ngày vào làm, chức danh, ghi chú)
--  * Tạm ứng lương / thu hồi tạm ứng (phiếu chi/thu trong sổ quỹ, không tính vào kết quả kinh doanh)
--  * Hàng hóa: chuyển nhóm hàng, cập nhật vị trí cho nhiều hàng cùng lúc

alter table bh_staff add column if not exists profile jsonb not null default '{}';

create or replace function bh_staff_profile_save(p_username text, p_profile jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me bh_staff; pf jsonb := coalesce(p_profile, '{}'); c text;
begin
  me := bh_need(null);
  if not bh_is_admin() then raise exception 'Chỉ chủ / quản lý được sửa hồ sơ nhân viên'; end if;
  if not exists (select 1 from bh_staff where username = p_username) then raise exception 'Không tìm thấy nhân viên'; end if;
  c := nullif(btrim(pf ->> 'code'), '');
  if c is null then c := bh_code('NV'); end if;
  if exists (select 1 from bh_staff where username <> p_username and profile ->> 'code' = c) then raise exception 'Mã nhân viên % đã có người dùng', c; end if;
  pf := jsonb_strip_nulls(jsonb_build_object('code', c,
    'phone', left(btrim(coalesce(pf ->> 'phone', '')), 30), 'birthday', nullif(pf ->> 'birthday', ''), 'gender', nullif(pf ->> 'gender', ''),
    'id_no', left(btrim(coalesce(pf ->> 'id_no', '')), 30), 'address', left(coalesce(pf ->> 'address', ''), 300), 'start_date', nullif(pf ->> 'start_date', ''),
    'title', left(coalesce(pf ->> 'title', ''), 100), 'email', left(coalesce(pf ->> 'email', ''), 120), 'note', left(coalesce(pf ->> 'note', ''), 500)));
  update bh_staff set profile = pf where username = p_username;
  return pf;
end $$;
grant execute on function bh_staff_profile_save(text, jsonb) to authenticated;

-- Tạm ứng lương (chi) / thu hồi tạm ứng (thu). ref = 'NV:<tên đăng nhập>' để nhận ra của ai.
create or replace function bh_staff_advance(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me bh_staff; s bh_staff; amt bigint := (p ->> 'amount')::bigint; k text := coalesce(p ->> 'kind', 'tam_ung'); v_code text;
begin
  me := bh_need(null);
  if not bh_is_admin() then raise exception 'Chỉ chủ / quản lý được tạm ứng lương'; end if;
  select * into s from bh_staff where username = p ->> 'username';
  if not found then raise exception 'Không tìm thấy nhân viên'; end if;
  if amt is null or amt <= 0 then raise exception 'Số tiền phải lớn hơn 0'; end if;
  if k not in ('tam_ung', 'thu_hoi') then raise exception 'Loại phiếu không hợp lệ'; end if;
  v_code := bh_code(case k when 'tam_ung' then 'PC' else 'PT' end);
  insert into bh_cash (code, staff, kind, method, amount, category, partner_type, partner_name, ref, note, accounting, auto)
  values (v_code, me.username, case k when 'tam_ung' then 'chi' else 'thu' end, coalesce(nullif(p ->> 'method', ''), 'tien_mat'), amt,
    case k when 'tam_ung' then 'Tạm ứng lương' else 'Thu hồi tạm ứng' end, 'nv', s.name, 'NV:' || s.username, left(coalesce(p ->> 'note', ''), 300), false, false);
  return jsonb_build_object('code', v_code);
end $$;
grant execute on function bh_staff_advance(jsonb) to authenticated;

-- Số tạm ứng còn nợ của mỗi nhân viên = tạm ứng − thu hồi − đã trừ vào các bảng lương đã chốt
create or replace function bh_staff_advances() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare res jsonb;
begin
  perform bh_need(null);
  if not bh_is_admin() then raise exception 'Chỉ chủ / quản lý được xem'; end if;
  with c as (
    select substr(ref, 4) u, sum(case when category = 'Tạm ứng lương' then amount else -amount end) v
    from bh_cash where status = 'done' and ref like 'NV:%' and category in ('Tạm ứng lương', 'Thu hồi tạm ứng') group by 1
  ), d as (
    select r ->> 'username' u, sum(coalesce((r ->> 'adv')::bigint, 0)) v from bh_payrolls pr, jsonb_array_elements(pr.rows) r where pr.status = 'chot' group by 1
  )
  select coalesce(jsonb_object_agg(c.u, c.v - coalesce(d.v, 0)), '{}') into res from c left join d on d.u = c.u;
  return res;
end $$;
grant execute on function bh_staff_advances() to authenticated;

-- Hàng hóa: cập nhật hàng loạt nhóm hàng / vị trí
create or replace function bh_products_bulk(p jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare me bh_staff; n int; ids bigint[] := array(select (x)::bigint from jsonb_array_elements_text(coalesce(p -> 'ids', '[]')) x);
begin
  me := bh_need('hang');
  if coalesce(array_length(ids, 1), 0) = 0 then raise exception 'Chưa chọn hàng hóa'; end if;
  if p ? 'category_id' then
    if nullif(p ->> 'category_id', '') is not null and not exists (select 1 from bh_categories where id = (p ->> 'category_id')::bigint) then raise exception 'Không tìm thấy nhóm hàng'; end if;
    update bh_products set category_id = nullif(p ->> 'category_id', '')::bigint, updated_at = now() where id = any(ids);
  elsif p ? 'location' then
    update bh_products set location = left(coalesce(p ->> 'location', ''), 100), updated_at = now() where id = any(ids);
  else raise exception 'Chưa chọn nội dung cập nhật'; end if;
  get diagnostics n = row_count;
  return n;
end $$;
grant execute on function bh_products_bulk(jsonb) to authenticated;
