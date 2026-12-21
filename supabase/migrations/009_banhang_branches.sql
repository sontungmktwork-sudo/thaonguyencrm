-- Nhiều chi nhánh: tồn kho riêng, chứng từ gắn chi nhánh, chuyển hàng, báo cáo lọc theo chi nhánh
create table if not exists bh_branches (
  id bigserial primary key,
  name text not null,
  address text not null default '',
  phone text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now()
);
insert into bh_branches (name) select 'Chi nhánh trung tâm' where not exists (select 1 from bh_branches);

alter table bh_staff add column if not exists branch_id bigint references bh_branches on delete set null;
alter table bh_staff add column if not exists branches bigint[];   -- null = mọi chi nhánh

-- Chi nhánh đang làm việc: bh.branch (dùng nội bộ) > chi nhánh của nhân viên > chi nhánh đầu tiên
create or replace function bh_cur_branch() returns bigint language plpgsql stable security definer set search_path = public as $$
declare b bigint := nullif(current_setting('bh.branch', true), '')::bigint;
begin
  if b is not null then return b; end if;
  select s.branch_id into b from bh_staff s join bh_branches br on br.id = s.branch_id and br.active where s.user_id = auth.uid();
  if b is not null then return b; end if;
  return (select id from bh_branches where active order by id limit 1);
end $$;

create table if not exists bh_branch_stock (
  branch_id bigint not null references bh_branches on delete cascade,
  product_id bigint not null references bh_products on delete cascade,
  stock numeric(14,3) not null default 0,
  primary key (branch_id, product_id)
);
-- Tồn hiện có chuyển hết về chi nhánh đầu tiên
insert into bh_branch_stock (branch_id, product_id, stock)
select (select min(id) from bh_branches), id, stock from bh_products where stock <> 0
on conflict do nothing;

-- Gắn chi nhánh cho chứng từ
do $$ declare t text; d bigint := (select min(id) from bh_branches); begin
  foreach t in array array['bh_invoices','bh_returns','bh_purchases','bh_orders','bh_cash','bh_moves','bh_checks','bh_writeoffs','bh_purchase_returns','bh_purchase_orders','bh_services','bh_input_invoices'] loop
    execute format('alter table %I add column if not exists branch_id bigint references bh_branches', t);
    execute format('update %I set branch_id = %s where branch_id is null', t, d);
    execute format('alter table %I alter column branch_id set default bh_cur_branch()', t);
    execute format('create index if not exists %I on %I (branch_id)', t || '_br', t);
  end loop;
end $$;

-- Mỗi dòng thẻ kho cập nhật tồn của chi nhánh; "after" = tồn chi nhánh sau giao dịch
create or replace function bh_move_branch() returns trigger language plpgsql security definer set search_path = public as $$
declare st numeric; neg boolean;
begin
  new.branch_id := coalesce(new.branch_id, bh_cur_branch());
  insert into bh_branch_stock as b (branch_id, product_id, stock) values (new.branch_id, new.product_id, new.change)
  on conflict (branch_id, product_id) do update set stock = b.stock + excluded.stock
  returning stock into st;
  if new.change < 0 and new.kind in ('ban', 'xuat_huy', 'xuat_noibo', 'tra_ncc', 'chuyen_di') and st < 0 then
    neg := coalesce((select (value ->> 'allowNegative')::boolean from bh_settings where key = 'shop'), true);
    if not neg then
      raise exception 'Không đủ hàng "%" tại chi nhánh này: còn %', (select name from bh_products where id = new.product_id),
        trim(trailing '.' from trim(trailing '0' from (st - new.change)::text));
    end if;
  end if;
  new.after := st;
  return new;
end $$;
drop trigger if exists bh_moves_branch on bh_moves;
create trigger bh_moves_branch before insert on bh_moves for each row execute function bh_move_branch();

-- Hàng mới tạo không qua bh_moves (tồn đầu = 0) thì thôi; tồn đầu > 0 đã ghi thẻ kho 'khoi_tao' → trigger trên lo.

