-- ============================================================
-- Thảo Nguyên Bán Hàng – phần mềm bán hàng riêng (bảng bh_*)
-- Dữ liệu tách hẳn khỏi app Inbox: tài khoản, hàng hóa, hóa đơn, sổ quỹ riêng.
-- Mọi thao tác làm thay đổi tồn kho / công nợ / tiền đi qua các hàm bh_* bên dưới
-- (chạy trong 1 giao dịch, kiểm tra quyền), app không sửa trực tiếp được.
-- ============================================================

create table if not exists bh_staff (
  username text primary key,
  user_id uuid unique references auth.users on delete cascade,
  name text not null,
  role text not null default 'staff' check (role in ('owner','admin','staff')),
  active boolean not null default true,
  perms jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create table if not exists bh_settings (key text primary key, value jsonb not null default '{}');
create table if not exists bh_counters (prefix text primary key, n bigint not null default 0);
create table if not exists bh_categories (id bigserial primary key, name text not null unique);
create table if not exists bh_products (
  id bigserial primary key,
  code text not null unique,
  barcode text not null default '',
  name text not null,
  category_id bigint references bh_categories on delete set null,
  unit text not null default '',
  cost bigint not null default 0,
  price bigint not null default 0,
  stock numeric(14,3) not null default 0,
  min_stock numeric(14,3) not null default 0,
  track_stock boolean not null default true,
  active boolean not null default true,
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists bh_products_barcode on bh_products (barcode) where barcode <> '';
create table if not exists bh_customers (
  id bigserial primary key,
  code text not null unique,
  name text not null,
  phone text not null default '',
  address text not null default '',
  note text not null default '',
  debt bigint not null default 0,          -- khách còn nợ cửa hàng
  total_spent bigint not null default 0,
  created_at timestamptz not null default now()
);
create table if not exists bh_suppliers (
  id bigserial primary key,
  code text not null unique,
  name text not null,
  phone text not null default '',
  address text not null default '',
  note text not null default '',
  debt bigint not null default 0,          -- cửa hàng còn nợ nhà cung cấp
  total_bought bigint not null default 0,
  created_at timestamptz not null default now()
);
create table if not exists bh_invoices (
  id bigserial primary key,
  code text not null unique,
  created_at timestamptz not null default now(),
  staff text not null,
  customer_id bigint references bh_customers on delete set null,
  customer_name text not null default 'Khách lẻ',
  subtotal bigint not null default 0,
  discount bigint not null default 0,
  total bigint not null default 0,
  paid bigint not null default 0,
  method text not null default 'tien_mat',
  cost_total bigint not null default 0,
  returned bigint not null default 0,
  status text not null default 'done' check (status in ('done','cancelled')),
  note text not null default ''
);
create index if not exists bh_invoices_time on bh_invoices (created_at desc);
create table if not exists bh_invoice_items (
  id bigserial primary key,
  invoice_id bigint not null references bh_invoices on delete cascade,
  product_id bigint references bh_products on delete set null,
  code text, name text not null, unit text not null default '',
  qty numeric(14,3) not null,
  price bigint not null,
  discount bigint not null default 0,      -- giảm giá trên 1 đơn vị
  cost bigint not null default 0,
  returned_qty numeric(14,3) not null default 0
);
create index if not exists bh_invoice_items_inv on bh_invoice_items (invoice_id);
create table if not exists bh_returns (
  id bigserial primary key,
  code text not null unique,
  created_at timestamptz not null default now(),
  staff text not null,
  invoice_id bigint references bh_invoices on delete set null,
  invoice_code text not null default '',
  customer_id bigint references bh_customers on delete set null,
  customer_name text not null default 'Khách lẻ',
  total bigint not null default 0,
  refund bigint not null default 0,
  method text not null default 'tien_mat',
  cost_total bigint not null default 0,
  items jsonb not null default '[]',
  note text not null default ''
);
create table if not exists bh_purchases (
  id bigserial primary key,
  code text not null unique,
  created_at timestamptz not null default now(),
  staff text not null,
  supplier_id bigint references bh_suppliers on delete set null,
  supplier_name text not null default 'Nhà cung cấp lẻ',
  subtotal bigint not null default 0,
  discount bigint not null default 0,
  total bigint not null default 0,
  paid bigint not null default 0,
  method text not null default 'tien_mat',
  status text not null default 'done' check (status in ('done','cancelled')),
  note text not null default ''
);
create table if not exists bh_purchase_items (
  id bigserial primary key,
  purchase_id bigint not null references bh_purchases on delete cascade,
  product_id bigint references bh_products on delete set null,
  code text, name text not null, unit text not null default '',
  qty numeric(14,3) not null,
  cost bigint not null
);
create index if not exists bh_purchase_items_p on bh_purchase_items (purchase_id);
create table if not exists bh_cash (
  id bigserial primary key,
  code text not null unique,
  created_at timestamptz not null default now(),
  staff text not null,
  kind text not null check (kind in ('thu','chi')),
  method text not null default 'tien_mat',
  amount bigint not null check (amount > 0),
  category text not null default 'Khác',
  partner_type text not null default 'khac',   -- kh | ncc | nv | khac
  partner_id bigint,
  partner_name text not null default '',
  ref text not null default '',
  note text not null default '',
  auto boolean not null default false,
  status text not null default 'done' check (status in ('done','cancelled'))
);
create index if not exists bh_cash_time on bh_cash (created_at desc);
create table if not exists bh_moves (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  product_id bigint not null references bh_products on delete cascade,
  change numeric(14,3) not null,
  after numeric(14,3) not null,
  kind text not null,       -- khoi_tao | ban | huy_ban | tra | nhap | huy_nhap | kiem
  ref text not null default '',
  staff text not null default '',
  note text not null default ''
);
create index if not exists bh_moves_p on bh_moves (product_id, created_at desc);
create table if not exists bh_checks (
  id bigserial primary key,
  code text not null unique,
  created_at timestamptz not null default now(),
  staff text not null,
  items jsonb not null default '[]',
  diff_qty numeric(14,3) not null default 0,
  diff_value bigint not null default 0,
  note text not null default ''
);

-- ---------------- hàm phụ ----------------
create or replace function bh_staff_ok() returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from bh_staff where user_id = auth.uid() and active) $$;

create or replace function bh_can(k text) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select role in ('owner','admin')
      or coalesce((perms ->> k)::boolean,
                  k in ('ban','khach'))           -- nhân viên mặc định: bán hàng + thêm/sửa khách
    from bh_staff where user_id = auth.uid() and active), false)
