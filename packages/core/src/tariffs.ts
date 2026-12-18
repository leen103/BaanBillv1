/**
 * อัตราค่าไฟ/ค่าน้ำ และค่าคงที่ที่ใช้คำนวณ
 *
 * - PEA ประเภท 1.2 (บ้านอยู่อาศัย ใช้เกิน 150 หน่วย) อัตราใหม่ตั้งแต่บิล ก.ย. 2569
 *   ตรวจย้อนกับบิลจริงแล้ว: ก.ย. 69 1,294 หน่วย = 5,328.00 · ต.ค. 69 1,266 หน่วย = 5,205.97
 * - กปภ. ภูเก็ต ประเภท 2 (รหัส 28/29) ตาราง Phuket/Samui/Phangan ของ pwa.co.th
 *   ใช้น้ำเกิน 80 ลบ.ม. คิดอัตราประเภท 3 ตั้งแต่ลูกบาศก์เมตรที่ 81
 *
 * ค่าที่เปลี่ยนตามรอบ (เช่น Ft) เก็บไว้ในข้อมูลของแต่ละรอบบิล ไม่ได้ฝังไว้ที่นี่
 */

export interface Tier {
  /** จำนวนหน่วยในขั้นนี้ (null = ที่เหลือทั้งหมด) */
  size: number | null;
  /** บาทต่อหน่วย */
  rate: number;
}

export interface Tariffs {
  electric: {
    tiers: Tier[];
    /** ค่าบริการรายเดือน (บาท) */
    service: number;
  };
  water: {
    tiers: Tier[];
    /** ค่าน้ำขั้นต่ำ (บาท/เดือน) */
    minimum: number;
    /** ค่าบริการรายเดือน มาตรวัด 1/2 นิ้ว (บาท) */
    service: number;
  };
  vat: number;
  /** กติกาในบ้าน: ค่าบริการหารกี่คน */
  serviceSplit: number;
}

export const DEFAULT_TARIFFS: Tariffs = {
  electric: {
    tiers: [
      { size: 200, rate: 3.0 },
      { size: 200, rate: 4.1584 },
      { size: null, rate: 4.3583 },
    ],
    service: 24.62,
  },
  water: {
    tiers: [
      { size: 10, rate: 18.0 },
      { size: 10, rate: 21.0 },
      { size: 10, rate: 22.0 },
      { size: 20, rate: 23.0 },
      { size: 30, rate: 24.0 },
      // เกิน 80 ลบ.ม. ใช้อัตราประเภท 3 (ภูเก็ต)
      { size: 20, rate: 32.5 },
      { size: 200, rate: 33.5 },
      { size: null, rate: 34.75 },
    ],
    minimum: 150,
    service: 30,
  },
  vat: 0.07,
  serviceSplit: 2,
};
