-- Đợt 3: báo cáo xuất nhập tồn, hạn mức công nợ khách hàng

-- Xuất – nhập – tồn theo kỳ (p_branch null = tất cả chi nhánh)
create or replace function bh_stock_report(p_from date, p_to date, p_branch bigint default null) returns jsonb language plpgsql security definer set search_path = public as $$
declare tz text := 'Asia/Ho_Chi_Minh'; t0 timestamptz := (p_from::timestamp at time zone tz); t1 timestamptz := ((p_to + 1)::timestamp at time zone tz); gv boolean;
begin
  perform bh_need('baocao');
  gv := bh_can('gia_von');
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.name) from (
    select p.id, p.code, p.name, p.unit, p.category_id, case when gv then p.cost end cost,
      coalesce(sum(m.change) filter (where m.created_at < t0), 0) open,
      coalesce(sum(m.change) filter (where m.created_at >= t0 and m.created_at < t1 and m.change > 0), 0) qin,
      coalesce(-sum(m.change) filter (where m.created_at >= t0 and m.created_at < t1 and m.change < 0), 0) qout,
      coalesce(sum(m.change) filter (where m.created_at < t1), 0) close,
      coalesce((select jsonb_object_agg(k.kind, k.s) from (select mm.kind, sum(mm.change) s from bh_moves mm where mm.product_id = p.id and mm.created_at >= t0 and mm.created_at < t1
        and (p_branch is null or mm.branch_id = p_branch) group by mm.kind) k), '{}') kinds
    from bh_products p left join bh_moves m on m.product_id = p.id and m.created_at < t1 and (p_branch is null or m.branch_id = p_branch)
    where p.track_stock and p.kind = 'hang'
    group by p.id) x where x.open <> 0 or x.qin <> 0 or x.qout <> 0 or x.close <> 0), '[]');
end $$;

-- Hạn mức nợ của khách (null = không giới hạn)
alter table bh_customers add column if not exists debt_limit bigint;
do $$ declare d text; n text; begin
  d := pg_get_functiondef('bh_checkout(jsonb)'::regprocedure);
  n := replace(d, $x$    update bh_customers set debt = debt + (v_tot - v_dep - v_paid - v_cod), total_spent = total_spent + v_tot, total_gross = total_gross + v_tot, last_tx_at = now() where id = cust.id;$x$,
    $x$    update bh_customers set debt = debt + (v_tot - v_dep - v_paid - v_cod), total_spent = total_spent + v_tot, total_gross = total_gross + v_tot, last_tx_at = now() where id = cust.id;
    if cust.debt_limit is not null and (v_tot - v_dep - v_paid - v_cod) > 0 and (select debt from bh_customers where id = cust.id) > cust.debt_limit then
      raise exception 'Khách "%" vượt hạn mức nợ % (nợ sau hóa đơn này: %). Hãy thu thêm tiền hoặc tăng hạn mức.', cust.name,
        to_char(cust.debt_limit, 'FM999,999,999,999'), to_char((select debt from bh_customers where id = cust.id), 'FM999,999,999,999');
    end if;$x$);
  if n = d then raise exception 'Không vá được bh_checkout'; end if;
  execute n;
end $$;

revoke all on function bh_stock_report(date, date, bigint) from public, anon;
grant execute on function bh_stock_report(date, date, bigint) to authenticated, service_role;
