-- Đợt 2: lô & hạn sử dụng, Serial/IMEI, đổi hàng, hạng thành viên
alter table bh_products add column if not exists track_lot boolean not null default false;
alter table bh_products add column if not exists track_serial boolean not null default false;

-- ---------------- LÔ & HẠN SỬ DỤNG ----------------
create table if not exists bh_lots (
  id bigserial primary key,
  product_id bigint not null references bh_products on delete cascade,
  branch_id bigint not null references bh_branches on delete cascade,
  lot_no text not null default '',
  expiry date,
  stock numeric(14,3) not null default 0,
  created_at timestamptz not null default now(),
  unique (product_id, branch_id, lot_no)
);
create index if not exists bh_lots_exp on bh_lots (branch_id, expiry) where stock > 0;
alter table bh_moves add column if not exists lots jsonb;

-- Phân bổ lô cho một dòng thẻ kho. Giảm: ưu tiên hoàn lại đúng lô của chứng từ gốc, sau đó lô hết hạn trước (FEFO).
-- Tăng: hoàn lại đúng lô của chứng từ gốc; nếu là nhập mới thì dùng lô trong bh.lot; không có thì vào lô gần nhất.
create or replace function bh_lot_apply(p_pid bigint, p_br bigint, p_ch numeric, p_ref text) returns jsonb language plpgsql security definer set search_path = public as $$
declare rem numeric := abs(p_ch); alloc jsonb := '[]'; l record; src jsonb; a jsonb; take numeric; g jsonb; v_id bigint; sg int := sign(p_ch)::int;
begin
  if p_ch = 0 then return alloc; end if;
  if coalesce(p_ref, '') <> '' then
    select m.lots into src from bh_moves m where m.ref = p_ref and m.product_id = p_pid and sign(m.change) = -sg and m.lots is not null and jsonb_array_length(m.lots) > 0 order by m.id desc limit 1;
  end if;
  if src is null and coalesce(current_setting('bh.lotref', true), '') <> '' then   -- trả hàng: lấy lô của hóa đơn gốc
    select m.lots into src from bh_moves m where m.ref = current_setting('bh.lotref', true) and m.product_id = p_pid and sign(m.change) = -sg and m.lots is not null and jsonb_array_length(m.lots) > 0 order by m.id desc limit 1;
  end if;
  if src is not null then
    for a in select * from jsonb_array_elements(src) loop
      exit when rem <= 0;
      take := least(rem, (a ->> 'qty')::numeric);
      insert into bh_lots as x (product_id, branch_id, lot_no, expiry, stock) values (p_pid, p_br, coalesce(a ->> 'lot_no', ''), nullif(a ->> 'expiry', '')::date, sg * take)
      on conflict (product_id, branch_id, lot_no) do update set stock = x.stock + excluded.stock, expiry = coalesce(x.expiry, excluded.expiry) returning id into v_id;
      alloc := alloc || jsonb_build_object('lot_id', v_id, 'lot_no', coalesce(a ->> 'lot_no', ''), 'expiry', a ->> 'expiry', 'qty', take);
      rem := rem - take;
    end loop;
  end if;
  if rem > 0 and sg < 0 then
    for l in select * from bh_lots where product_id = p_pid and branch_id = p_br and stock > 0 order by expiry nulls last, id for update loop
      exit when rem <= 0;
      take := least(rem, l.stock);
      update bh_lots set stock = stock - take where id = l.id;
      alloc := alloc || jsonb_build_object('lot_id', l.id, 'lot_no', l.lot_no, 'expiry', l.expiry, 'qty', take);
      rem := rem - take;
    end loop;
  elsif rem > 0 then
    begin g := nullif(current_setting('bh.lot', true), '')::jsonb; exception when others then g := null; end;
    if g is null or jsonb_typeof(g) <> 'object' or coalesce(btrim(g ->> 'lot_no'), '') = '' then
      select jsonb_build_object('lot_no', lot_no, 'expiry', expiry) into g from bh_lots where product_id = p_pid and branch_id = p_br order by expiry desc nulls last, id desc limit 1;
    end if;
    g := coalesce(g, '{"lot_no": ""}'::jsonb);
    insert into bh_lots as x (product_id, branch_id, lot_no, expiry, stock) values (p_pid, p_br, left(upper(btrim(coalesce(g ->> 'lot_no', ''))), 60), nullif(g ->> 'expiry', '')::date, rem)
    on conflict (product_id, branch_id, lot_no) do update set stock = x.stock + excluded.stock, expiry = coalesce(excluded.expiry, x.expiry) returning id into v_id;
    alloc := alloc || jsonb_build_object('lot_id', v_id, 'lot_no', left(upper(btrim(coalesce(g ->> 'lot_no', ''))), 60), 'expiry', g ->> 'expiry', 'qty', rem);
  end if;
  return alloc;
