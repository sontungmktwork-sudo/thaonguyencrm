-- Đợt 5: sản xuất (định lượng), chốt ca tiền két, lịch sử đăng nhập

-- ---------------- SẢN XUẤT ----------------
create table if not exists bh_boms (
  product_id bigint not null references bh_products on delete cascade,
  material_id bigint not null references bh_products on delete cascade,
  qty numeric(14,4) not null check (qty > 0),
  primary key (product_id, material_id)
);
create table if not exists bh_productions (
  id bigserial primary key,
  code text not null unique,
  created_at timestamptz not null default now(),
  branch_id bigint references bh_branches default bh_cur_branch(),
  staff text not null default '',
  product_id bigint references bh_products on delete set null,
  product_name text not null default '',
  unit text not null default '',
  qty numeric(14,3) not null,
  total_cost bigint not null default 0,
  materials jsonb not null default '[]',
  status text not null default 'done' check (status in ('done', 'cancelled')),
  note text not null default ''
);
drop trigger if exists bh_productions_code on bh_productions;
create trigger bh_productions_code before insert on bh_productions for each row execute function bh_autocode('SX');

create or replace function bh_bom_save(p_product bigint, p_items jsonb) returns void language plpgsql security definer set search_path = public as $$
declare me bh_staff; it jsonb;
begin
  me := bh_need('hang');
  if not exists (select 1 from bh_products where id = p_product and kind = 'hang') then raise exception 'Chỉ đặt định lượng cho hàng hóa thường'; end if;
  delete from bh_boms where product_id = p_product;
  for it in select * from jsonb_array_elements(coalesce(p_items, '[]')) loop
    if (it ->> 'material_id')::bigint = p_product then raise exception 'Nguyên liệu không được trùng với thành phẩm'; end if;
    if coalesce((it ->> 'qty')::numeric, 0) > 0 then
      insert into bh_boms (product_id, material_id, qty) values (p_product, (it ->> 'material_id')::bigint, (it ->> 'qty')::numeric)
      on conflict (product_id, material_id) do update set qty = excluded.qty;
    end if;
  end loop;
end $$;

