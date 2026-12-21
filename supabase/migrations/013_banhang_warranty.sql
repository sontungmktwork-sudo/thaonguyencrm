-- Bảo hành & sửa chữa
alter table bh_products add column if not exists warranty_months int not null default 0;

create table if not exists bh_warranty_claims (
  id bigserial primary key,
  code text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  branch_id bigint references bh_branches default bh_cur_branch(),
  staff text not null default '',
  customer_id bigint references bh_customers on delete set null,
  customer_name text not null default '',
  phone text not null default '',
  product_id bigint references bh_products on delete set null,
  product_name text not null default '',
  serial text not null default '',
  invoice_code text not null default '',
  sold_at timestamptz,
  warranty_end date,
  in_warranty boolean not null default false,
  issue text not null default '',
  accessories text not null default '',
  technician text not null default '',
  expected_at date,
  status text not null default 'tiep_nhan' check (status in ('tiep_nhan', 'dang_sua', 'cho_linh_kien', 'da_xong', 'da_tra', 'huy')),
  result text not null default '',
  fee bigint not null default 0,
  paid bigint not null default 0,
  method text not null default 'tien_mat',
  note text not null default '',
  returned_at timestamptz
);
create index if not exists bh_wc_status on bh_warranty_claims (status, created_at desc);
drop trigger if exists bh_wc_code on bh_warranty_claims;
create trigger bh_wc_code before insert on bh_warranty_claims for each row execute function bh_autocode('PBH');

-- Lưu phiếu (tạo / sửa / đổi trạng thái)
create or replace function bh_warranty_save(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare me bh_staff; r bh_warranty_claims; v_id bigint := nullif(p ->> 'id', '')::bigint; st text := coalesce(nullif(p ->> 'status', ''), 'tiep_nhan');
  cu bh_customers; pr bh_products;
begin
  me := bh_need('ban');
  if st not in ('tiep_nhan', 'dang_sua', 'cho_linh_kien', 'da_xong', 'da_tra', 'huy') then raise exception 'Trạng thái không hợp lệ'; end if;
  if nullif(p ->> 'customer_id', '') is not null then select * into cu from bh_customers where id = (p ->> 'customer_id')::bigint; end if;
  if nullif(p ->> 'product_id', '') is not null then select * into pr from bh_products where id = (p ->> 'product_id')::bigint; end if;
  if v_id is null then
    if coalesce(btrim(p ->> 'issue'), '') = '' then raise exception 'Nhập tình trạng lỗi / yêu cầu của khách'; end if;
    if cu.id is null and coalesce(btrim(p ->> 'customer_name'), '') = '' then raise exception 'Nhập tên khách hàng'; end if;
    insert into bh_warranty_claims (staff, customer_id, customer_name, phone, product_id, product_name, serial, invoice_code, sold_at, warranty_end, in_warranty, issue, accessories, technician, expected_at, fee, note)
    values (me.username, cu.id, coalesce(cu.name, left(btrim(p ->> 'customer_name'), 120)), coalesce(nullif(btrim(p ->> 'phone'), ''), cu.phone, ''),
      pr.id, coalesce(pr.name, left(coalesce(p ->> 'product_name', ''), 200)), left(btrim(coalesce(p ->> 'serial', '')), 80), upper(btrim(coalesce(p ->> 'invoice_code', ''))),
      nullif(p ->> 'sold_at', '')::timestamptz, nullif(p ->> 'warranty_end', '')::date, coalesce(nullif(p ->> 'warranty_end', '')::date >= current_date, false),
      left(p ->> 'issue', 1000), left(coalesce(p ->> 'accessories', ''), 300), left(coalesce(p ->> 'technician', ''), 80), nullif(p ->> 'expected_at', '')::date,
      greatest(coalesce((p ->> 'fee')::bigint, 0), 0), left(coalesce(p ->> 'note', ''), 500))
    returning * into r;
  else
    select * into r from bh_warranty_claims where id = v_id for update;
    if not found then raise exception 'Không tìm thấy phiếu'; end if;
    if r.status in ('da_tra', 'huy') then raise exception 'Phiếu đã đóng, không sửa được'; end if;
    if st = 'da_tra' then raise exception 'Dùng nút "Trả máy cho khách" để đóng phiếu'; end if;
    update bh_warranty_claims set status = st, issue = coalesce(left(p ->> 'issue', 1000), issue), accessories = coalesce(left(p ->> 'accessories', 300), accessories),
      technician = coalesce(left(p ->> 'technician', 80), technician), expected_at = case when p ? 'expected_at' then nullif(p ->> 'expected_at', '')::date else expected_at end,
      result = coalesce(left(p ->> 'result', 1000), result), fee = case when p ? 'fee' then greatest(coalesce((p ->> 'fee')::bigint, 0), 0) else fee end, note = coalesce(left(p ->> 'note', 500), note), updated_at = now()
    where id = v_id returning * into r;
  end if;
  return jsonb_build_object('id', r.id, 'code', r.code);
end $$;

-- Trả máy cho khách + thu phí (nếu có)
create or replace function bh_warranty_return(p_id bigint, p_paid bigint, p_method text default 'tien_mat') returns void language plpgsql security definer set search_path = public as $$
declare me bh_staff; r bh_warranty_claims; pd bigint;
begin
  me := bh_need('ban');
  select * into r from bh_warranty_claims where id = p_id for update;
  if not found then raise exception 'Không tìm thấy phiếu'; end if;
  if r.status in ('da_tra', 'huy') then raise exception 'Phiếu đã đóng'; end if;
  pd := least(greatest(coalesce(p_paid, r.fee), 0), r.fee);
  if pd < r.fee and r.customer_id is null then raise exception 'Khách lẻ phải trả đủ phí. Chọn khách hàng để ghi nợ.'; end if;
  update bh_warranty_claims set status = 'da_tra', paid = pd, method = coalesce(nullif(p_method, ''), 'tien_mat'), returned_at = now(), updated_at = now() where id = p_id;
  if pd > 0 then
    insert into bh_cash (code, staff, kind, method, amount, category, partner_type, partner_id, partner_name, ref, auto)
    values (bh_code('PT'), me.username, 'thu', coalesce(nullif(p_method, ''), 'tien_mat'), pd, 'Thu phí bảo hành, sửa chữa', case when r.customer_id is null then 'khac' else 'kh' end, r.customer_id, r.customer_name, r.code, true);
  end if;
  if r.fee - pd > 0 then update bh_customers set debt = debt + (r.fee - pd), last_tx_at = now() where id = r.customer_id; end if;
end $$;

alter table bh_warranty_claims enable row level security;
revoke all on bh_warranty_claims from anon, authenticated;
grant all on bh_warranty_claims to service_role;
grant select on bh_warranty_claims to authenticated;
drop policy if exists bh_read on bh_warranty_claims;
create policy bh_read on bh_warranty_claims for select to authenticated using (bh_staff_ok());
drop trigger if exists bh_audit on bh_warranty_claims;
create trigger bh_audit after insert or update or delete on bh_warranty_claims for each row execute function bh_audit_trg();
grant usage, select on sequence bh_warranty_claims_id_seq to authenticated;
revoke all on function bh_warranty_save(jsonb) from public, anon; grant execute on function bh_warranty_save(jsonb) to authenticated, service_role;
revoke all on function bh_warranty_return(bigint, bigint, text) from public, anon; grant execute on function bh_warranty_return(bigint, bigint, text) to authenticated, service_role;