end $$;

-- Thẻ kho: tồn chi nhánh + lô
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
  if (select track_lot from bh_products where id = new.product_id) then
    new.lots := bh_lot_apply(new.product_id, new.branch_id, new.change, new.ref);
  end if;
  return new;
end $$;

-- ---------------- SERIAL / IMEI ----------------
create table if not exists bh_serials (
  id bigserial primary key,
  product_id bigint not null references bh_products on delete cascade,
  serial text not null,
  branch_id bigint references bh_branches,
  status text not null default 'ton' check (status in ('ton', 'da_ban', 'dang_chuyen', 'huy', 'tra_ncc')),
  purchase_code text not null default '',
  invoice_code text not null default '',
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (product_id, serial)
);
create index if not exists bh_serials_s on bh_serials (serial);
create index if not exists bh_serials_inv on bh_serials (invoice_code) where invoice_code <> '';
alter table bh_invoice_items add column if not exists serials jsonb;

create or replace function bh_serial_list(j jsonb) returns text[] language sql immutable as $$
  select coalesce(array_agg(distinct s order by s), '{}') from (select left(btrim(x), 80) s from jsonb_array_elements_text(case when jsonb_typeof(j) = 'array' then j else '[]'::jsonb end) x) z where s <> ''
$$;

-- Nhập hàng có Serial
create or replace function bh_serial_in(p_pid bigint, p_it jsonb, p_q numeric, p_code text) returns void language plpgsql security definer set search_path = public as $$
declare pr bh_products; arr text[]; s text; r bh_serials;
begin
  select * into pr from bh_products where id = p_pid;
  if not pr.track_serial then return; end if;
  arr := bh_serial_list(p_it -> 'serials');
  if cardinality(arr) <> p_q then raise exception 'Hàng "%" cần nhập đủ % Serial/IMEI (đang có %)', pr.name, trim(trailing '.' from trim(trailing '0' from p_q::text)), cardinality(arr); end if;
  foreach s in array arr loop
    select * into r from bh_serials where product_id = p_pid and serial = s for update;
    if found and r.status in ('ton', 'dang_chuyen') then raise exception 'Serial/IMEI "%" của "%" đã có trong kho', s, pr.name; end if;
    if found then update bh_serials set status = 'ton', branch_id = bh_cur_branch(), purchase_code = p_code, invoice_code = '', note = '', updated_at = now() where id = r.id;
    else insert into bh_serials (product_id, serial, branch_id, purchase_code) values (p_pid, s, bh_cur_branch(), p_code); end if;
  end loop;
end $$;

-- Bán hàng có Serial
create or replace function bh_serial_sell(p_pid bigint, p_it jsonb, p_q numeric, p_inv bigint, p_code text) returns void language plpgsql security definer set search_path = public as $$
declare pr bh_products; arr text[]; s text; r bh_serials; br bigint := bh_cur_branch();
begin
  select * into pr from bh_products where id = p_pid;
  if not pr.track_serial then return; end if;
  arr := bh_serial_list(p_it -> 'serials');
  if cardinality(arr) <> p_q then raise exception 'Chọn đủ % Serial/IMEI cho "%" (đang chọn %)', trim(trailing '.' from trim(trailing '0' from p_q::text)), pr.name, cardinality(arr); end if;
  foreach s in array arr loop
    select * into r from bh_serials where product_id = p_pid and serial = s for update;
    if not found or r.status <> 'ton' or r.branch_id is distinct from br then raise exception 'Serial/IMEI "%" không còn trong kho chi nhánh này', s; end if;
    update bh_serials set status = 'da_ban', invoice_code = p_code, updated_at = now() where id = r.id;
  end loop;
  update bh_invoice_items set serials = to_jsonb(arr) where id = (select max(id) from bh_invoice_items where invoice_id = p_inv and product_id = p_pid);
end $$;

