-- 033: Sửa lỗi
--  * Sổ nợ khách: hóa đơn giao hàng đã nhận tiền thu hộ (COD) bị trừ thêm một lần tiền COD
--  * Khóa sổ: vẫn cho nhận tiền thu hộ của vận đơn cũ (chỉ cộng vào "đã trả", không đổi hóa đơn)
CREATE OR REPLACE FUNCTION public.bh_debt_moves(p_type text, p_id bigint)
 RETURNS TABLE(t timestamp with time zone, code text, content text, delta bigint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select * from (
    select i.created_at, i.code, 'Bán hàng'::text, (i.total - i.paid - case when i.cod_collected then 0 else i.cod end)::bigint from bh_invoices i where p_type = 'kh' and i.customer_id = p_id and i.status = 'done'
    union all select r.created_at, r.code, 'Khách trả hàng', -(r.total - r.refund)::bigint from bh_returns r where p_type = 'kh' and r.customer_id = p_id
    union all select c.created_at, c.code, c.category, -c.amount::bigint from bh_cash c where c.status = 'done' and p_type = 'kh' and c.partner_type = 'kh' and c.partner_id = p_id and c.category = 'Thu nợ khách hàng'
    union all select w.returned_at, w.code, 'Phí bảo hành, sửa chữa', (w.fee - w.paid)::bigint from bh_warranty_claims w where p_type = 'kh' and w.customer_id = p_id and w.status = 'da_tra'
    -- Nhập hàng: tổng tiền trừ phần trả ngay lúc nhập; các lần trả thêm sau hiện thành dòng riêng đúng ngày trả
    union all select pu.created_at, pu.code, 'Nhập hàng', (pu.total - coalesce((select sum(c.amount) from bh_cash c where c.ref = pu.code and c.auto and c.status = 'done' and c.category = 'Chi tiền nhập hàng' and c.created_at = pu.created_at), 0))::bigint
      from bh_purchases pu where p_type = 'ncc' and pu.supplier_id = p_id and pu.status = 'done'
    union all select c.created_at, c.code, 'Thanh toán phiếu nhập ' || c.ref, -c.amount::bigint from bh_cash c join bh_purchases pu on pu.code = c.ref
      where p_type = 'ncc' and pu.supplier_id = p_id and pu.status = 'done' and c.auto and c.status = 'done' and c.category = 'Chi tiền nhập hàng' and c.created_at <> pu.created_at
    union all select pr.created_at, pr.code, 'Trả hàng nhập', -(pr.total - pr.received)::bigint from bh_purchase_returns pr where p_type = 'ncc' and pr.supplier_id = p_id and pr.status = 'done'
    union all select c.created_at, c.code, c.category, -c.amount::bigint from bh_cash c where c.status = 'done' and p_type = 'ncc' and c.partner_type = 'ncc' and c.partner_id = p_id and c.category = 'Trả nợ nhà cung cấp'
    union all select s.created_at, s.code, 'Mua dịch vụ', (s.total - s.paid)::bigint from bh_services s where p_type = 'ncc' and s.supplier_id = p_id and s.status = 'done'
    union all select a.created_at, a.code, 'Điều chỉnh công nợ' || case when a.note <> '' then ': ' || a.note else '' end, a.delta from bh_debt_adjusts a where a.partner_type = p_type and a.partner_id = p_id
  ) x(t, code, content, delta) where delta <> 0
$function$;

drop trigger if exists bh_lock on bh_invoices;
create trigger bh_lock before insert or update or delete on bh_invoices for each row execute function bh_lock_check('status', 'total', 'subtotal', 'discount', 'customer_id', 'created_at', 'staff');
