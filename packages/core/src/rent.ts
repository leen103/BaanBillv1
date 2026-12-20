import { r2 } from "./calc";
import { monthLabel } from "./format";

/** บ้านที่ให้เช่า · deductUtilities = หักส่วนค่าน้ำไฟของเจ้าของออกจากค่าเช่าหลังนี้ */
export const HOUSES = [
  { id: "26/147", deductUtilities: true },
  { id: "26/148", deductUtilities: false },
] as const;
export type HouseId = (typeof HOUSES)[number]["id"];
export const isHouse = (h: unknown): h is HouseId => HOUSES.some((x) => x.id === h);

export interface RentRate {
  id: string;
  house: HouseId;
  /** เริ่มใช้ตั้งแต่รอบนี้ "2570-01" (พ.ศ.) */
  fromMonth: string;
  amount: number;
  /** แจ้งลูกบ้านล่วงหน้า (ป้ายบนหน้าหลักลูกบ้าน) */
  notify: boolean;
  note?: string | null;
}

/** ค่าเช่าของบ้านในเดือนนั้น = อัตราล่าสุดที่เริ่มใช้ไม่เกินเดือนนั้น */
export function rentRateFor(rates: RentRate[], house: HouseId, month: string): RentRate | null {
  return rates.filter((r) => r.house === house && r.fromMonth <= month).sort((a, b) => b.fromMonth.localeCompare(a.fromMonth))[0] ?? null;
}

/** เดือนก่อนหน้าแบบ พ.ศ. "2570-01" → "2569-12" */
export function prevMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return m <= 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

export type RentStatus = "unpaid" | "pending" | "paid";

export interface RentSlip {
  id: string;
  month: string;
  houses: HouseId[];
  amount: number | null;
  transferDate: string | null;
  transferTime: string | null;
  receiverName: string | null;
  checks: SlipCheck[];
  status: "draft" | "pending" | "approved" | "rejected";
  uploadedByRole: "owner" | "tenant";
  createdAt: string;
}

export interface SlipCheck {
  key: "amount" | "receiver" | "date";
  ok: boolean | null;
  label: string;
  detail: string;
}

export interface RentHouseBill {
  house: HouseId;
  /** ค่าเช่าตามสัญญา (null = ยังไม่ตั้งอัตรา) */
  rent: number | null;
  deductUtilities: boolean;
  /** ส่วนของเจ้าของจากบิลเดือนก่อน · null = บิลยังไม่ครบ */
  deduct: { electric: number | null; water: number | null; month: string; ready: boolean } | null;
  /** ยอดที่ต้องโอน · null = ยังคิดไม่ได้ */
  net: number | null;
  status: RentStatus;
  received: { amount: number; date: string | null; confirmedAt: string | null } | null;
  slip: RentSlip | null;
}

export interface RentBill {
  month: string;
  dueDate: string;
  houses: RentHouseBill[];
  total: number | null;
  paid: number;
  /** รอบเดือนที่มีให้เลือก (มีอัตราค่าเช่า) */
  months: string[];
  promptpay: { ready: boolean; name: string | null; masked: string | null };
  /** ค่าเช่าใหม่ที่จะเริ่มหลังเดือนนี้ และเจ้าของเลือกแจ้งลูกบ้าน */
  upcoming: { house: HouseId; amount: number; fromMonth: string; previous: number | null }[];
}

/** ยอดโอนของบ้าน = ค่าเช่า − ส่วนน้ำไฟของเจ้าของ (เฉพาะหลังที่หัก) */
export function rentNet(rent: number | null, deductUtilities: boolean, deduct: RentHouseBill["deduct"]): number | null {
  if (rent == null) return null;
  if (!deductUtilities) return r2(rent);
  if (!deduct || !deduct.ready) return null;
  return r2(rent - (deduct.electric ?? 0) - (deduct.water ?? 0));
}

/** ข้อความแจ้งลูกบ้าน (LINE) */
export function rentMessage(b: RentBill): string {
  const lines = [`บิลค่าเช่า ${monthLabel(b.month, true)}`];
  for (const h of b.houses) {
    if (h.net == null) {
      lines.push(`บ้าน ${h.house}: รอบิลน้ำไฟ`);
      continue;
    }
    lines.push(`บ้าน ${h.house}: ${fmt(h.net)} บาท`);
    if (h.deductUtilities && h.deduct && h.rent != null) {
      lines.push(`  ค่าเช่า ${fmt(h.rent)}`);
      if (h.deduct.electric) lines.push(`  หักค่าไฟส่วนเจ้าของ (บิล ${monthLabel(h.deduct.month)}) -${fmt(h.deduct.electric)}`);
      if (h.deduct.water) lines.push(`  หักค่าน้ำส่วนเจ้าของ (บิล ${monthLabel(h.deduct.month)}) -${fmt(h.deduct.water)}`);
    }
    if (h.status === "paid") lines.push("  ✓ ได้รับแล้ว");
  }
  if (b.total != null) lines.push(`รวม ${fmt(b.total)} บาท · ครบกำหนด ${b.dueDate.slice(8)}/${b.dueDate.slice(5, 7)}`);
  return lines.join("\n");
}
const fmt = (x: number) => x.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// ---------- PromptPay QR (มาตรฐาน EMVCo · ไม่ต้องใช้ API ธนาคาร) ----------

const tlv = (id: string, v: string) => `${id}${String(v.length).padStart(2, "0")}${v}`;

/** CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF) ตามสเปก Thai QR */
export function crc16(s: string): string {
  let crc = 0xffff;
  for (let i = 0; i < s.length; i++) {
    crc ^= s.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

export type PromptPayType = "phone" | "id";

/** เบอร์ 10 หลัก หรือเลขบัตร 13 หลัก → ข้อความสำหรับสร้าง QR พร้อมเพย์ (มียอดเงิน) */
export function promptPayPayload(type: PromptPayType, rawId: string, amount: number | null): string {
  const id = rawId.replace(/\D/g, "");
  const target = type === "phone" ? tlv("01", `0066${id.replace(/^0/, "")}`.padStart(13, "0")) : tlv("02", id);
  const body =
    tlv("00", "01") +
    tlv("01", amount != null ? "12" : "11") +
    tlv("29", tlv("00", "A000000677010111") + target) +
    tlv("58", "TH") +
    tlv("53", "764") +
    (amount != null ? tlv("54", amount.toFixed(2)) : "") +
    "6304";
  return body + crc16(body);
}

export function validPromptPay(type: PromptPayType, rawId: string): boolean {
  const id = rawId.replace(/\D/g, "");
  return type === "phone" ? /^0\d{9}$/.test(id) : /^\d{13}$/.test(id);
}

export function maskPromptPay(type: PromptPayType, rawId: string): string {
  const id = rawId.replace(/\D/g, "");
  return type === "phone" ? `${id.slice(0, 3)}-XXX-${id.slice(-4)}` : `X-XXXX-XXXXX-${id.slice(-3, -1)}-${id.slice(-1)}`;
}
