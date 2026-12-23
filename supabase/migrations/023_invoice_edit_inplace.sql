-- Chỉnh sửa hóa đơn giữ nguyên hóa đơn cũ (cùng mã, cùng ngày bán, cùng người bán):
-- hoàn kho + bỏ công nợ/phiếu thu cũ, tính lại hàng mới bằng đúng logic bán hàng, rồi ghi đè vào hóa đơn cũ.
create or replace function bh_invoice_edit(p_old bigint, p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare me bh_staff; old bh_invoices; nw bh_invoices; c jsonb; t0 timestamptz := now(); v_ref text;
begin
  me := bh_need('ban');
  select * into old from bh_invoices where id = p_old for update;
  if not found then raise exception 'Không tìm thấy hóa đơn cần sửa'; end if;
  if old.status <> 'done' then raise exception 'Hóa đơn % đã hủy, không sửa được', old.code; end if;
  if old.returned > 0 then raise exception 'Hóa đơn % đã có trả hàng, không sửa được', old.code; end if;
  -- 1) hoàn tác hóa đơn cũ (kho, công nợ, điểm, voucher, phiếu thu, serial) – kiểm tra quyền hủy
  perform bh_cancel_invoice(p_old);
  -- 2) lập tạm hóa đơn mới với hàng đã sửa (giá, khuyến mại, tồn kho, công nợ, phiếu thu tính như bán hàng)
  c := bh_checkout(p || jsonb_build_object('note', coalesce(p ->> 'note', old.note)));
  select * into nw from bh_invoices where id = (c ->> 'id')::bigint;
  -- 3) chuyển hàng + chứng từ của hóa đơn tạm sang hóa đơn cũ, xóa hóa đơn tạm
  delete from bh_invoice_items where invoice_id = old.id;
  update bh_invoice_items set invoice_id = old.id where invoice_id = nw.id;
  update bh_cash set ref = old.code where ref = nw.code;
  update bh_moves set ref = old.code where ref = nw.code;
  update bh_point_moves set ref = old.code where ref = nw.code;
  update bh_serials set invoice_code = old.code where invoice_code = nw.code;
  update bh_vouchers set invoice_code = old.code where invoice_code = nw.code;
  update bh_moves set kind = 'sua_ban' where ref = old.code and kind = 'huy_ban' and created_at >= t0;
  v_ref := nw.client_ref;
  delete from bh_invoices where id = nw.id;
  update bh_invoices set subtotal = nw.subtotal, discount = nw.discount, total = nw.total, paid = nw.paid, method = nw.method, cost_total = nw.cost_total,
    customer_id = nw.customer_id, customer_name = nw.customer_name, pricebook_id = nw.pricebook_id, ship_fee = nw.ship_fee, cod = nw.cod, delivery = nw.delivery,
    delivery_status = nw.delivery_status, shipper_id = nw.shipper_id, cod_collected = nw.cod_collected, promo_discount = nw.promo_discount, voucher_code = nw.voucher_code,
    voucher_discount = nw.voucher_discount, points_used = nw.points_used, points_discount = nw.points_discount, points_earned = nw.points_earned, surcharge = nw.surcharge,
    surcharges = nw.surcharges, payments = nw.payments, promos = nw.promos, note = nw.note, status = 'done', client_ref = coalesce(v_ref, client_ref)
  where id = old.id;
  -- trả lại số thứ tự hóa đơn vừa dùng tạm (nếu là số cuối cùng)
  update bh_counters set n = n - 1 where prefix = 'HD' and 'HD' || lpad(n::text, 6, '0') = nw.code;
  return jsonb_build_object('id', old.id, 'code', old.code, 'total', nw.total, 'cod', nw.cod, 'points', c -> 'points', 'edited', true);
end $$;
revoke all on function bh_invoice_edit(bigint, jsonb) from public, anon;
grant execute on function bh_invoice_edit(bigint, jsonb) to authenticated, service_role;
