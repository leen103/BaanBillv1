-- รูปบิล PEA / กปภ. ที่เจ้าของหรือลูกบ้านอัปโหลด
-- เจ้าของอัปโหลด → อนุมัติทันที · ลูกบ้านอัปโหลด → รอเจ้าของตรวจ
-- อนุมัติแล้วจะนำเลขมิเตอร์หลัก / Ft / ยอดบิล / วันครบกำหนด ไปใส่ในรอบบิล (periods)
create table if not exists bills (
  id              uuid primary key default gen_random_uuid(),
  utility         text not null check (utility in ('electric','water')),
  month           text not null,
  photo_id        uuid references photos(id) on delete set null,
  main_prev       double precision,
  main_cur        double precision,
  main_read_date  text,
  ft              double precision,
  bill_total      double precision,
  due_date        text,
  ai              jsonb,
  taken_by        uuid not null references users(id),
  status          text not null default 'draft' check (status in ('draft','pending','approved','rejected')),
  reviewed_by     uuid references users(id),
  reviewed_at     timestamptz,
  review_note     text,
  created_at      timestamptz not null default now()
);
create index if not exists idx_bills_status on bills(status);
create index if not exists idx_bills_month on bills(utility, month);
alter table bills enable row level security;
