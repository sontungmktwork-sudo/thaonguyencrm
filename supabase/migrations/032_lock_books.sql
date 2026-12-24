-- 032: Khóa sổ (như KiotViet): sau khi chủ cửa hàng khóa sổ đến ngày X, không ai thêm / sửa / hủy
-- chứng từ có ngày từ X trở về trước (hóa đơn, trả hàng, nhập hàng, trả hàng nhập, phiếu thu chi, xuất hủy, kiểm kho).
-- Ngày khóa sổ lưu ở bh_settings 'shop' -> lockDate (yyyy-mm-dd). Bỏ trống = không khóa.

create or replace function bh_lock_until() returns timestamptz language sql stable security definer set search_path = public as $$
  select ((nullif(value ->> 'lockDate', '')::date + 1)::timestamp at time zone 'Asia/Ho_Chi_Minh') from bh_settings where key = 'shop'
$$;

create or replace function bh_lock_check() returns trigger language plpgsql security definer set search_path = public as $$
declare lim timestamptz := bh_lock_until(); c text; o jsonb; n jsonb; msg text;
begin
  if lim is null or current_setting('bh.unlock', true) = '1' then return coalesce(new, old); end if;
  msg := 'Sổ đã khóa đến hết ngày ' || to_char(lim - interval '1 day', 'DD/MM/YYYY') || ' – không thêm, sửa, hủy được chứng từ trong thời gian này';
  if tg_op = 'INSERT' then
    if new.created_at < lim then raise exception '%', msg; end if;
    return new;
  elsif tg_op = 'DELETE' then
    if old.created_at < lim then raise exception '%', msg; end if;
    return old;
  end if;
  if new.created_at < lim and old.created_at >= lim then raise exception '%', msg; end if;
  if old.created_at < lim then
    o := to_jsonb(old); n := to_jsonb(new);
    foreach c in array tg_argv loop
      if (o -> c) is distinct from (n -> c) then raise exception '%', msg; end if;
    end loop;
  end if;
  return new;
end $$;

drop trigger if exists bh_lock on bh_invoices;
create trigger bh_lock before insert or update or delete on bh_invoices for each row execute function bh_lock_check('status', 'total', 'subtotal', 'discount', 'paid', 'customer_id', 'created_at', 'staff');
drop trigger if exists bh_lock on bh_returns;
create trigger bh_lock before insert or update or delete on bh_returns for each row execute function bh_lock_check('total', 'refund', 'customer_id', 'created_at');
drop trigger if exists bh_lock on bh_purchases;
create trigger bh_lock before insert or update or delete on bh_purchases for each row execute function bh_lock_check('status', 'total', 'subtotal', 'discount', 'supplier_id', 'created_at');
drop trigger if exists bh_lock on bh_purchase_returns;
create trigger bh_lock before insert or update or delete on bh_purchase_returns for each row execute function bh_lock_check('status', 'total', 'created_at');
drop trigger if exists bh_lock on bh_cash;
create trigger bh_lock before insert or update or delete on bh_cash for each row execute function bh_lock_check('status', 'amount', 'method', 'category', 'created_at');
drop trigger if exists bh_lock on bh_writeoffs;
create trigger bh_lock before insert or update or delete on bh_writeoffs for each row execute function bh_lock_check('status', 'created_at');
drop trigger if exists bh_lock on bh_checks;
create trigger bh_lock before insert or update or delete on bh_checks for each row execute function bh_lock_check('status', 'created_at');
