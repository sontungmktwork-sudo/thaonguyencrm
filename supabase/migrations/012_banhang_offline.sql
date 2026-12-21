-- Bán khi mất mạng: mỗi hóa đơn từ máy bán hàng có mã client_ref; gửi lại không tạo trùng
alter table bh_invoices add column if not exists client_ref text;
create unique index if not exists bh_invoices_client_ref on bh_invoices (client_ref) where client_ref is not null;
do $$ declare d text; n text; begin
  d := pg_get_functiondef('bh_checkout(jsonb)'::regprocedure);
  n := regexp_replace(d, E'\nbegin\n', E'\nbegin\n  if coalesce(p ->> ''client_ref'', '''') <> '''' then\n    select * into inv from bh_invoices where client_ref = p ->> ''client_ref'';\n    if found then return jsonb_build_object(''id'', inv.id, ''code'', inv.code, ''total'', inv.total, ''cod'', inv.cod, ''points'', inv.points_earned, ''dup'', true); end if;\n  end if;\n');
  n := replace(n, $x$  return jsonb_build_object('id', inv.id, 'code', inv.code, 'total', v_tot, 'cod', v_cod, 'points', v_earn);$x$,
    $x$  update bh_invoices set client_ref = left(nullif(p ->> 'client_ref', ''), 64) where id = inv.id;
  return jsonb_build_object('id', inv.id, 'code', inv.code, 'total', v_tot, 'cod', v_cod, 'points', v_earn);$x$);
  if n = d or position('client_ref = left' in n) = 0 or position('''dup'', true' in n) = 0 then raise exception 'Không vá được bh_checkout'; end if;
  execute n;
end $$;