-- p = {product_id, qty, note, materials?: [{material_id, qty}]}  (không gửi materials = theo định lượng × số lượng)
create or replace function bh_produce(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare me bh_staff; pr bh_products; mt bh_products; q numeric := (p ->> 'qty')::numeric; it jsonb; mq numeric; arr jsonb := '[]'; tot bigint := 0; v_code text; r record;
begin
  me := bh_need('hang');
  select * into pr from bh_products where id = (p ->> 'product_id')::bigint for update;
  if not found or pr.kind <> 'hang' or not pr.track_stock then raise exception 'Chọn thành phẩm là hàng hóa có theo dõi tồn kho'; end if;
  if q is null or q <= 0 then raise exception 'Số lượng sản xuất phải lớn hơn 0'; end if;
  v_code := bh_code('SX');
  for r in select coalesce((x ->> 'material_id')::bigint, 0) mid, (x ->> 'qty')::numeric mqty from jsonb_array_elements(case when jsonb_typeof(p -> 'materials') = 'array' and jsonb_array_length(p -> 'materials') > 0 then p -> 'materials'
            else (select coalesce(jsonb_agg(jsonb_build_object('material_id', material_id, 'qty', qty * q)), '[]') from bh_boms where product_id = pr.id) end) x loop
    if r.mqty is null or r.mqty <= 0 then continue; end if;
    select * into mt from bh_products where id = r.mid for update;
    if not found then raise exception 'Nguyên liệu không còn trong danh sách'; end if;
    if mt.id = pr.id then raise exception 'Nguyên liệu không được trùng với thành phẩm'; end if;
    perform bh_move(mt.id, -r.mqty, 'sx_xuat', v_code, me.username, 'Sản xuất ' || pr.name);
    arr := arr || jsonb_build_object('material_id', mt.id, 'code', mt.code, 'name', mt.name, 'unit', mt.unit, 'qty', r.mqty, 'cost', mt.cost);
    tot := tot + round(r.mqty * mt.cost);
  end loop;
  if jsonb_array_length(arr) = 0 then raise exception 'Thành phẩm chưa có định lượng nguyên liệu'; end if;
  -- giá vốn bình quân của thành phẩm
  update bh_products set cost = case when stock > 0 then round((stock * cost + tot) / (stock + q)) else round(tot / q) end where id = pr.id;
  perform bh_move(pr.id, q, 'sx_nhap', v_code, me.username, '');
  insert into bh_productions (code, staff, product_id, product_name, unit, qty, total_cost, materials, note)
  values (v_code, me.username, pr.id, pr.name, pr.unit, q, tot, arr, left(coalesce(p ->> 'note', ''), 500));
  return jsonb_build_object('code', v_code, 'total_cost', tot, 'unit_cost', round(tot / q));
end $$;

create or replace function bh_produce_cancel(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
declare me bh_staff; r bh_productions; it jsonb;
begin
  me := bh_need('hang');
  select * into r from bh_productions where id = p_id for update;
  if not found or r.status <> 'done' then raise exception 'Phiếu không còn hiệu lực'; end if;
  perform set_config('bh.branch', r.branch_id::text, true);
  if r.product_id is not null then perform bh_move(r.product_id, -r.qty, 'huy_sx', r.code, me.username, ''); end if;
  for it in select * from jsonb_array_elements(r.materials) loop
    perform bh_move((it ->> 'material_id')::bigint, (it ->> 'qty')::numeric, 'huy_sx', r.code, me.username, '');
  end loop;
  perform set_config('bh.branch', '', true);
  update bh_productions set status = 'cancelled' where id = p_id;
end $$;

-- Chặn âm kho khi xuất nguyên liệu sản xuất (theo thiết lập "cho phép bán khi hết tồn")
create or replace function bh_move_branch() returns trigger language plpgsql security definer set search_path = public as $$
declare st numeric; neg boolean;
begin
  new.branch_id := coalesce(new.branch_id, bh_cur_branch());
  insert into bh_branch_stock as b (branch_id, product_id, stock) values (new.branch_id, new.product_id, new.change)
  on conflict (branch_id, product_id) do update set stock = b.stock + excluded.stock
  returning stock into st;
  if new.change < 0 and new.kind in ('ban', 'xuat_huy', 'xuat_noibo', 'tra_ncc', 'chuyen_di', 'sx_xuat') and st < 0 then
    neg := coalesce((select (value ->> 'allowNegative')::boolean from bh_settings where key = 'shop'), true);
    if not neg then
      raise exception 'Không đủ hàng "%" tại chi nhánh này: còn %', (select name from bh_products where id = new.product_id),
        trim(trailing '.' from trim(trailing '0' from (st - new.change)::text));
    end if;
  end if;
  new.after := st;
  if (select track_lot from bh_products where id = new.product_id) then
    new.lots := bh_lot_apply(new.product_id, new.branch_id, new.change, new.ref);
  end if;
  return new;
end $$;

-- ---------------- CHỐT CA TIỀN KÉT ----------------
create table if not exists bh_cash_shifts (
  id bigserial primary key,
  code text not null unique,
  branch_id bigint references bh_branches default bh_cur_branch(),
  staff text not null default '',
  opened_at timestamptz not null default now(),
  opening bigint not null default 0,
  closed_at timestamptz,
  close_staff text not null default '',
  cash_in bigint not null default 0,
  cash_out bigint not null default 0,
  expected bigint not null default 0,
  counted bigint,
  diff bigint,
  handover bigint not null default 0,
  denoms jsonb not null default '{}',
  status text not null default 'open' check (status in ('open', 'closed')),
  note text not null default ''
);
drop trigger if exists bh_cash_shifts_code on bh_cash_shifts;
create trigger bh_cash_shifts_code before insert on bh_cash_shifts for each row execute function bh_autocode('CA');
create unique index if not exists bh_cash_shifts_open on bh_cash_shifts (branch_id) where status = 'open';

create or replace function bh_shift_open(p_opening bigint, p_note text default '') returns jsonb language plpgsql security definer set search_path = public as $$
declare me bh_staff; r bh_cash_shifts;
begin
  me := bh_need('ban');
  if exists (select 1 from bh_cash_shifts where branch_id = bh_cur_branch() and status = 'open') then raise exception 'Chi nhánh đang có ca chưa chốt'; end if;
  insert into bh_cash_shifts (staff, opening, note) values (me.username, greatest(coalesce(p_opening, 0), 0), left(coalesce(p_note, ''), 300)) returning * into r;
  return to_jsonb(r);
end $$;

-- Ca đang mở + tiền mặt thu / chi từ lúc mở ca
create or replace function bh_shift_current() returns jsonb language plpgsql security definer set search_path = public as $$
declare me bh_staff; r bh_cash_shifts; ci bigint; co bigint; n int;
begin
  me := bh_need(null);
  select * into r from bh_cash_shifts where branch_id = bh_cur_branch() and status = 'open';
  if not found then return null; end if;
  select coalesce(sum(amount) filter (where kind = 'thu'), 0), coalesce(sum(amount) filter (where kind = 'chi'), 0), count(*) into ci, co, n
    from bh_cash where status = 'done' and method = 'tien_mat' and created_at >= r.opened_at and branch_id = r.branch_id;
  return to_jsonb(r) || jsonb_build_object('cash_in', ci, 'cash_out', co, 'expected', r.opening + ci - co, 'count', n,
    'sales', (select jsonb_build_object('count', count(*), 'total', coalesce(sum(total), 0)) from bh_invoices where status = 'done' and created_at >= r.opened_at and branch_id = r.branch_id));
end $$;

create or replace function bh_shift_close(p_counted bigint, p_denoms jsonb, p_handover bigint, p_note text default '') returns jsonb language plpgsql security definer set search_path = public as $$
declare me bh_staff; cur jsonb; v_id bigint;
begin
  me := bh_need('ban');
  cur := bh_shift_current();
  if cur is null then raise exception 'Chưa mở ca'; end if;
  if p_counted is null or p_counted < 0 then raise exception 'Nhập số tiền đếm được trong két'; end if;
  v_id := (cur ->> 'id')::bigint;
  update bh_cash_shifts set status = 'closed', closed_at = now(), close_staff = me.username, cash_in = (cur ->> 'cash_in')::bigint, cash_out = (cur ->> 'cash_out')::bigint,
    expected = (cur ->> 'expected')::bigint, counted = p_counted, diff = p_counted - (cur ->> 'expected')::bigint, handover = greatest(coalesce(p_handover, 0), 0),
    denoms = coalesce(p_denoms, '{}'), note = btrim(note || ' ' || left(coalesce(p_note, ''), 300)) where id = v_id;
  return (select to_jsonb(s) from bh_cash_shifts s where id = v_id);
end $$;

-- ---------------- LỊCH SỬ ĐĂNG NHẬP ----------------
create table if not exists bh_logins (
  id bigserial primary key,
  at timestamptz not null default now(),
  username text not null,
  device_id text not null default '',
  device text not null default '',
  new_device boolean not null default false
);
create index if not exists bh_logins_u on bh_logins (username, at desc);
create or replace function bh_login_log(p_device text, p_info text) returns jsonb language plpgsql security definer set search_path = public as $$
declare me bh_staff; nd boolean; last timestamptz;
begin
  me := bh_need(null);
  select max(at) into last from bh_logins where username = me.username and device_id = left(coalesce(p_device, ''), 80);
  if last is not null and last > now() - interval '6 hours' then return jsonb_build_object('skip', true); end if;   -- không ghi liên tục khi tải lại trang
  nd := last is null and exists (select 1 from bh_logins where username = me.username);
  insert into bh_logins (username, device_id, device, new_device) values (me.username, left(coalesce(p_device, ''), 80), left(coalesce(p_info, ''), 200), nd);
  return jsonb_build_object('new_device', nd);
end $$;

-- ---------------- QUYỀN ----------------
do $$ declare t text; begin
  foreach t in array array['bh_boms', 'bh_productions', 'bh_cash_shifts', 'bh_logins'] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on %I from anon, authenticated', t);
    execute format('grant all on %I to service_role', t);
    execute format('grant select on %I to authenticated', t);
    execute format('drop policy if exists bh_read on %I', t);
  end loop;
  create policy bh_read on bh_boms for select to authenticated using (bh_staff_ok());
  create policy bh_read on bh_productions for select to authenticated using (bh_staff_ok());
  create policy bh_read on bh_cash_shifts for select to authenticated using (bh_staff_ok());
  create policy bh_read on bh_logins for select to authenticated using (bh_is_admin() or username = (select username from bh_staff where user_id = auth.uid()));
  foreach t in array array['bh_productions', 'bh_cash_shifts'] loop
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
  foreach f in array array['bh_bom_save(bigint,jsonb)', 'bh_produce(jsonb)', 'bh_produce_cancel(bigint)', 'bh_shift_open(bigint,text)', 'bh_shift_current()', 'bh_shift_close(bigint,jsonb,bigint,text)', 'bh_login_log(text,text)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;
