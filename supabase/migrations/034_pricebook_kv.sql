-- 034: Thiết lập giá giống KiotViet: bảng giá có thời gian hiệu lực, nhóm khách áp dụng; cập nhật giá hàng loạt theo công thức
alter table bh_pricebooks add column if not exists start_at timestamptz;
alter table bh_pricebooks add column if not exists end_at timestamptz;
alter table bh_pricebooks add column if not exists groups text[] not null default '{}';

-- p: { pricebook_id: null (= giá chung) | id, rows: [{ id: product_id, price }] }
create or replace function bh_price_bulk(p jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare me bh_staff; n int := 0; b bigint := nullif(p ->> 'pricebook_id', '')::bigint;
begin
  me := bh_need('hang');
  if b is not null and not exists (select 1 from bh_pricebooks where id = b) then raise exception 'Không tìm thấy bảng giá'; end if;
  if jsonb_array_length(coalesce(p -> 'rows', '[]')) > 20000 then raise exception 'Quá nhiều hàng'; end if;
  if b is null then
    update bh_products pr set price = greatest(0, (r ->> 'price')::bigint), updated_at = now()
      from jsonb_array_elements(p -> 'rows') r where pr.id = (r ->> 'id')::bigint;
    get diagnostics n = row_count;
  else
    insert into bh_pricebook_items (pricebook_id, product_id, price)
      select b, (r ->> 'id')::bigint, greatest(0, (r ->> 'price')::bigint) from jsonb_array_elements(p -> 'rows') r
      where exists (select 1 from bh_products where id = (r ->> 'id')::bigint)
    on conflict (pricebook_id, product_id) do update set price = excluded.price;
    get diagnostics n = row_count;
  end if;
  return n;
end $$;
grant execute on function bh_price_bulk(jsonb) to authenticated;