-- Khách trả hàng có Serial
create or replace function bh_serial_back(p_item bigint, p_it jsonb, p_q numeric) returns void language plpgsql security definer set search_path = public as $$
declare li bh_invoice_items; pr bh_products; arr text[]; sold text[]; s text; inv_code text;
begin
  select * into li from bh_invoice_items where id = p_item;
  select * into pr from bh_products where id = li.product_id;
  if not found or not pr.track_serial or li.serials is null then return; end if;
  select code into inv_code from bh_invoices where id = li.invoice_id;
  select coalesce(array_agg(serial order by serial), '{}') into sold from bh_serials where product_id = li.product_id and invoice_code = inv_code and status = 'da_ban' and serial = any (bh_serial_list(li.serials));
  arr := bh_serial_list(p_it -> 'serials');
  if cardinality(arr) = 0 then arr := sold[1:p_q::int]; end if;
  if cardinality(arr) <> p_q then raise exception 'Chọn đủ % Serial/IMEI trả lại cho "%"', trim(trailing '.' from trim(trailing '0' from p_q::text)), pr.name; end if;
  foreach s in array arr loop
    if not (s = any (sold)) then raise exception 'Serial/IMEI "%" không thuộc hóa đơn này hoặc đã trả', s; end if;
    update bh_serials set status = 'ton', branch_id = bh_cur_branch(), invoice_code = '', note = 'Khách trả từ ' || inv_code, updated_at = now() where product_id = li.product_id and serial = s;
  end loop;
end $$;

-- Hủy hóa đơn → serial về kho; hủy phiếu nhập → bỏ serial đã nhập (nếu chưa bán)
create or replace function bh_serial_doc_trg() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'bh_invoices' and old.status = 'done' and new.status <> 'done' then
    update bh_serials set status = 'ton', invoice_code = '', updated_at = now() where invoice_code = new.code and status = 'da_ban';
  elsif tg_table_name = 'bh_purchases' and old.status = 'done' and new.status <> 'done' then
    if exists (select 1 from bh_serials where purchase_code = new.code and status <> 'ton') then
      raise exception 'Phiếu có Serial/IMEI đã bán hoặc đang chuyển, không hủy được';
    end if;
    delete from bh_serials where purchase_code = new.code and status = 'ton';
  end if;
  return new;
end $$;
drop trigger if exists bh_serial_inv on bh_invoices;
create trigger bh_serial_inv after update of status on bh_invoices for each row execute function bh_serial_doc_trg();
drop trigger if exists bh_serial_pur on bh_purchases;
create trigger bh_serial_pur after update of status on bh_purchases for each row execute function bh_serial_doc_trg();

-- Chuyển hàng có Serial
create or replace function bh_serial_transfer_trg() returns trigger language plpgsql security definer set search_path = public as $$
declare it jsonb; arr text[]; s text; pr bh_products; r bh_serials;
begin
  if new.status = old.status then return new; end if;
  for it in select * from jsonb_array_elements(new.items) loop
    select * into pr from bh_products where id = (it ->> 'product_id')::bigint;
    if not found or not pr.track_serial then continue; end if;
    arr := bh_serial_list(it -> 'serials');
    if old.status = 'tam' and new.status = 'dang_chuyen' then
      if cardinality(arr) <> (it ->> 'qty')::numeric then raise exception 'Chọn đủ Serial/IMEI cho "%" (cần %, đang có %)', pr.name, it ->> 'qty', cardinality(arr); end if;
      foreach s in array arr loop
        select * into r from bh_serials where product_id = pr.id and serial = s for update;
        if not found or r.status <> 'ton' or r.branch_id is distinct from new.from_branch then raise exception 'Serial/IMEI "%" không còn trong kho chi nhánh chuyển', s; end if;
        update bh_serials set status = 'dang_chuyen', updated_at = now() where id = r.id;
      end loop;
    elsif old.status = 'dang_chuyen' and new.status = 'da_nhan' then
      update bh_serials set status = 'ton', branch_id = new.to_branch, updated_at = now() where product_id = pr.id and serial = any (arr) and status = 'dang_chuyen';
    elsif old.status = 'dang_chuyen' and new.status = 'huy' then
      update bh_serials set status = 'ton', updated_at = now() where product_id = pr.id and serial = any (arr) and status = 'dang_chuyen';
    end if;
  end loop;
  return new;
end $$;
drop trigger if exists bh_serial_tr on bh_transfers;
create trigger bh_serial_tr before update of status on bh_transfers for each row execute function bh_serial_transfer_trg();