-- Kiểm kho: so với tồn của chi nhánh
create or replace function bh_stock_check(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare me bh_staff; it jsonb; pr bh_products; a numeric; bs numeric; df numeric; arr jsonb := '[]'; dq numeric := 0; dv bigint := 0; v_code text; br bigint := bh_cur_branch();
begin
  me := bh_need('hang');
  v_code := bh_code('KK');
  for it in select * from jsonb_array_elements(coalesce(p -> 'items','[]')) loop
    select * into pr from bh_products where id = (it ->> 'product_id')::bigint and track_stock for update;
    if not found then continue; end if;
    a := (it ->> 'actual')::numeric;
    if a is null or a < 0 then raise exception 'Số thực tế của "%" không hợp lệ', pr.name; end if;
    bs := coalesce((select stock from bh_branch_stock where branch_id = br and product_id = pr.id), 0);
    df := a - bs;
    arr := arr || jsonb_build_object('product_id', pr.id, 'code', pr.code, 'name', pr.name, 'unit', pr.unit, 'before', bs, 'actual', a, 'diff', df);
    if df <> 0 then perform bh_move(pr.id, df, 'kiem', v_code, me.username, coalesce(p ->> 'note','')); end if;
    dq := dq + df; dv := dv + round(df * pr.cost);
  end loop;
  if jsonb_array_length(arr) = 0 then raise exception 'Chưa có hàng để kiểm'; end if;
  insert into bh_checks (code, staff, items, diff_qty, diff_value, note) values (v_code, me.username, arr, dq, dv, left(coalesce(p ->> 'note',''), 500));
  return jsonb_build_object('code', v_code, 'diff_qty', dq, 'diff_value', dv);
end $$;

-- Đổi chi nhánh làm việc
create or replace function bh_set_branch(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
declare me bh_staff;
begin
  me := bh_need(null);
  if not exists (select 1 from bh_branches where id = p_id and active) then raise exception 'Chi nhánh không tồn tại hoặc đã ngừng'; end if;
  if me.role <> 'owner' and me.branches is not null and not (p_id = any (me.branches)) then raise exception 'Bạn không được làm việc ở chi nhánh này'; end if;
  update bh_staff set branch_id = p_id where username = me.username;
end $$;

-- Quản lý chi nhánh (chủ / quản lý)
create or replace function bh_branch_save(p jsonb) returns bigint language plpgsql security definer set search_path = public as $$
declare me bh_staff; v_id bigint := nullif(p ->> 'id', '')::bigint; v_name text := btrim(coalesce(p ->> 'name', ''));
begin
  me := bh_need(null);
  if me.role not in ('owner', 'admin') then raise exception 'Chỉ chủ / quản lý được sửa chi nhánh'; end if;
  if v_name = '' then raise exception 'Chưa nhập tên chi nhánh'; end if;
  if v_id is null then
    insert into bh_branches (name, address, phone) values (left(v_name, 120), left(coalesce(p ->> 'address', ''), 300), left(coalesce(p ->> 'phone', ''), 30)) returning id into v_id;
  else
    if coalesce((p ->> 'active')::boolean, true) = false and (select count(*) from bh_branches where active and id <> v_id) = 0 then
      raise exception 'Phải còn ít nhất một chi nhánh đang hoạt động';
    end if;
    update bh_branches set name = left(v_name, 120), address = left(coalesce(p ->> 'address', ''), 300), phone = left(coalesce(p ->> 'phone', ''), 30),
      active = coalesce((p ->> 'active')::boolean, true) where id = v_id;
    if not found then raise exception 'Không tìm thấy chi nhánh'; end if;
  end if;
  return v_id;
end $$;

create or replace function bh_staff_branches(p_user text, p_ids bigint[]) returns void language plpgsql security definer set search_path = public as $$
declare me bh_staff; t bh_staff;
begin
  me := bh_need(null);
  if me.role not in ('owner', 'admin') then raise exception 'Chỉ chủ / quản lý được phân chi nhánh'; end if;
  select * into t from bh_staff where username = p_user;
  if not found then raise exception 'Không tìm thấy nhân viên'; end if;
  if t.role = 'owner' then return; end if;
  if t.role = 'admin' and me.role <> 'owner' then raise exception 'Chỉ chủ được sửa tài khoản Quản lý'; end if;
  update bh_staff set branches = case when p_ids is null or cardinality(p_ids) = 0 then null else p_ids end,
    branch_id = case when p_ids is null or cardinality(p_ids) = 0 or branch_id = any (p_ids) then branch_id else p_ids[1] end
  where username = p_user;
end $$;

-- ---------------- CHUYỂN HÀNG ----------------
create table if not exists bh_transfers (
  id bigserial primary key,
  code text not null unique,
  created_at timestamptz not null default now(),
  from_branch bigint not null references bh_branches,
  to_branch bigint not null references bh_branches,
  status text not null default 'tam' check (status in ('tam', 'dang_chuyen', 'da_nhan', 'huy')),
  items jsonb not null default '[]',   -- [{product_id, code, name, unit, qty, recv, cost}]
  total_qty numeric(14,3) not null default 0,
  total_value bigint not null default 0,
  recv_qty numeric(14,3) not null default 0,
  staff text not null default '',
  recv_staff text not null default '',
  sent_at timestamptz,
  recv_at timestamptz,
  note text not null default '',
  recv_note text not null default ''
);

create or replace function bh_transfer_save(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare me bh_staff; v_id bigint := nullif(p ->> 'id', '')::bigint; r bh_transfers; it jsonb; pr bh_products; q numeric;
  arr jsonb := '[]'; tq numeric := 0; tv bigint := 0; v_from bigint; v_to bigint := (p ->> 'to_branch')::bigint; v_send boolean := coalesce((p ->> 'send')::boolean, false);
begin
  me := bh_need('hang');
  if v_id is not null then
    select * into r from bh_transfers where id = v_id for update;
    if not found or r.status <> 'tam' then raise exception 'Chỉ sửa được phiếu tạm'; end if;
    v_from := r.from_branch;
  else v_from := bh_cur_branch(); end if;
  if v_to is null or not exists (select 1 from bh_branches where id = v_to and active) then raise exception 'Chưa chọn chi nhánh nhận'; end if;
  if v_to = v_from then raise exception 'Chi nhánh nhận phải khác chi nhánh chuyển'; end if;
  for it in select * from jsonb_array_elements(coalesce(p -> 'items', '[]')) loop
    select * into pr from bh_products where id = (it ->> 'product_id')::bigint;
    if not found or pr.kind <> 'hang' or not pr.track_stock then continue; end if;
    q := coalesce((it ->> 'qty')::numeric, 0);
    if q <= 0 then continue; end if;
    arr := arr || jsonb_build_object('product_id', pr.id, 'code', pr.code, 'name', pr.name, 'unit', pr.unit, 'qty', q, 'recv', q, 'cost', pr.cost);
    tq := tq + q; tv := tv + round(q * pr.cost);
  end loop;
  if jsonb_array_length(arr) = 0 then raise exception 'Chưa có hàng để chuyển'; end if;
  if v_id is null then
    insert into bh_transfers (code, from_branch, to_branch, items, total_qty, total_value, staff, note)
    values (bh_code('CH'), v_from, v_to, arr, tq, tv, me.username, left(coalesce(p ->> 'note', ''), 500)) returning * into r;
  else
    update bh_transfers set to_branch = v_to, items = arr, total_qty = tq, total_value = tv, note = left(coalesce(p ->> 'note', ''), 500) where id = v_id returning * into r;
  end if;
  if v_send then
    perform set_config('bh.branch', r.from_branch::text, true);
    for it in select * from jsonb_array_elements(r.items) loop
      perform bh_move((it ->> 'product_id')::bigint, -(it ->> 'qty')::numeric, 'chuyen_di', r.code, me.username, '');
    end loop;
    perform set_config('bh.branch', '', true);
    update bh_transfers set status = 'dang_chuyen', sent_at = now() where id = r.id;
  end if;
  return jsonb_build_object('id', r.id, 'code', r.code);
end $$;

-- Nhận hàng: p = {id, items:[{product_id, recv}], note}
create or replace function bh_transfer_receive(p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare me bh_staff; r bh_transfers; it jsonb; arr jsonb := '[]'; q numeric; rq numeric := 0;
begin
  me := bh_need('hang');
  select * into r from bh_transfers where id = (p ->> 'id')::bigint for update;
  if not found or r.status <> 'dang_chuyen' then raise exception 'Phiếu không ở trạng thái đang chuyển'; end if;
  if me.role <> 'owner' and me.branches is not null and not (r.to_branch = any (me.branches)) then raise exception 'Bạn không làm việc ở chi nhánh nhận'; end if;
  perform set_config('bh.branch', r.to_branch::text, true);
  for it in select * from jsonb_array_elements(r.items) loop
    q := coalesce((select (x ->> 'recv')::numeric from jsonb_array_elements(coalesce(p -> 'items', '[]')) x where (x ->> 'product_id') = (it ->> 'product_id') limit 1), (it ->> 'qty')::numeric);
    if q < 0 then raise exception 'Số nhận không hợp lệ'; end if;
    if q > 0 then perform bh_move((it ->> 'product_id')::bigint, q, 'chuyen_den', r.code, me.username, ''); end if;
    arr := arr || jsonb_set(it, '{recv}', to_jsonb(q));
    rq := rq + q;
  end loop;
  perform set_config('bh.branch', '', true);
  update bh_transfers set status = 'da_nhan', items = arr, recv_qty = rq, recv_staff = me.username, recv_at = now(), recv_note = left(coalesce(p ->> 'note', ''), 500) where id = r.id;
end $$;

create or replace function bh_transfer_cancel(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
declare me bh_staff; r bh_transfers; it jsonb;
begin
  me := bh_need('hang');
  select * into r from bh_transfers where id = p_id for update;
  if not found or r.status not in ('tam', 'dang_chuyen') then raise exception 'Không hủy được phiếu này'; end if;
  if r.status = 'dang_chuyen' then   -- trả hàng về chi nhánh chuyển
    perform set_config('bh.branch', r.from_branch::text, true);
    for it in select * from jsonb_array_elements(r.items) loop
      perform bh_move((it ->> 'product_id')::bigint, (it ->> 'qty')::numeric, 'huy_chuyen', r.code, me.username, '');
    end loop;
    perform set_config('bh.branch', '', true);
  end if;
  update bh_transfers set status = 'huy' where id = p_id;
end $$;

-- ---------------- BÁO CÁO THEO CHI NHÁNH ----------------
-- View lọc theo bh.rb (đặt bởi các hàm bọc bên dưới); không cấp quyền đọc trực tiếp
do $$ declare t text; begin
  foreach t in array array['bh_invoices','bh_returns','bh_purchases','bh_cash','bh_orders','bh_purchase_returns','bh_writeoffs'] loop
    execute format('create or replace view %I as select * from %I where nullif(current_setting(''bh.rb'', true), '''') is null or branch_id = nullif(current_setting(''bh.rb'', true), '''')::bigint',
      'bh_v_' || substr(t, 4), t);
    execute format('revoke all on %I from public, anon, authenticated', 'bh_v_' || substr(t, 4));
    execute format('grant select on %I to service_role', 'bh_v_' || substr(t, 4));
  end loop;
end $$;

-- Viết lại các hàm báo cáo để đọc qua view lọc chi nhánh
do $$ declare f text; d text; begin
  foreach f in array array['bh_dashboard(integer)','bh_report(date,date)','bh_report2(date,date)','bh_report_tx(date,date)','bh_sales_qty(integer)','bh_commission_report(date,date)','bh_cash_sum(timestamptz,text)'] loop
    d := pg_get_functiondef(f::regprocedure);
    d := regexp_replace(d, '\mbh_(invoices|returns|purchases|cash|orders|purchase_returns|writeoffs)\M', 'bh_v_\1', 'g');
    execute d;
  end loop;
end $$;

-- Hàm bọc có thêm p_branch (null = tất cả chi nhánh)
create or replace function bh_dashboard(p_days integer, p_branch bigint) returns jsonb language plpgsql security definer set search_path = public as $$
begin perform set_config('bh.rb', coalesce(p_branch::text, ''), true); return bh_dashboard(p_days); end $$;
create or replace function bh_report(p_from date, p_to date, p_branch bigint) returns jsonb language plpgsql security definer set search_path = public as $$
begin perform set_config('bh.rb', coalesce(p_branch::text, ''), true); return bh_report(p_from, p_to); end $$;
create or replace function bh_report2(p_from date, p_to date, p_branch bigint) returns jsonb language plpgsql security definer set search_path = public as $$
begin perform set_config('bh.rb', coalesce(p_branch::text, ''), true); return bh_report2(p_from, p_to); end $$;
create or replace function bh_commission_report(p_from date, p_to date, p_branch bigint) returns jsonb language plpgsql security definer set search_path = public as $$
begin perform set_config('bh.rb', coalesce(p_branch::text, ''), true); return bh_commission_report(p_from, p_to); end $$;
create or replace function bh_report_tx(p_from date, p_to date, p_branch bigint) returns jsonb language plpgsql security definer set search_path = public as $$
begin perform set_config('bh.rb', coalesce(p_branch::text, ''), true); return bh_report_tx(p_from, p_to); end $$;
create or replace function bh_sales_qty(p_days integer, p_branch bigint) returns jsonb language plpgsql security definer set search_path = public as $$
begin perform set_config('bh.rb', coalesce(p_branch::text, ''), true); return bh_sales_qty(p_days); end $$;
create or replace function bh_cash_sum(p_before timestamptz, p_method text, p_branch bigint) returns bigint language plpgsql security definer set search_path = public as $$
begin perform set_config('bh.rb', coalesce(p_branch::text, ''), true); return bh_cash_sum(p_before, p_method); end $$;

-- ---------------- QUYỀN ----------------
do $$ declare t text; begin
  foreach t in array array['bh_branches','bh_branch_stock','bh_transfers'] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on %I from anon, authenticated', t);
    execute format('grant all on %I to service_role', t);
    execute format('grant select on %I to authenticated', t);
    execute format('drop policy if exists bh_read on %I', t);
    execute format('create policy bh_read on %I for select to authenticated using (bh_staff_ok())', t);
  end loop;
  foreach t in array array['bh_branches','bh_transfers'] loop
    execute format('drop trigger if exists bh_audit on %I', t);
    execute format('create trigger bh_audit after insert or update or delete on %I for each row execute function bh_audit_trg()', t);
  end loop;
end $$;
do $$ declare q text; begin
  for q in select sequence_name from information_schema.sequences where sequence_schema = 'public' and sequence_name like 'bh\_%' loop
    execute format('grant usage, select on sequence %I to authenticated', q);
  end loop;
end $$;
do $$ declare f text; begin
  foreach f in array array['bh_set_branch(bigint)','bh_branch_save(jsonb)','bh_staff_branches(text,bigint[])','bh_transfer_save(jsonb)','bh_transfer_receive(jsonb)','bh_transfer_cancel(bigint)',
    'bh_dashboard(integer,bigint)','bh_report(date,date,bigint)','bh_report2(date,date,bigint)','bh_commission_report(date,date,bigint)','bh_report_tx(date,date,bigint)','bh_sales_qty(integer,bigint)','bh_cur_branch()','bh_cash_sum(timestamptz,text,bigint)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
  foreach f in array array['bh_move_branch()'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
