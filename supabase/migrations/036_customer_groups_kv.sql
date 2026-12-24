-- 036: Nhóm khách hàng giống KiotViet: giảm giá % theo nhóm, điều kiện tự động thêm khách vào nhóm
alter table bh_customer_groups add column if not exists discount_pct numeric not null default 0;
alter table bh_customer_groups add column if not exists rule jsonb not null default '{}';
create unique index if not exists bh_customer_groups_name on bh_customer_groups (name);

-- rule: { auto: true, min_total: đồng, min_count: số hóa đơn, days: chỉ tính N ngày gần đây (0 = toàn thời gian), remove: bỏ khách không còn đủ điều kiện, overwrite: chuyển cả khách đang ở nhóm khác }
create or replace function bh_group_refresh(p_id bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me bh_staff; g bh_customer_groups; r jsonb; mt numeric; mc int; dd int; v_from timestamptz; n_add int := 0; n_rm int := 0;
begin
  me := bh_need(null);
  if not (bh_can('khach') or bh_is_admin()) then raise exception 'Bạn không có quyền sửa nhóm khách hàng'; end if;
  select * into g from bh_customer_groups where id = p_id;
  if not found then raise exception 'Không tìm thấy nhóm'; end if;
  r := coalesce(g.rule, '{}');
  if not coalesce((r ->> 'auto')::boolean, false) then return jsonb_build_object('added', 0, 'removed', 0); end if;
  mt := coalesce((r ->> 'min_total')::numeric, 0); mc := coalesce((r ->> 'min_count')::int, 0); dd := coalesce((r ->> 'days')::int, 0);
  v_from := case when dd > 0 then now() - make_interval(days => dd) else '-infinity'::timestamptz end;
  create temp table if not exists _gm (id bigint primary key, ok boolean) on commit drop;
  delete from _gm;
  insert into _gm
    select c.id, (coalesce(s.tot, 0) >= mt and coalesce(s.cnt, 0) >= mc)
    from bh_customers c left join lateral (
      select sum(i.total - coalesce(i.returned, 0)) tot, count(*) cnt from bh_invoices i where i.customer_id = c.id and i.status = 'done' and i.created_at >= v_from) s on true;
  update bh_customers c set grp = g.name from _gm m
    where m.id = c.id and m.ok and coalesce(c.grp, '') <> g.name and (coalesce(c.grp, '') = '' or coalesce((r ->> 'overwrite')::boolean, false));
  get diagnostics n_add = row_count;
  if coalesce((r ->> 'remove')::boolean, false) then
    update bh_customers c set grp = '' from _gm m where m.id = c.id and not m.ok and c.grp = g.name;
    get diagnostics n_rm = row_count;
  end if;
  return jsonb_build_object('added', n_add, 'removed', n_rm);
end $$;
grant execute on function bh_group_refresh(bigint) to authenticated;

create or replace function bh_groups_refresh_all() returns jsonb
language plpgsql security definer set search_path = public as $$
declare g record; a int := 0; rm int := 0; x jsonb;
begin
  for g in select id from bh_customer_groups where coalesce((rule ->> 'auto')::boolean, false) order by id loop
    x := bh_group_refresh(g.id); a := a + (x ->> 'added')::int; rm := rm + (x ->> 'removed')::int;
  end loop;
  return jsonb_build_object('added', a, 'removed', rm);
end $$;
grant execute on function bh_groups_refresh_all() to authenticated;

CREATE OR REPLACE FUNCTION public.bh_promo_eval(p_items jsonb, p_customer bigint DEFAULT NULL::bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare tz text := 'Asia/Ho_Chi_Minh'; nowl timestamp := now() at time zone tz; v_grp text := ''; pr record; it jsonb; i int; n int := jsonb_array_length(coalesce(p_items, '[]'));
  ld numeric[]; lp bigint[]; d numeric; price numeric; q numeric; pid bigint; cat bigint; sub numeric := 0; times numeric; cq numeric;
  v_gpct numeric; v_gamt numeric; v_tp jsonb; v_left numeric; v_units numeric; best_inv numeric := 0; best_id bigint; best_name text; lines jsonb := '[]'; gifts jsonb := '[]'; applied jsonb := '[]'; v_tier jsonb; v_tamt numeric := 0;
begin
  if n = 0 then return jsonb_build_object('lines', '[]'::jsonb, 'invoice_discount', 0, 'gifts', '[]'::jsonb, 'applied', '[]'::jsonb); end if;
  if p_customer is not null then select coalesce(c.grp, '') into v_grp from bh_customers c where c.id = p_customer; end if;
  ld := array_fill(0::numeric, array[n]); lp := array_fill(null::bigint, array[n]);
  -- 1) giảm giá theo hàng
  for pr in select * from bh_promotions where active and kind in ('item_discount', 'qty_price') and (start_at is null or start_at <= now()) and (end_at is null or end_at >= now())
     and (cardinality(dows) = 0 or extract(isodow from nowl)::int = any(dows)) and (hour_from is null or extract(hour from nowl)::int >= hour_from) and (hour_to is null or extract(hour from nowl)::int < hour_to)
     and (cardinality(groups) = 0 or v_grp = any(groups)) loop
    for i in 1..n loop
      it := p_items -> (i - 1); pid := (it ->> 'product_id')::bigint; q := coalesce((it ->> 'qty')::numeric, 0); price := coalesce((it ->> 'price')::numeric, 0);
      if coalesce((it ->> 'gift')::boolean, false) then continue; end if;
      select category_id into cat from bh_products where id = pid;
      if (coalesce((pr.cond ->> 'all')::boolean, false) or coalesce(pr.cond -> 'product_ids', '[]') @> to_jsonb(pid) or (cat is not null and coalesce(pr.cond -> 'cat_ids', '[]') @> to_jsonb(cat)))
         and q >= coalesce((pr.cond ->> 'min_qty')::numeric, 0) then
        if pr.kind = 'qty_price' then
          -- giá bán theo số lượng mua: lấy bậc có số lượng lớn nhất mà dòng hàng đạt tới
          select t.v into v_tp from jsonb_array_elements(coalesce(pr.reward -> 'tiers', '[]')) t(v)
            where coalesce((t.v ->> 'min_qty')::numeric, 0) <= q order by (t.v ->> 'min_qty')::numeric desc limit 1;
          d := case when v_tp is null then 0 when v_tp ? 'pct' then round(price * (v_tp ->> 'pct')::numeric / 100) else greatest(price - coalesce((v_tp ->> 'price')::numeric, price), 0) end;
        else
        d := case when pr.reward ? 'pct' then round(price * (pr.reward ->> 'pct')::numeric / 100)
                  when pr.reward ? 'price' then greatest(price - (pr.reward ->> 'price')::numeric, 0)
                  else least(coalesce((pr.reward ->> 'amount')::numeric, 0), price) end;
        end if;
        if d > ld[i] then ld[i] := d; lp[i] := pr.id; end if;
      end if;
    end loop;
  end loop;
  -- 1b) mua hàng A giảm giá hàng B
  for pr in select * from bh_promotions where active and kind = 'buy_discount' and (start_at is null or start_at <= now()) and (end_at is null or end_at >= now())
     and (cardinality(dows) = 0 or extract(isodow from nowl)::int = any(dows)) and (hour_from is null or extract(hour from nowl)::int >= hour_from) and (hour_to is null or extract(hour from nowl)::int < hour_to)
     and (cardinality(groups) = 0 or v_grp = any(groups)) and (cond ->> 'product_id') is not null and (reward ->> 'product_id') is not null loop
    select coalesce(sum((e ->> 'qty')::numeric), 0) into cq from jsonb_array_elements(p_items) e where (e ->> 'product_id')::bigint = (pr.cond ->> 'product_id')::bigint and not coalesce((e ->> 'gift')::boolean, false);
    times := floor(cq / greatest(coalesce((pr.cond ->> 'qty')::numeric, 1), 0.001));
    if times <= 0 then continue; end if;
    v_left := case when coalesce((pr.reward ->> 'qty')::numeric, 0) > 0 then times * (pr.reward ->> 'qty')::numeric else null end;
    for i in 1..n loop
      it := p_items -> (i - 1); pid := (it ->> 'product_id')::bigint; q := coalesce((it ->> 'qty')::numeric, 0); price := coalesce((it ->> 'price')::numeric, 0);
      if coalesce((it ->> 'gift')::boolean, false) or pid <> (pr.reward ->> 'product_id')::bigint or q <= 0 then continue; end if;
      v_units := case when v_left is null then q else least(q, v_left) end;
      if v_units <= 0 then continue; end if;
      d := case when pr.reward ? 'pct' then round(price * (pr.reward ->> 'pct')::numeric / 100)
                when pr.reward ? 'price' then greatest(price - (pr.reward ->> 'price')::numeric, 0)
                else least(coalesce((pr.reward ->> 'amount')::numeric, 0), price) end;
      d := round(d * v_units / q);
      if d > ld[i] then ld[i] := d; lp[i] := pr.id; end if;
      if v_left is not null then v_left := v_left - v_units; end if;
    end loop;
  end loop;
  for i in 1..n loop
    it := p_items -> (i - 1);
    if coalesce((it ->> 'gift')::boolean, false) then continue; end if;
    sub := sub + (coalesce((it ->> 'price')::numeric, 0) - ld[i]) * coalesce((it ->> 'qty')::numeric, 0);
    if ld[i] > 0 then
      lines := lines || jsonb_build_object('i', i - 1, 'discount', ld[i], 'promo_id', lp[i]);
      if not applied @> jsonb_build_array(jsonb_build_object('id', lp[i])) then
        applied := applied || (select jsonb_build_object('id', id, 'name', name, 'kind', kind) from bh_promotions where id = lp[i]);
      end if;
    end if;
  end loop;
  -- 2) khuyến mại theo hóa đơn, mua X tặng Y
  for pr in select * from bh_promotions where active and kind in ('invoice_discount', 'invoice_gift', 'buy_get') and (start_at is null or start_at <= now()) and (end_at is null or end_at >= now())
     and (cardinality(dows) = 0 or extract(isodow from nowl)::int = any(dows)) and (hour_from is null or extract(hour from nowl)::int >= hour_from) and (hour_to is null or extract(hour from nowl)::int < hour_to)
     and (cardinality(groups) = 0 or v_grp = any(groups)) order by id loop
    if pr.kind = 'invoice_discount' and sub >= coalesce((pr.cond ->> 'min_total')::numeric, 0) then
      d := case when pr.reward ? 'pct' then round(sub * (pr.reward ->> 'pct')::numeric / 100) else coalesce((pr.reward ->> 'amount')::numeric, 0) end;
      if coalesce((pr.reward ->> 'max')::numeric, 0) > 0 then d := least(d, (pr.reward ->> 'max')::numeric); end if;
      d := least(d, sub);
      if d > best_inv then best_inv := d; best_id := pr.id; best_name := pr.name; end if;
    elsif pr.kind = 'invoice_gift' and sub >= coalesce((pr.cond ->> 'min_total')::numeric, 0) and (pr.reward ->> 'product_id') is not null then
      gifts := gifts || jsonb_build_object('product_id', (pr.reward ->> 'product_id')::bigint, 'qty', coalesce((pr.reward ->> 'qty')::numeric, 1), 'promo_id', pr.id);
      applied := applied || jsonb_build_object('id', pr.id, 'name', pr.name, 'kind', pr.kind);
    elsif pr.kind = 'buy_get' and (pr.cond ->> 'product_id') is not null and (pr.reward ->> 'product_id') is not null then
      select coalesce(sum((e ->> 'qty')::numeric), 0) into cq from jsonb_array_elements(p_items) e where (e ->> 'product_id')::bigint = (pr.cond ->> 'product_id')::bigint and not coalesce((e ->> 'gift')::boolean, false);
      times := floor(cq / greatest(coalesce((pr.cond ->> 'qty')::numeric, 1), 0.001));
      if coalesce((pr.reward ->> 'max_times')::numeric, 0) > 0 then times := least(times, (pr.reward ->> 'max_times')::numeric); end if;
      if times > 0 then
        gifts := gifts || jsonb_build_object('product_id', (pr.reward ->> 'product_id')::bigint, 'qty', times * coalesce((pr.reward ->> 'qty')::numeric, 1), 'promo_id', pr.id);
        applied := applied || jsonb_build_object('id', pr.id, 'name', pr.name, 'kind', pr.kind);
      end if;
    end if;
  end loop;
  if best_inv > 0 then applied := applied || jsonb_build_object('id', best_id, 'name', best_name, 'kind', 'invoice_discount', 'value', best_inv); end if;
  v_tier := bh_tier_of(p_customer);
  if v_tier is not null and coalesce((v_tier ->> 'pct')::numeric, 0) > 0 and sub - best_inv > 0 then
    v_tamt := round((sub - best_inv) * (v_tier ->> 'pct')::numeric / 100);
    best_inv := best_inv + v_tamt;
    applied := applied || jsonb_build_object('id', 0, 'name', 'Hạng ' || (v_tier ->> 'name') || ' giảm ' || (v_tier ->> 'pct') || '%', 'kind', 'tier', 'value', v_tamt);
  end if;
  -- giảm giá theo nhóm khách hàng (Nhóm khách hàng → Giảm giá %)
  if v_grp <> '' then
    select coalesce(discount_pct, 0) into v_gpct from bh_customer_groups where name = v_grp;
    if coalesce(v_gpct, 0) > 0 and sub - best_inv > 0 then
      v_gamt := round((sub - best_inv) * v_gpct / 100);
      best_inv := best_inv + v_gamt;
      applied := applied || jsonb_build_object('id', 0, 'name', 'Nhóm ' || v_grp || ' giảm ' || (case when v_gpct = trunc(v_gpct) then trunc(v_gpct)::text else v_gpct::text end) || '%', 'kind', 'group', 'value', v_gamt);
    end if;
  end if;
  return jsonb_build_object('lines', lines, 'invoice_discount', best_inv, 'invoice_promo', best_id, 'gifts', gifts, 'applied', applied, 'subtotal', sub);
end $function$;