-- Chủ / quản lý đánh dấu serial đã hủy / trả nhà cung cấp / về kho
create or replace function bh_serial_set(p_id bigint, p_status text, p_note text default '') returns void language plpgsql security definer set search_path = public as $$
declare me bh_staff; r bh_serials;
begin
  me := bh_need('hang');
  if me.role not in ('owner', 'admin') then raise exception 'Chỉ chủ / quản lý được sửa trạng thái Serial'; end if;
  if p_status not in ('ton', 'huy', 'tra_ncc') then raise exception 'Trạng thái không hợp lệ'; end if;
  select * into r from bh_serials where id = p_id for update;
  if not found then raise exception 'Không tìm thấy Serial'; end if;
  if r.status in ('da_ban', 'dang_chuyen') then raise exception 'Serial đã bán hoặc đang chuyển – hãy trả hàng / hủy phiếu chuyển'; end if;
  update bh_serials set status = p_status, note = left(coalesce(p_note, ''), 300), updated_at = now() where id = p_id;
end $$;

-- ---------------- HẠNG THÀNH VIÊN ----------------
-- bh_settings 'tiers' = {enabled, list: [{name, min, pct, mult}]} – xếp hạng theo tổng tiền đã mua
create or replace function bh_tier_of(p_customer bigint) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s jsonb; ts numeric; t jsonb;
begin
  if p_customer is null then return null; end if;
  select value into s from bh_settings where key = 'tiers';
  if s is null or not coalesce((s ->> 'enabled')::boolean, false) then return null; end if;
  select total_spent into ts from bh_customers where id = p_customer;
  select x into t from jsonb_array_elements(coalesce(s -> 'list', '[]')) x where coalesce((x ->> 'min')::numeric, 0) <= coalesce(ts, 0) order by coalesce((x ->> 'min')::numeric, 0) desc limit 1;
  return t;
end $$;

-- ---------------- VÁ CÁC HÀM CŨ ----------------
do $$ declare d text; n text; begin
  -- nhập hàng: lô + serial
  d := pg_get_functiondef('bh_purchase(jsonb)'::regprocedure);
  n := replace(d, $x$    perform bh_move(pr.id, q, 'nhap', pu.code, me.username);$x$,
    $x$    perform set_config('bh.lot', coalesce((it -> 'lot')::text, ''), true);
    perform bh_move(pr.id, q, 'nhap', pu.code, me.username);
    perform set_config('bh.lot', '', true);
    perform bh_serial_in(pr.id, it, q, pu.code);$x$);
  if n = d then raise exception 'Không vá được bh_purchase'; end if; execute n;
  -- bán hàng: serial + nhân điểm theo hạng
  d := pg_get_functiondef('bh_checkout(jsonb)'::regprocedure);
  n := replace(d, $x$    perform bh_stock(pr.id, -q * v_rate, 'ban', inv.code, me.username);$x$,
    $x$    perform bh_stock(pr.id, -q * v_rate, 'ban', inv.code, me.username);
    perform bh_serial_sell(pr.id, it, q * v_rate, inv.id, inv.code);$x$);
  n := replace(n, $x$    v_earn := floor((v_tot - v_ship) / (lc ->> 'earn_per')::numeric);$x$,
    $x$    v_earn := floor((v_tot - v_ship) / (lc ->> 'earn_per')::numeric * coalesce((bh_tier_of(cust.id) ->> 'mult')::numeric, 1));$x$);
  if n = d or position('bh_tier_of' in n) = 0 then raise exception 'Không vá được bh_checkout'; end if; execute n;
  -- trả hàng: serial
  d := pg_get_functiondef('bh_return(jsonb)'::regprocedure);
  n := replace(d, $x$    if li.product_id is not null then perform bh_stock(li.product_id, q * li.rate, 'tra', v_code, me.username); end if;$x$,
    $x$    perform set_config('bh.lotref', inv.code, true);
    if li.product_id is not null then perform bh_stock(li.product_id, q * li.rate, 'tra', v_code, me.username); end if;
    perform set_config('bh.lotref', '', true);
    perform bh_serial_back(li.id, it, q * li.rate);$x$);
  if n = d then raise exception 'Không vá được bh_return'; end if; execute n;
  -- khuyến mại: giảm giá theo hạng thành viên
  d := pg_get_functiondef('bh_promo_eval(jsonb,bigint)'::regprocedure);
  n := replace(d, $x$applied jsonb := '[]';$x$, $x$applied jsonb := '[]'; v_tier jsonb; v_tamt numeric := 0;$x$);
  n := replace(n, $x$  if best_inv > 0 then applied := applied || jsonb_build_object('id', best_id, 'name', best_name, 'kind', 'invoice_discount', 'value', best_inv); end if;$x$,
    $x$  if best_inv > 0 then applied := applied || jsonb_build_object('id', best_id, 'name', best_name, 'kind', 'invoice_discount', 'value', best_inv); end if;
  v_tier := bh_tier_of(p_customer);
  if v_tier is not null and coalesce((v_tier ->> 'pct')::numeric, 0) > 0 and sub - best_inv > 0 then
    v_tamt := round((sub - best_inv) * (v_tier ->> 'pct')::numeric / 100);
    best_inv := best_inv + v_tamt;
    applied := applied || jsonb_build_object('id', 0, 'name', 'Hạng ' || (v_tier ->> 'name') || ' giảm ' || (v_tier ->> 'pct') || '%', 'kind', 'tier', 'value', v_tamt);
  end if;$x$);
  if position('v_tamt := round' in n) = 0 then raise exception 'Không vá được bh_promo_eval'; end if; execute n;
  -- chuyển hàng: giữ serial trong phiếu
  d := pg_get_functiondef('bh_transfer_save(jsonb)'::regprocedure);
  n := replace(d, $x$'qty', q, 'recv', q, 'cost', pr.cost);$x$, $x$'qty', q, 'recv', q, 'cost', pr.cost, 'serials', to_jsonb(bh_serial_list(it -> 'serials')));$x$);
  if n = d then raise exception 'Không vá được bh_transfer_save'; end if; execute n;