$$;

create or replace function bh_is_admin() returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from bh_staff where user_id = auth.uid() and active and role in ('owner','admin')) $$;

-- Lấy người đang đăng nhập, kiểm tra quyền; báo lỗi tiếng Việt nếu không đủ
create or replace function bh_need(k text) returns bh_staff language plpgsql security definer set search_path = public as $$
declare me bh_staff;
begin
  select * into me from bh_staff where user_id = auth.uid() and active;
  if not found then raise exception 'Bạn chưa đăng nhập hoặc tài khoản đã bị khóa'; end if;
  if k is not null and not bh_can(k) then raise exception 'Bạn không có quyền làm việc này'; end if;
  perform set_config('bh.sys', '1', true);   -- cho phép sửa tồn kho / công nợ trong giao dịch này
  return me;
end $$;

-- Số chứng từ tăng dần: HD000001, PN000001…
create or replace function bh_code(p text) returns text language sql security definer set search_path = public as $$
  insert into bh_counters as c (prefix, n) values (p, 1)
  on conflict (prefix) do update set n = c.n + 1
  returning p || lpad(n::text, 6, '0')
$$;

-- Ghi thẻ kho + đổi tồn
create or replace function bh_move(p_id bigint, p_change numeric, p_kind text, p_ref text, p_staff text, p_note text default '')
returns void language plpgsql security definer set search_path = public as $$
declare st numeric;
begin
  update bh_products set stock = stock + p_change, updated_at = now() where id = p_id and track_stock returning stock into st;
  if found then
    insert into bh_moves (product_id, change, after, kind, ref, staff, note) values (p_id, p_change, st, p_kind, coalesce(p_ref,''), coalesce(p_staff,''), coalesce(p_note,''));
  end if;
end $$;

-- Mã tự sinh + chặn sửa tay tồn kho / công nợ
create or replace function bh_autocode() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.code is null or btrim(new.code) = '' then new.code := bh_code(tg_argv[0]); end if;
  new.code := upper(btrim(new.code));
  return new;
end $$;
drop trigger if exists bh_products_code on bh_products;
create trigger bh_products_code before insert on bh_products for each row execute function bh_autocode('SP');
drop trigger if exists bh_customers_code on bh_customers;
create trigger bh_customers_code before insert on bh_customers for each row execute function bh_autocode('KH');
drop trigger if exists bh_suppliers_code on bh_suppliers;
create trigger bh_suppliers_code before insert on bh_suppliers for each row execute function bh_autocode('NCC');

create or replace function bh_guard_product() returns trigger language plpgsql as $$
begin
  if new.stock is distinct from old.stock and coalesce(current_setting('bh.sys', true), '') <> '1' then
    raise exception 'Tồn kho chỉ đổi qua bán hàng, nhập hàng hoặc kiểm kho';
  end if;
  new.updated_at := now();
  return new;
end $$;
create or replace function bh_guard_customer() returns trigger language plpgsql as $$
begin
  if (new.debt is distinct from old.debt or new.total_spent is distinct from old.total_spent) and coalesce(current_setting('bh.sys', true), '') <> '1' then
    raise exception 'Công nợ chỉ đổi qua hóa đơn hoặc phiếu thu/chi';
  end if;
  return new;
end $$;
create or replace function bh_guard_supplier() returns trigger language plpgsql as $$
begin
  if (new.debt is distinct from old.debt or new.total_bought is distinct from old.total_bought) and coalesce(current_setting('bh.sys', true), '') <> '1' then
    raise exception 'Công nợ chỉ đổi qua phiếu nhập hoặc phiếu chi';
  end if;
  return new;
end $$;
drop trigger if exists bh_products_guard on bh_products;
create trigger bh_products_guard before update on bh_products for each row execute function bh_guard_product();
drop trigger if exists bh_customers_guard on bh_customers;
create trigger bh_customers_guard before update on bh_customers for each row execute function bh_guard_customer();
drop trigger if exists bh_suppliers_guard on bh_suppliers;
create trigger bh_suppliers_guard before update on bh_suppliers for each row execute function bh_guard_supplier();

