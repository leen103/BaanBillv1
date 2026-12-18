-- ข้อมูลบิลจริงที่มีอยู่แล้ว (จากไฟล์ Excel และรูปบิล) — แก้หรือลบได้ในแอป

insert into periods (utility, month, main_prev, main_cur, main_read_date, sub_prev, sub_cur, sub_read_date, ft, service, vat, bill_total, due_date, note) values
 ('electric','2569-09', 4222, 5516, '2026-09-21', 2743.6, 3149.7, '2026-09-21', 0.1623, 24.62, 0.07, 5952.02, null, 'ใบเสร็จ PEA ก.ย. 69: ค่าพลังงาน 5,328.00 / Ft 210.02 / บริการ 24.62 / VAT 389.38'),
 ('electric','2569-10', 5516, 6782, '2026-10-22', 3149.7, 3449.6, '2026-10-27', 0.1623, 24.62, 0.07, 5816.58, '2026-11-01', 'บิล PEA ต.ค. 69: ค่าพลังงาน 5,205.97 / Ft 205.47 / บริการ 24.62 / VAT 380.52')
on conflict do nothing;

-- ค่าน้ำ กปภ. (ส.ค. ใช้อัตราเดิม จึงกรอกค่าน้ำตามบิล)
insert into periods (utility, month, main_prev, main_cur, main_read_date, sub_prev, sub_cur, sub_read_date, service, vat, minimum, base_override, zero_share, bill_total, note) values
 ('water','2569-08', 1435, 1455, '2026-08-01', null, null, null, 30, 0.07, 0, 262, 0.5, 312.44, 'อัตราเดิม (ไม่มีขั้นต่ำ) · ยังไม่มีเลขมิเตอร์ย่อยตรงรอบ'),
 ('water','2569-09', 1455, 1455, '2026-09-01', null, null, null, 30, 0.07, 0, null, 0.5, 32.10, '0 หน่วย — มีแค่ค่าบริการ 30 + VAT'),
 ('water','2569-10', 1455, 1455, '2026-10-01', null, null, null, 30, 0.07, 150, null, 0.5, 192.60, 'ขั้นต่ำ 150 · มิเตอร์หลัก 0 หน่วย จึงหารครึ่ง'),
 ('water','2569-11', 1455, null, null, 52.416, 78.777, '2026-10-27', 30, 0.07, 150, null, 0.5, null, 'เลขย่อยจากรูป 21 ก.ย. และ 27 ต.ค. · รอเลขมิเตอร์หลักจากบิล กปภ.')
on conflict do nothing;