end $$;

-- ---------------- ĐỔI HÀNG ----------------
-- p = {ret: {invoice_id, items:[{item_id, qty, serials}], method, note}, sale: {items, method, ...}}
create or replace function bh_exchange(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare r jsonb; c jsonb; inv bh_invoices;
begin
  perform bh_need('huy'); perform bh_need('ban');
  select * into inv from bh_invoices where id = (p -> 'ret' ->> 'invoice_id')::bigint;
  if not found then raise exception 'Không tìm thấy hóa đơn'; end if;
  if jsonb_array_length(coalesce(p -> 'sale' -> 'items', '[]')) = 0 then raise exception 'Chưa chọn hàng đổi'; end if;
  r := bh_return((p -> 'ret') - 'refund' || jsonb_build_object('note', btrim('Đổi hàng. ' || coalesce(p -> 'ret' ->> 'note', ''))));
  c := bh_checkout((p -> 'sale') - 'payments' - 'paid' - 'order_id' - 'delivery' || jsonb_build_object('customer_id', inv.customer_id, 'method', coalesce(nullif(p -> 'ret' ->> 'method', ''), 'tien_mat'),
    'note', btrim('Đổi hàng từ ' || inv.code || ' (' || (r ->> 'code') || '). ' || coalesce(p -> 'sale' ->> 'note', ''))));
  update bh_returns set note = btrim(note || ' Đổi sang ' || (c ->> 'code')) where code = r ->> 'code';
  return jsonb_build_object('return', r, 'sale', c, 'net', (c ->> 'total')::bigint - (r ->> 'refund')::bigint);
end $$;

-- ---------------- QUYỀN ----------------
do $$ declare t text; begin
  foreach t in array array['bh_lots','bh_serials'] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on %I from anon, authenticated', t);
    execute format('grant all on %I to service_role', t);
    execute format('grant select on %I to authenticated', t);
    execute format('drop policy if exists bh_read on %I', t);
    execute format('create policy bh_read on %I for select to authenticated using (bh_staff_ok())', t);
  end loop;
end $$;
do $$ declare q text; begin
  for q in select sequence_name from information_schema.sequences where sequence_schema = 'public' and sequence_name like 'bh\_%' loop
    execute format('grant usage, select on sequence %I to authenticated', q);
  end loop;
end $$;
do $$ declare f text; begin
  foreach f in array array['bh_exchange(jsonb)','bh_serial_set(bigint,text,text)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
  foreach f in array array['bh_lot_apply(bigint,bigint,numeric,text)','bh_serial_in(bigint,jsonb,numeric,text)','bh_serial_sell(bigint,jsonb,numeric,bigint,text)','bh_serial_back(bigint,jsonb,numeric)',
    'bh_serial_doc_trg()','bh_serial_transfer_trg()','bh_tier_of(bigint)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
