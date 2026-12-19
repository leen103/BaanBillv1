-- รับเงินแยก ค่าไฟ / ค่าน้ำ (จ่ายไม่พร้อมกันได้) · แถวเดิมเป็น 'all' = ยืนยันรวมทั้งเดือน
alter table payments add column if not exists utility text not null default 'all';
alter table payments drop constraint if exists payments_utility_check;
alter table payments add constraint payments_utility_check check (utility in ('all', 'electric', 'water'));
alter table payments drop constraint if exists payments_pkey;
alter table payments add primary key (month, utility);
