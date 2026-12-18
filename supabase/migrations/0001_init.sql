-- BaanBill schema (Supabase Postgres)
-- ทุกตารางเปิด RLS และไม่มี policy: เข้าถึงได้เฉพาะ API ฝั่งเซิร์ฟเวอร์ (Vercel) เท่านั้น
-- เพื่อให้ลูกบ้านเห็นเฉพาะส่วนของตัวเอง

create table if not exists users (
  id          uuid primary key default gen_random_uuid(),
  email       text not null unique,
  auth_id     text,
  role        text check (role in ('owner','tenant')),
  status      text not null default 'pending' check (status in ('active','pending')),
  created_at  timestamptz not null default now()
);

-- 1 แถว = บิล 1 รอบ ของ 1 สาธารณูปโภค (month เป็น พ.ศ. เช่น '2569-10')
create table if not exists periods (
  utility        text not null check (utility in ('electric','water')),
  month          text not null,
  main_prev      double precision,
  main_cur       double precision,
  main_read_date text,
  sub_prev       double precision,
  sub_cur        double precision,
  sub_read_date  text,
  ft             double precision,
  service        double precision,
  vat            double precision,
  minimum        double precision,
  discount       double precision,
  base_override  double precision,
  zero_share     double precision,
  bill_total     double precision,
  due_date       text,
  note           text,
  updated_at     timestamptz not null default now(),
  primary key (utility, month)
);

-- รูปมิเตอร์ (ย่อแล้ว ~200KB/รูป) เก็บในฐานข้อมูลเลย ไม่ต้องตั้ง Storage
create table if not exists photos (
  id          uuid primary key default gen_random_uuid(),
  mime        text not null,
  data        bytea not null,
  created_at  timestamptz not null default now()
);

create table if not exists readings (
  id             uuid primary key default gen_random_uuid(),
  utility        text not null check (utility in ('electric','water')),
  month          text not null,
  value          double precision,
  ai_value       double precision,
  ai_confidence  text,
  ai_note        text,
  read_date      text,
  photo_id       uuid references photos(id) on delete set null,
  taken_by       uuid not null references users(id),
  status         text not null default 'draft' check (status in ('draft','pending','approved','rejected','retake')),
  reviewed_by    uuid references users(id),
  reviewed_at    timestamptz,
  review_note    text,
  created_at     timestamptz not null default now()
);
create index if not exists idx_readings_status on readings(status);
create index if not exists idx_readings_month on readings(utility, month);

-- เจ้าของกดยืนยันว่าได้รับเงินจากลูกบ้าน
create table if not exists payments (
  month            text primary key,
  amount_received  double precision not null,
  received_date    text not null,
  confirmed_by     uuid references users(id),
  confirmed_at     timestamptz not null default now()
);

create table if not exists settings (
  key    text primary key,
  value  text not null
);

alter table users    enable row level security;
alter table periods  enable row level security;
alter table photos   enable row level security;
alter table readings enable row level security;
alter table payments enable row level security;
alter table settings enable row level security;
