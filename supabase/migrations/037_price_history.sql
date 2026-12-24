-- 037: Lịch sử thay đổi giá (giá bán chung, giá vốn, giá trong bảng giá): ai đổi, lúc nào, từ giá nào sang giá nào
create table if not exists bh_price_history (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  product_id bigint not null,
  field text not null,            -- price | cost | pb
  pricebook_id bigint,
  old_value bigint,
  new_value bigint,
  staff text
);
create index if not exists bh_price_history_p on bh_price_history (product_id, created_at desc);
alter table bh_price_history enable row level security;
drop policy if exists bh_read on bh_price_history;
create policy bh_read on bh_price_history for select to authenticated using (bh_staff_ok() and (field <> 'cost' or bh_can('gia_von')));
grant select on bh_price_history to authenticated;
grant all on bh_price_history to service_role;
grant usage, select on sequence bh_price_history_id_seq to service_role;

create or replace function bh_price_log() returns trigger language plpgsql security definer set search_path = public as $$
declare u text := coalesce((select username from bh_staff where user_id = auth.uid()), '');
begin
  if tg_table_name = 'bh_products' then
    if tg_op = 'UPDATE' then
      if new.price is distinct from old.price then insert into bh_price_history (product_id, field, old_value, new_value, staff) values (new.id, 'price', old.price, new.price, u); end if;
      if new.cost is distinct from old.cost then insert into bh_price_history (product_id, field, old_value, new_value, staff) values (new.id, 'cost', old.cost, new.cost, u); end if;
    end if;
    return new;
  end if;
  if tg_op = 'DELETE' then
    insert into bh_price_history (product_id, field, pricebook_id, old_value, new_value, staff) values (old.product_id, 'pb', old.pricebook_id, old.price, null, u);
    return old;
  end if;
  if tg_op = 'INSERT' or new.price is distinct from old.price then
    insert into bh_price_history (product_id, field, pricebook_id, old_value, new_value, staff) values (new.product_id, 'pb', new.pricebook_id, case when tg_op = 'UPDATE' then old.price end, new.price, u);
  end if;
  return new;
end $$;

drop trigger if exists bh_price_log on bh_products;
create trigger bh_price_log after update of price, cost on bh_products for each row execute function bh_price_log();
drop trigger if exists bh_price_log on bh_pricebook_items;
create trigger bh_price_log after insert or update or delete on bh_pricebook_items for each row execute function bh_price_log();
