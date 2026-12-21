-- ค่าเช่าบ้าน 26/147 · 26/148
-- อัตราค่าเช่า (ขึ้นค่าเช่าตามสัญญาได้ล่วงหน้า · บิลเดือนที่ผ่านมาไม่เปลี่ยน)
create table if not exists rent_rates (
  id          uuid primary key default gen_random_uuid(),
  house       text not null check (house in ('26/147', '26/148')),
  from_month  text not null,
  amount      numeric(12, 2) not null check (amount >= 0),
  notify      boolean not null default false,
  note        text,
  created_at  timestamptz not null default now(),
  unique (house, from_month)
);

-- สลิปโอนค่าเช่า (1 สลิปจ่ายได้หลายหลัง)
create table if not exists rent_slips (
  id             uuid primary key default gen_random_uuid(),
  month          text not null,
  houses         text not null,
  photo_id       uuid references photos(id) on delete set null,
  ai             jsonb,
  amount         numeric(12, 2),
  transfer_date  date,
  transfer_time  text,
  receiver_name  text,
  checks         jsonb,
  status         text not null default 'draft' check (status in ('draft', 'pending', 'approved', 'rejected')),
  uploaded_by    uuid references users(id),
  created_at     timestamptz not null default now()
);

-- เจ้าของยืนยันรับเงินค่าเช่า แยกรายหลัง
create table if not exists rent_payments (
  month          text not null,
  house          text not null check (house in ('26/147', '26/148')),
  amount         numeric(12, 2) not null,
  received_date  date,
  slip_id        uuid references rent_slips(id) on delete set null,
  confirmed_by   uuid references users(id),
  confirmed_at   timestamptz not null default now(),
  primary key (month, house)
);

alter table rent_rates    enable row level security;
alter table rent_slips    enable row level security;
alter table rent_payments enable row level security;

-- อัตราเริ่มต้น (เจ้าของแก้ได้ในแอป)
insert into rent_rates (house, from_month, amount)
select v.house, v.from_month, v.amount from (values ('26/147', '2569-07', 16000), ('26/147', '2570-01', 18000), ('26/148', '2566-08', 13000), ('26/148', '2567-08', 14000), ('26/148', '2568-08', 15000)) as v(house, from_month, amount)
where not exists (select 1 from rent_rates);