-- Tồn đầu khi tạo hàng mới → ghi thẻ kho
create or replace function bh_product_init() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.track_stock and new.stock <> 0 then
    insert into bh_moves (product_id, change, after, kind, staff) values (new.id, new.stock, new.stock, 'khoi_tao', coalesce((select username from bh_staff where user_id = auth.uid()), ''));
  end if;
  return new;
end $$;
drop trigger if exists bh_products_init on bh_products;
create trigger bh_products_init after insert on bh_products for each row execute function bh_product_init();

-- ---------------- BÁN HÀNG ----------------
-- p = {items:[{product_id, qty, price?, discount?}], customer_id?, discount?, paid?, method?, note?}
create or replace function bh_checkout(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  me bh_staff; it jsonb; pr bh_products; cust bh_customers; inv bh_invoices;
  q numeric; price bigint; disc bigint; sub bigint := 0; cost bigint := 0; d bigint; tot bigint; pd bigint;
  neg boolean := coalesce((select (value ->> 'allowNegative')::boolean from bh_settings where key = 'shop'), true);
  edit boolean := bh_can('sua_gia');
begin
  me := bh_need('ban');
  if jsonb_array_length(coalesce(p -> 'items', '[]')) = 0 then raise exception 'Chưa có hàng trong hóa đơn'; end if;
  if nullif(p ->> 'customer_id', '') is not null then
    select * into cust from bh_customers where id = (p ->> 'customer_id')::bigint for update;
    if not found then raise exception 'Không tìm thấy khách hàng'; end if;
  end if;
  insert into bh_invoices (code, staff, customer_id, customer_name, method, note)
  values (bh_code('HD'), me.username, cust.id, coalesce(cust.name, 'Khách lẻ'), coalesce(nullif(p ->> 'method',''), 'tien_mat'), left(coalesce(p ->> 'note', ''), 500))
  returning * into inv;
  for it in select * from jsonb_array_elements(p -> 'items') loop
    select * into pr from bh_products where id = (it ->> 'product_id')::bigint for update;
    if not found then raise exception 'Có hàng không còn trong danh sách, hãy tải lại trang'; end if;
    q := (it ->> 'qty')::numeric;
    if q is null or q <= 0 then raise exception 'Số lượng "%" phải lớn hơn 0', pr.name; end if;
    price := coalesce((it ->> 'price')::bigint, pr.price);
    disc := greatest(coalesce((it ->> 'discount')::bigint, 0), 0);
    if (price <> pr.price or disc > 0) and not edit then raise exception 'Bạn không có quyền sửa giá / giảm giá'; end if;
    if price < 0 then raise exception 'Giá bán không hợp lệ'; end if;
    disc := least(disc, price);
    if pr.track_stock and not neg and pr.stock < q then raise exception 'Không đủ hàng "%": còn %', pr.name, trim(trailing '.' from trim(trailing '0' from pr.stock::text)); end if;
    insert into bh_invoice_items (invoice_id, product_id, code, name, unit, qty, price, discount, cost)
    values (inv.id, pr.id, pr.code, pr.name, pr.unit, q, price, disc, pr.cost);
    sub := sub + round((price - disc) * q);
    cost := cost + round(pr.cost * q);
    perform bh_move(pr.id, -q, 'ban', inv.code, me.username);
  end loop;
  d := greatest(coalesce((p ->> 'discount')::bigint, 0), 0);
  if d > 0 and not edit then raise exception 'Bạn không có quyền giảm giá'; end if;
  d := least(d, sub);
  tot := sub - d;
  pd := least(greatest(coalesce((p ->> 'paid')::bigint, tot), 0), tot);
  if pd < tot and cust.id is null then raise exception 'Khách lẻ phải trả đủ tiền. Chọn khách hàng để ghi nợ.'; end if;
  update bh_invoices set subtotal = sub, discount = d, total = tot, paid = pd, cost_total = cost where id = inv.id;
  if cust.id is not null then
    update bh_customers set debt = debt + (tot - pd), total_spent = total_spent + tot where id = cust.id;
  end if;
  if pd > 0 then
    insert into bh_cash (code, staff, kind, method, amount, category, partner_type, partner_id, partner_name, ref, auto)
    values (bh_code('PT'), me.username, 'thu', inv.method, pd, 'Thu tiền bán hàng', 'kh', cust.id, inv.customer_name, inv.code, true);
  end if;
  return jsonb_build_object('id', inv.id, 'code', inv.code, 'total', tot);
end $$;

create or replace function bh_cancel_invoice(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
declare me bh_staff; inv bh_invoices; r record;
begin
  me := bh_need('huy');
  select * into inv from bh_invoices where id = p_id for update;
  if not found then raise exception 'Không tìm thấy hóa đơn'; end if;
  if inv.status <> 'done' then raise exception 'Hóa đơn đã hủy rồi'; end if;
  if inv.returned > 0 then raise exception 'Hóa đơn đã có trả hàng, không hủy được'; end if;
  for r in select * from bh_invoice_items where invoice_id = p_id and product_id is not null loop
    perform bh_move(r.product_id, r.qty, 'huy_ban', inv.code, me.username);
  end loop;
  if inv.customer_id is not null then
    update bh_customers set debt = debt - (inv.total - inv.paid), total_spent = total_spent - inv.total where id = inv.customer_id;
  end if;
  update bh_cash set status = 'cancelled' where ref = inv.code and auto;
  update bh_invoices set status = 'cancelled' where id = p_id;
end $$;

-- Trả hàng: p = {invoice_id, items:[{item_id, qty}], refund?, method?, note?}
create or replace function bh_return(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare me bh_staff; inv bh_invoices; it jsonb; li bh_invoice_items; q numeric; val numeric := 0; cst bigint := 0; tot bigint; rf bigint;
  arr jsonb := '[]'; v_code text;
begin
  me := bh_need('huy');
  select * into inv from bh_invoices where id = (p ->> 'invoice_id')::bigint for update;
  if not found then raise exception 'Không tìm thấy hóa đơn'; end if;
  if inv.status <> 'done' then raise exception 'Hóa đơn đã hủy'; end if;
  v_code := bh_code('TH');
  for it in select * from jsonb_array_elements(coalesce(p -> 'items', '[]')) loop
    select * into li from bh_invoice_items where id = (it ->> 'item_id')::bigint and invoice_id = inv.id for update;
    if not found then continue; end if;
    q := coalesce((it ->> 'qty')::numeric, 0);
    if q <= 0 then continue; end if;
    if q > li.qty - li.returned_qty then raise exception '"%" chỉ còn trả được %', li.name, trim(trailing '.' from trim(trailing '0' from (li.qty - li.returned_qty)::text)); end if;
    update bh_invoice_items set returned_qty = returned_qty + q where id = li.id;
    val := val + (li.price - li.discount) * q;
    cst := cst + round(li.cost * q);
    if li.product_id is not null then perform bh_move(li.product_id, q, 'tra', v_code, me.username); end if;
    arr := arr || jsonb_build_object('name', li.name, 'unit', li.unit, 'qty', q, 'price', li.price - li.discount);
  end loop;
  if jsonb_array_length(arr) = 0 then raise exception 'Chưa chọn hàng trả'; end if;
  -- chia đều giảm giá hóa đơn theo tỉ lệ
  tot := round(case when inv.subtotal > 0 then val * inv.total / inv.subtotal else val end);
  tot := least(tot, inv.total - inv.returned);
  rf := least(greatest(coalesce((p ->> 'refund')::bigint, tot), 0), tot);
  if inv.customer_id is null then rf := tot; end if;
  insert into bh_returns (code, staff, invoice_id, invoice_code, customer_id, customer_name, total, refund, method, cost_total, items, note)
  values (v_code, me.username, inv.id, inv.code, inv.customer_id, inv.customer_name, tot, rf, coalesce(nullif(p ->> 'method',''), 'tien_mat'), cst, arr, left(coalesce(p ->> 'note',''), 500));
  update bh_invoices set returned = returned + tot where id = inv.id;
  if inv.customer_id is not null then
    update bh_customers set debt = debt - (tot - rf), total_spent = total_spent - tot where id = inv.customer_id;
  end if;
  if rf > 0 then
    insert into bh_cash (code, staff, kind, method, amount, category, partner_type, partner_id, partner_name, ref, auto)
    values (bh_code('PC'), me.username, 'chi', coalesce(nullif(p ->> 'method',''), 'tien_mat'), rf, 'Trả tiền khách trả hàng', 'kh', inv.customer_id, inv.customer_name, v_code, true);
  end if;
  return jsonb_build_object('code', v_code, 'total', tot, 'refund', rf);
end $$;

-- ---------------- NHẬP HÀNG ----------------
-- p = {items:[{product_id, qty, cost}], supplier_id?, discount?, paid?, method?, note?}
create or replace function bh_purchase(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare me bh_staff; it jsonb; pr bh_products; sup bh_suppliers; pu bh_purchases; q numeric; c bigint; sub bigint := 0; d bigint; tot bigint; pd bigint;
begin
  me := bh_need('nhap');
  if jsonb_array_length(coalesce(p -> 'items', '[]')) = 0 then raise exception 'Chưa có hàng trong phiếu nhập'; end if;
  if nullif(p ->> 'supplier_id', '') is not null then
    select * into sup from bh_suppliers where id = (p ->> 'supplier_id')::bigint for update;
    if not found then raise exception 'Không tìm thấy nhà cung cấp'; end if;
  end if;
  insert into bh_purchases (code, staff, supplier_id, supplier_name, method, note)
  values (bh_code('PN'), me.username, sup.id, coalesce(sup.name, 'Nhà cung cấp lẻ'), coalesce(nullif(p ->> 'method',''), 'tien_mat'), left(coalesce(p ->> 'note',''), 500))
  returning * into pu;
  for it in select * from jsonb_array_elements(p -> 'items') loop
    select * into pr from bh_products where id = (it ->> 'product_id')::bigint for update;
    if not found then raise exception 'Có hàng không còn trong danh sách, hãy tải lại trang'; end if;
    q := (it ->> 'qty')::numeric;
    if q is null or q <= 0 then raise exception 'Số lượng "%" phải lớn hơn 0', pr.name; end if;
    c := greatest(coalesce((it ->> 'cost')::bigint, pr.cost), 0);
    insert into bh_purchase_items (purchase_id, product_id, code, name, unit, qty, cost) values (pu.id, pr.id, pr.code, pr.name, pr.unit, q, c);
    sub := sub + round(c * q);
    -- giá vốn bình quân
    update bh_products set cost = case when stock > 0 then round((stock * cost + q * c) / (stock + q)) else c end where id = pr.id;
    perform bh_move(pr.id, q, 'nhap', pu.code, me.username);
  end loop;
  d := least(greatest(coalesce((p ->> 'discount')::bigint, 0), 0), sub);
  tot := sub - d;
  pd := least(greatest(coalesce((p ->> 'paid')::bigint, tot), 0), tot);
  if pd < tot and sup.id is null then raise exception 'Chọn nhà cung cấp để ghi nợ phần chưa trả'; end if;
  update bh_purchases set subtotal = sub, discount = d, total = tot, paid = pd where id = pu.id;
  if sup.id is not null then update bh_suppliers set debt = debt + (tot - pd), total_bought = total_bought + tot where id = sup.id; end if;
  if pd > 0 then
    insert into bh_cash (code, staff, kind, method, amount, category, partner_type, partner_id, partner_name, ref, auto)
    values (bh_code('PC'), me.username, 'chi', pu.method, pd, 'Chi tiền nhập hàng', 'ncc', sup.id, pu.supplier_name, pu.code, true);
  end if;
  return jsonb_build_object('id', pu.id, 'code', pu.code, 'total', tot);
end $$;

create or replace function bh_cancel_purchase(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
declare me bh_staff; pu bh_purchases; r record;
begin
  me := bh_need('nhap');
  select * into pu from bh_purchases where id = p_id for update;
  if not found then raise exception 'Không tìm thấy phiếu nhập'; end if;
  if pu.status <> 'done' then raise exception 'Phiếu đã hủy rồi'; end if;
  for r in select * from bh_purchase_items where purchase_id = p_id and product_id is not null loop
    perform bh_move(r.product_id, -r.qty, 'huy_nhap', pu.code, me.username);
  end loop;
  if pu.supplier_id is not null then update bh_suppliers set debt = debt - (pu.total - pu.paid), total_bought = total_bought - pu.total where id = pu.supplier_id; end if;
  update bh_cash set status = 'cancelled' where ref = pu.code and auto;
  update bh_purchases set status = 'cancelled' where id = p_id;
end $$;

-- ---------------- SỔ QUỸ & CÔNG NỢ ----------------
-- Thu nợ khách / trả nợ nhà cung cấp: p = {type:'kh'|'ncc', id, amount, method?, note?}
create or replace function bh_pay_debt(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare me bh_staff; amt bigint := (p ->> 'amount')::bigint; nm text; v_code text; t text := p ->> 'type'; pid bigint := (p ->> 'id')::bigint;
begin
  me := bh_need('quy');
  if amt is null or amt <= 0 then raise exception 'Số tiền phải lớn hơn 0'; end if;
  if t = 'kh' then
    update bh_customers set debt = debt - amt where id = pid returning name into nm;
    if not found then raise exception 'Không tìm thấy khách hàng'; end if;
    v_code := bh_code('PT');
    insert into bh_cash (code, staff, kind, method, amount, category, partner_type, partner_id, partner_name, note, auto)
    values (v_code, me.username, 'thu', coalesce(nullif(p ->> 'method',''), 'tien_mat'), amt, 'Thu nợ khách hàng', 'kh', pid, nm, left(coalesce(p ->> 'note',''), 500), true);
  elsif t = 'ncc' then
    update bh_suppliers set debt = debt - amt where id = pid returning name into nm;
    if not found then raise exception 'Không tìm thấy nhà cung cấp'; end if;
    v_code := bh_code('PC');
    insert into bh_cash (code, staff, kind, method, amount, category, partner_type, partner_id, partner_name, note, auto)
    values (v_code, me.username, 'chi', coalesce(nullif(p ->> 'method',''), 'tien_mat'), amt, 'Trả nợ nhà cung cấp', 'ncc', pid, nm, left(coalesce(p ->> 'note',''), 500), true);
  else raise exception 'Sai loại công nợ'; end if;
  return jsonb_build_object('code', v_code);
end $$;

-- Phiếu thu / chi tay: p = {kind, amount, method?, category?, partner_name?, note?}
create or replace function bh_cash_add(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare me bh_staff; amt bigint := (p ->> 'amount')::bigint; k text := p ->> 'kind'; v_code text;
begin
  me := bh_need('quy');
  if k not in ('thu','chi') then raise exception 'Chọn phiếu thu hoặc phiếu chi'; end if;
  if amt is null or amt <= 0 then raise exception 'Số tiền phải lớn hơn 0'; end if;
  v_code := bh_code(case k when 'thu' then 'PT' else 'PC' end);
  insert into bh_cash (code, staff, kind, method, amount, category, partner_type, partner_name, note)
  values (v_code, me.username, k, coalesce(nullif(p ->> 'method',''), 'tien_mat'), amt, coalesce(nullif(btrim(p ->> 'category'),''), 'Khác'), 'khac', left(coalesce(p ->> 'partner_name',''), 200), left(coalesce(p ->> 'note',''), 500));
  return jsonb_build_object('code', v_code);
end $$;

create or replace function bh_cash_cancel(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
declare me bh_staff; c bh_cash;
begin
  me := bh_need('quy');
  select * into c from bh_cash where id = p_id for update;
  if not found then raise exception 'Không tìm thấy phiếu'; end if;
  if c.status <> 'done' then raise exception 'Phiếu đã hủy rồi'; end if;
  if c.auto and c.category in ('Thu nợ khách hàng','Trả nợ nhà cung cấp') then
    if c.partner_type = 'kh' then update bh_customers set debt = debt + c.amount where id = c.partner_id;
    else update bh_suppliers set debt = debt + c.amount where id = c.partner_id; end if;
  elsif c.auto then raise exception 'Phiếu này tạo tự động từ % – hãy hủy chứng từ đó', c.ref; end if;
  update bh_cash set status = 'cancelled' where id = p_id;
end $$;

-- ---------------- KIỂM KHO ----------------
-- p = {items:[{product_id, actual}], note?}
create or replace function bh_stock_check(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare me bh_staff; it jsonb; pr bh_products; a numeric; df numeric; arr jsonb := '[]'; dq numeric := 0; dv bigint := 0; v_code text;
begin
  me := bh_need('hang');
  v_code := bh_code('KK');
  for it in select * from jsonb_array_elements(coalesce(p -> 'items','[]')) loop
    select * into pr from bh_products where id = (it ->> 'product_id')::bigint and track_stock for update;
    if not found then continue; end if;
    a := (it ->> 'actual')::numeric;
    if a is null or a < 0 then raise exception 'Số thực tế của "%" không hợp lệ', pr.name; end if;
    df := a - pr.stock;
    arr := arr || jsonb_build_object('product_id', pr.id, 'code', pr.code, 'name', pr.name, 'unit', pr.unit, 'before', pr.stock, 'actual', a, 'diff', df);
    if df <> 0 then perform bh_move(pr.id, df, 'kiem', v_code, me.username, coalesce(p ->> 'note','')); end if;
    dq := dq + df; dv := dv + round(df * pr.cost);
  end loop;
  if jsonb_array_length(arr) = 0 then raise exception 'Chưa có hàng để kiểm'; end if;
  insert into bh_checks (code, staff, items, diff_qty, diff_value, note) values (v_code, me.username, arr, dq, dv, left(coalesce(p ->> 'note',''), 500));
  return jsonb_build_object('code', v_code, 'diff_qty', dq, 'diff_value', dv);
end $$;

-- ---------------- TỔNG QUAN ----------------
create or replace function bh_dashboard(p_days int default 30) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me bh_staff; tz text := 'Asia/Ho_Chi_Minh'; today date := (now() at time zone tz)::date; gv boolean; days int := least(greatest(coalesce(p_days,30),1),366);
  r jsonb := '{}';
begin
  select * into me from bh_staff where user_id = auth.uid() and active;
  if not found then raise exception 'Bạn chưa đăng nhập'; end if;
  if not bh_can('baocao') then raise exception 'Bạn không có quyền xem doanh thu'; end if;
  gv := bh_can('gia_von');
  with inv as (select (created_at at time zone tz)::date d, extract(hour from created_at at time zone tz)::int h, total, cost_total, customer_id from bh_invoices where status = 'done' and created_at >= ((today - days) :: timestamp at time zone tz)),
       ret as (select (created_at at time zone tz)::date d, extract(hour from created_at at time zone tz)::int h, total, cost_total from bh_returns where created_at >= ((today - days) :: timestamp at time zone tz))
  select jsonb_build_object(
    'today', jsonb_build_object(
      'revenue', coalesce((select sum(total) from inv where d = today), 0),
      'count', (select count(*) from inv where d = today),
      'returns', coalesce((select sum(total) from ret where d = today), 0),
      'returnCount', (select count(*) from ret where d = today),
      'profit', case when gv then coalesce((select sum(total - cost_total) from inv where d = today), 0) - coalesce((select sum(total - cost_total) from ret where d = today), 0) end,
      'customers', (select count(distinct customer_id) from inv where d = today and customer_id is not null)),
    'yesterday', jsonb_build_object(
      'revenue', coalesce((select sum(total) from inv where d = today - 1), 0) - coalesce((select sum(total) from ret where d = today - 1), 0),
      'count', (select count(*) from inv where d = today - 1)),
    'month', coalesce((select sum(total) from inv where d >= date_trunc('month', today)::date), 0) - coalesce((select sum(total) from ret where d >= date_trunc('month', today)::date), 0),
    'days', (select jsonb_agg(jsonb_build_object('d', g::date, 'rev', coalesce((select sum(total) from inv where d = g::date), 0) - coalesce((select sum(total) from ret where d = g::date), 0), 'cnt', (select count(*) from inv where d = g::date)) order by g)
             from generate_series(today - (days - 1), today, interval '1 day') g),
    'hours', (select jsonb_agg(jsonb_build_object('h', g, 'rev', coalesce((select sum(total) from inv where d = today and h = g), 0) - coalesce((select sum(total) from ret where d = today and h = g), 0), 'cnt', (select count(*) from inv where d = today and h = g)) order by g) from generate_series(0, 23) g),
    'top', coalesce((select jsonb_agg(t order by t.rev desc) from (
        select coalesce(ii.product_id, 0) id, max(ii.name) name, sum(ii.qty - ii.returned_qty) qty, sum(round((ii.price - ii.discount) * (ii.qty - ii.returned_qty))) rev
        from bh_invoice_items ii join bh_invoices i on i.id = ii.invoice_id
        where i.status = 'done' and i.created_at >= ((today - (days - 1)) :: timestamp at time zone tz)
        group by coalesce(ii.product_id, 0), case when ii.product_id is null then ii.name end order by rev desc limit 10) t), '[]'),
    'low', coalesce((select jsonb_agg(x) from (select id, code, name, unit, stock, min_stock from bh_products where active and track_stock and stock <= min_stock order by stock - min_stock limit 10) x), '[]'),
    'lowCount', (select count(*) from bh_products where active and track_stock and stock <= min_stock),
    'recent', coalesce((select jsonb_agg(a order by a.t desc) from (
        (select 'ban' k, code, created_at t, staff, customer_name who, total from bh_invoices where status = 'done' order by created_at desc limit 10)
        union all (select 'tra', code, created_at, staff, customer_name, total from bh_returns order by created_at desc limit 10)
        union all (select 'nhap', code, created_at, staff, supplier_name, total from bh_purchases where status = 'done' order by created_at desc limit 10)
        order by t desc limit 12) a), '[]'),
    'cash', case when bh_can('quy') then (select jsonb_object_agg(method, s) from (select method, sum(case kind when 'thu' then amount else -amount end) s from bh_cash where status = 'done' group by method) z) end,
    'receivable', coalesce((select sum(debt) from bh_customers where debt > 0), 0),
    'payable', coalesce((select sum(debt) from bh_suppliers where debt > 0), 0),
    'gv', gv
  ) into r;
  return r;
end $$;

-- ---------------- BÁO CÁO ----------------
create or replace function bh_report(p_from date, p_to date) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare tz text := 'Asia/Ho_Chi_Minh'; gv boolean; t0 timestamptz; t1 timestamptz; r jsonb;
begin
  if not bh_staff_ok() then raise exception 'Bạn chưa đăng nhập'; end if;
  if not bh_can('baocao') then raise exception 'Bạn không có quyền xem báo cáo'; end if;
  gv := bh_can('gia_von');
  t0 := p_from::timestamp at time zone tz; t1 := (p_to + 1)::timestamp at time zone tz;
  with inv as (select * from bh_invoices where status = 'done' and created_at >= t0 and created_at < t1),
       ret as (select * from bh_returns where created_at >= t0 and created_at < t1)
  select jsonb_build_object(
    'sum', jsonb_build_object(
      'count', (select count(*) from inv),
      'gross', coalesce((select sum(subtotal) from inv), 0),
      'discount', coalesce((select sum(discount) from inv), 0),
      'revenue', coalesce((select sum(total) from inv), 0),
      'returns', coalesce((select sum(total) from ret), 0),
      'net', coalesce((select sum(total) from inv), 0) - coalesce((select sum(total) from ret), 0),
      'cost', case when gv then coalesce((select sum(cost_total) from inv), 0) - coalesce((select sum(cost_total) from ret), 0) end,
      'debt', coalesce((select sum(total - paid) from inv), 0)),
    'byDay', coalesce((select jsonb_agg(x order by x.d) from (
        select g::date d,
          (select count(*) from inv where (created_at at time zone tz)::date = g::date) cnt,
          coalesce((select sum(total) from inv where (created_at at time zone tz)::date = g::date), 0) rev,
          coalesce((select sum(total) from ret where (created_at at time zone tz)::date = g::date), 0) ret,
          case when gv then coalesce((select sum(cost_total) from inv where (created_at at time zone tz)::date = g::date), 0) - coalesce((select sum(cost_total) from ret where (created_at at time zone tz)::date = g::date), 0) end cost
        from generate_series(p_from, p_to, interval '1 day') g) x), '[]'),
    'byProduct', coalesce((select jsonb_agg(x order by x.rev desc) from (
        select max(ii.code) code, max(ii.name) name, max(ii.unit) unit, sum(ii.qty - ii.returned_qty) qty,
          sum(round((ii.price - ii.discount) * (ii.qty - ii.returned_qty))) rev,
          case when gv then sum(round(ii.cost * (ii.qty - ii.returned_qty))) end cost
        from bh_invoice_items ii join inv on inv.id = ii.invoice_id
        group by coalesce(ii.product_id::text, ii.name)) x where x.qty > 0), '[]'),
    'byStaff', coalesce((select jsonb_agg(x order by x.rev desc) from (
        select inv.staff, coalesce(max(s.name), inv.staff) name, count(*) cnt, sum(inv.total) rev
        from inv left join bh_staff s on s.username = inv.staff group by inv.staff) x), '[]'),
    'byCustomer', coalesce((select jsonb_agg(x order by x.rev desc) from (
        select customer_name name, count(*) cnt, sum(total) rev, sum(total - paid) debt from inv where customer_id is not null group by customer_id, customer_name order by sum(total) desc limit 50) x), '[]'),
    'byMethod', coalesce((select jsonb_agg(x) from (
        select method, sum(case kind when 'thu' then amount else 0 end) thu, sum(case kind when 'chi' then amount else 0 end) chi
        from bh_cash where status = 'done' and created_at >= t0 and created_at < t1 group by method) x), '[]'),
    'cashCat', case when bh_can('quy') then coalesce((select jsonb_agg(x order by x.amt desc) from (
        select kind, category, sum(amount) amt, count(*) cnt from bh_cash where status = 'done' and created_at >= t0 and created_at < t1 group by kind, category) x), '[]') end,
    'purchases', coalesce((select sum(total) from bh_purchases where status = 'done' and created_at >= t0 and created_at < t1), 0),
    'stock', jsonb_build_object(
      'items', (select count(*) from bh_products where active),
      'qty', coalesce((select sum(stock) from bh_products where active and track_stock and stock > 0), 0),
      'value', case when gv then coalesce((select sum(round(stock * cost)) from bh_products where active and track_stock and stock > 0), 0) end,
      'retail', coalesce((select sum(round(stock * price)) from bh_products where active and track_stock and stock > 0), 0)),
    'gv', gv
  ) into r;
  return r;
end $$;

-- ---------------- QUYỀN TRUY CẬP ----------------
do $$ declare t text; begin
  foreach t in array array['bh_staff','bh_settings','bh_counters','bh_categories','bh_products','bh_customers','bh_suppliers','bh_invoices','bh_invoice_items','bh_returns','bh_purchases','bh_purchase_items','bh_cash','bh_moves','bh_checks'] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on %I from anon, authenticated', t);
    execute format('grant all on %I to service_role', t);
  end loop;
end $$;
do $$ declare q text; begin
  for q in select sequence_name from information_schema.sequences where sequence_schema = 'public' and sequence_name like 'bh\_%' loop
    execute format('grant usage, select on sequence %I to authenticated', q);
  end loop;
end $$;

-- chỉ đọc (ghi qua hàm)
grant select on bh_staff, bh_settings, bh_categories, bh_products, bh_customers, bh_suppliers, bh_invoices, bh_invoice_items, bh_returns, bh_purchases, bh_purchase_items, bh_cash, bh_moves, bh_checks to authenticated;
-- được ghi trực tiếp (có kiểm tra quyền bằng chính sách)
grant insert, update, delete on bh_categories, bh_products, bh_customers, bh_suppliers to authenticated;
grant insert, update on bh_settings to authenticated;

do $$ declare t text; begin
  foreach t in array array['bh_staff','bh_settings','bh_categories','bh_products','bh_customers','bh_suppliers','bh_invoices','bh_invoice_items','bh_returns','bh_purchases','bh_purchase_items','bh_moves','bh_checks'] loop
    execute format('drop policy if exists bh_read on %I', t);
    execute format('create policy bh_read on %I for select to authenticated using (bh_staff_ok())', t);
  end loop;
end $$;
drop policy if exists bh_read on bh_cash;
create policy bh_read on bh_cash for select to authenticated using (bh_can('quy') or bh_can('baocao'));

drop policy if exists bh_w on bh_products;
create policy bh_w on bh_products for all to authenticated using (bh_can('hang')) with check (bh_can('hang'));
drop policy if exists bh_w on bh_categories;
create policy bh_w on bh_categories for all to authenticated using (bh_can('hang')) with check (bh_can('hang'));
drop policy if exists bh_ins on bh_customers;
create policy bh_ins on bh_customers for insert to authenticated with check (bh_can('khach') or bh_can('ban'));
drop policy if exists bh_upd on bh_customers;
create policy bh_upd on bh_customers for update to authenticated using (bh_can('khach')) with check (bh_can('khach'));
drop policy if exists bh_del on bh_customers;
create policy bh_del on bh_customers for delete to authenticated using (bh_is_admin());
drop policy if exists bh_w on bh_suppliers;
create policy bh_w on bh_suppliers for all to authenticated using (bh_can('nhap') or bh_can('khach')) with check (bh_can('nhap') or bh_can('khach'));
drop policy if exists bh_w on bh_settings;
create policy bh_w on bh_settings for all to authenticated using (bh_is_admin()) with check (bh_is_admin());

-- hàm: chỉ người đã đăng nhập gọi được
do $$ declare f text; begin
  foreach f in array array['bh_staff_ok()','bh_can(text)','bh_is_admin()','bh_need(text)','bh_code(text)','bh_move(bigint,numeric,text,text,text,text)',
    'bh_checkout(jsonb)','bh_cancel_invoice(bigint)','bh_return(jsonb)','bh_purchase(jsonb)','bh_cancel_purchase(bigint)','bh_pay_debt(jsonb)',
    'bh_cash_add(jsonb)','bh_cash_cancel(bigint)','bh_stock_check(jsonb)','bh_dashboard(int)','bh_report(date,date)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;
-- hàm nội bộ: không cho app gọi thẳng
revoke execute on function bh_code(text) from authenticated;
revoke execute on function bh_move(bigint,numeric,text,text,text,text) from authenticated;
revoke execute on function bh_need(text) from authenticated;

-- Tồn quỹ trước một thời điểm (để tính quỹ đầu kỳ trong Sổ quỹ)
create or replace function bh_cash_sum(p_before timestamptz, p_method text default null) returns bigint language sql stable security definer set search_path = public as $$
  select case when bh_can('quy') or bh_can('baocao') then
    coalesce((select sum(case kind when 'thu' then amount else -amount end) from bh_cash
      where status = 'done' and created_at < p_before and (p_method is null or method = p_method)), 0) end
$$;
revoke all on function bh_cash_sum(timestamptz, text) from public, anon;
grant execute on function bh_cash_sum(timestamptz, text) to authenticated, service_role;
