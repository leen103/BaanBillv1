-- กรณีพิเศษ: เจ้าของจ่ายยอดตายตัว (บาท รวม VAT) ที่เหลือลูกบ้านจ่าย เช่น เดือนที่น้ำรั่ว
alter table periods add column if not exists owner_fixed double precision;

-- บิลน้ำอ่าน 1 ธ.ค. 69 (ใช้น้ำช่วง พ.ย.) · 149 หน่วย · น้ำรั่ว → เจ้าของจ่าย 300 ที่เหลือลูกบ้าน
insert into periods (utility, month, main_prev, main_cur, main_read_date, sub_prev, sub_cur, sub_read_date, service, vat, minimum, owner_fixed, bill_total, note)
values ('water', '2569-12', 1469, 1618, '2026-12-01', 78.777, 106.326, null, 30, 0.07, 150, 300, 4399.31,
        'บิล กปภ. อ่าน 1 ธ.ค. 69 · 149 หน่วย · น้ำรั่ว: ตกลงเจ้าของจ่าย 300 บาท ที่เหลือลูกบ้าน')
on conflict (utility, month) do nothing;
