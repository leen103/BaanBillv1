import type { SplitOk } from "./calc";

export const TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

/** "2569-10" → "ต.ค. 69" */
export function monthLabel(month: string, long = false): string {
  const [y, m] = month.split("-").map(Number);
  const name = TH_MONTHS[(m || 1) - 1] ?? "";
  return long ? `${name} ${y}` : `${name} ${String(y).slice(-2)}`;
}

/** เดือนถัดไปแบบ พ.ศ. "2569-12" → "2570-01" */
export function nextMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return m >= 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}

/** เดือนปัจจุบันแบบ พ.ศ. */
export function currentMonth(d = new Date()): string {
  return `${d.getFullYear() + 543}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** ISO date → "22 ต.ค. 69" */
export function thaiDate(iso?: string | null): string {
  if (!iso) return "–";
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return iso;
  return `${d} ${TH_MONTHS[m - 1]} ${String(y + 543).slice(-2)}`;
}

export function baht(x: number | null | undefined, digits = 2): string {
  if (x == null || !Number.isFinite(x)) return "–";
  return x.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function units(x: number | null | undefined): string {
  if (x == null || !Number.isFinite(x)) return "–";
  return Number.isInteger(x) ? x.toLocaleString("en-US") : x.toLocaleString("en-US", { maximumFractionDigits: 3 });
}

export interface MessageOptions {
  month: string;
  electric?: SplitOk | null;
  water?: SplitOk | null;
  /** ใส่วิธีคิดทุกบรรทัด */
  details?: boolean;
  link?: string | null;
  dueDate?: string | null;
}

/** ข้อความแจ้งลูกบ้าน พร้อมวางใน LINE */
export function tenantMessage(o: MessageOptions): string {
  const lines: string[] = [`ค่าน้ำค่าไฟรอบ ${monthLabel(o.month)}`];
  let total = 0;
  if (o.electric) {
    const t = o.electric.tenant;
    total += t.total;
    lines.push(`ค่าไฟ ${units(t.units)} หน่วย  ${baht(t.total)} บาท`);
    if (o.details) lines.push(`   (ค่าไฟ ${baht(t.base)} + Ft ${baht(t.ft)} + บริการ ${baht(t.service)} + VAT ${baht(t.vat)})`);
  }
  if (o.water) {
    const t = o.water.tenant;
    total += t.total;
    if (t.special) {
      // กรณีพิเศษ (เช่น เจ้าของจ่ายยอดตายตัว) → อธิบายตามที่ตกลง ไม่ใช่สูตรปกติ
      lines.push(`ค่าน้ำ (กรณีพิเศษ)  ${baht(t.total)} บาท`);
      if (o.details) lines.push(`   (${t.special.lines.map(([l, v]) => `${l.replace(/^หัก /, "")} ${baht(Math.abs(v))}`).join(" − ")})`);
    } else {
      lines.push(`ค่าน้ำ ${t.units == null ? "(หารครึ่ง)" : units(t.units) + " ลบ.ม."}  ${baht(t.total)} บาท`);
      if (o.details) lines.push(`   (ค่าน้ำ ${baht(t.base)} + บริการ ${baht(t.service)} + VAT ${baht(t.vat)})`);
    }
  }
  lines.push(`รวมโอน ${baht(Math.round(total * 100) / 100)} บาท${o.dueDate ? " ภายใน " + thaiDate(o.dueDate) : ""}`);
  if (o.link) lines.push(`รายละเอียด: ${o.link}`);
  return lines.join("\n");
}

/** ข้อความจดเองฝั่งเจ้าของ */
export function ownerMessage(o: MessageOptions): string {
  const lines: string[] = [`ส่วนของเจ้าของ ${monthLabel(o.month)}`];
  let total = 0;
  if (o.electric) {
    const w = o.electric.owner;
    total += w.total;
    lines.push(`ค่าไฟ ${units(w.units)} หน่วย  ${baht(w.total)} บาท`);
  }
  if (o.water) {
    const w = o.water.owner;
    total += w.total;
    lines.push(`ค่าน้ำ  ${baht(w.total)} บาท`);
  }
  lines.push(`รวม ${baht(Math.round(total * 100) / 100)} บาท`);
  return lines.join("\n");
}
