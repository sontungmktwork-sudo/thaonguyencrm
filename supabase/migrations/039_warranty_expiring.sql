-- 039: Hàng sắp hết bảo hành (theo số tháng bảo hành của hàng hóa, tính từ ngày bán)
create or replace function bh_warranty_expiring(p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare res jsonb;
begin
  perform bh_need(null);
  select coalesce(jsonb_agg(x order by x ->> 'end'), '[]') into res from (
    select jsonb_build_object('invoice_id', i.id, 'invoice_code', i.code, 'sold_at', i.created_at, 'customer_id', i.customer_id, 'customer_name', i.customer_name,
      'phone', coalesce(c.phone, ''), 'product_id', p.id, 'product_name', it.name, 'qty', it.qty, 'serials', coalesce(it.serials, '[]'::jsonb), 'months', p.warranty_months,
      'end', ((i.created_at at time zone 'Asia/Ho_Chi_Minh')::date + make_interval(months => p.warranty_months))::date) x
    from bh_invoice_items it join bh_invoices i on i.id = it.invoice_id and i.status = 'done'
    join bh_products p on p.id = it.product_id and coalesce(p.warranty_months, 0) > 0
    left join bh_customers c on c.id = i.customer_id
    where ((i.created_at at time zone 'Asia/Ho_Chi_Minh')::date + make_interval(months => p.warranty_months))::date between current_date and current_date + greatest(p_days, 0)
    limit 2000) q;
  return res;
end $$;
grant execute on function bh_warranty_expiring(int) to authenticated;
