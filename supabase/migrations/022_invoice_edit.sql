-- Chi tiết hóa đơn: Lưu (đổi người bán, ngày bán, ghi chú) và Chỉnh sửa (sửa hàng: hủy hóa đơn cũ, lập hóa đơn mới trong 1 lần)

-- Lưu thông tin hóa đơn. Chủ / quản lý, hoặc nhân viên có quyền hủy hóa đơn.
create or replace function bh_invoice_update(p_id bigint, p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare me bh_staff; inv bh_invoices; v_staff text; v_at timestamptz;
begin
  me := bh_need(null);
  if not (me.role in ('owner', 'admin') or bh_can('huy')) then raise exception 'Bạn không có quyền sửa hóa đơn'; end if;
  select * into inv from bh_invoices where id = p_id for update;
  if not found then raise exception 'Không tìm thấy hóa đơn'; end if;
  if inv.status <> 'done' then raise exception 'Hóa đơn đã hủy, không sửa được'; end if;
  v_staff := coalesce(nullif(p ->> 'staff', ''), inv.staff);
  if not exists (select 1 from bh_staff where username = v_staff) then raise exception 'Không có nhân viên %', v_staff; end if;
  v_at := coalesce(nullif(p ->> 'created_at', '')::timestamptz, inv.created_at);
  if v_at > now() + interval '5 minutes' then raise exception 'Ngày bán không được sau thời điểm hiện tại'; end if;
  update bh_invoices set staff = v_staff, created_at = v_at, note = left(coalesce(p ->> 'note', inv.note), 1000) where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

-- Chỉnh sửa hàng trên hóa đơn: hủy hóa đơn cũ (trả hàng về kho, bỏ công nợ, phiếu thu) rồi lập hóa đơn mới từ màn hình bán hàng.
create or replace function bh_invoice_replace(p_old bigint, p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare me bh_staff; old bh_invoices; c jsonb;
begin
  me := bh_need('ban');
  select * into old from bh_invoices where id = p_old for update;
  if not found then raise exception 'Không tìm thấy hóa đơn cần sửa'; end if;
  if old.status <> 'done' then raise exception 'Hóa đơn % đã hủy', old.code; end if;
  perform bh_cancel_invoice(p_old);      -- kiểm tra quyền hủy, chưa trả hàng
  c := bh_checkout(p || jsonb_build_object('note', btrim('Sửa từ ' || old.code || '. ' || coalesce(p ->> 'note', ''))));
  update bh_invoices set note = btrim(note || ' (đã sửa thành ' || (c ->> 'code') || ')') where id = p_old;
  return c || jsonb_build_object('replaced', old.code);
end $$;

revoke all on function bh_invoice_update(bigint, jsonb), bh_invoice_replace(bigint, jsonb) from public, anon;
grant execute on function bh_invoice_update(bigint, jsonb), bh_invoice_replace(bigint, jsonb) to authenticated, service_role;
