import type { PartyShare, SplitResult } from "./calc";

export type Utility = "electric" | "water";
export type Role = "owner" | "tenant";
export type UserStatus = "active" | "pending";
export type ReadingStatus = "draft" | "pending" | "approved" | "rejected" | "retake";
export type PaymentStatus = "unpaid" | "partial" | "paid";

export interface Me {
  id: string;
  email: string;
  role: Role | null;
  status: UserStatus;
  canBeOwner: boolean;
}

/** ข้อมูลบิล 1 รอบ ของ 1 สาธารณูปโภค (เดือนแบบ พ.ศ. "2569-10") */
export interface Period {
  utility: Utility;
  month: string;
  mainPrev: number | null;
  mainCur: number | null;
  mainReadDate: string | null;
  subPrev: number | null;
  subCur: number | null;
  subReadDate: string | null;
  ft: number | null;
  service: number | null;
  vat: number | null;
  minimum: number | null;
  discount: number | null;
  baseOverride: number | null;
  zeroShare: number | null;
  ownerFixed: number | null;
  billTotal: number | null;
  dueDate: string | null;
  note: string | null;
  updatedAt?: string;
}

export interface Reading {
  id: string;
  utility: Utility;
  month: string;
  value: number | null;
  aiValue: number | null;
  aiConfidence: "high" | "medium" | "low" | null;
  aiNote: string | null;
  readDate: string | null;
  hasPhoto: boolean;
  takenByRole: Role;
  takenByEmail?: string;
  status: ReadingStatus;
  prevValue: number | null;
  reviewNote: string | null;
  createdAt: string;
}

/** การรับเงินแยกรายการ (ค่าไฟ / ค่าน้ำ จ่ายไม่พร้อมกันได้) */
export interface PaymentPart {
  due: number;
  received: number | null;
  receivedDate: string | null;
  status: PaymentStatus;
}

export interface Payment {
  month: string;
  amountDue: number;
  amountReceived: number | null;
  receivedDate: string | null;
  status: PaymentStatus;
  confirmedAt: string | null;
  parts: { electric: PaymentPart | null; water: PaymentPart | null };
}

export interface OwnerMonth {
  month: string;
  electric: { period: Period | null; split: SplitResult | null };
  water: { period: Period | null; split: SplitResult | null };
  tenantTotal: number | null;
  ownerTotal: number | null;
  payment: Payment | null;
  bills?: MonthBills;
}

export interface TenantUtility {
  /** หน่วยรวมมิเตอร์หลัก / มิเตอร์ย่อย (เพื่อให้ตรวจสูตรได้) */
  mainUnits: number | null;
  subUnits: number | null;
  avgRate: number | null;
  ftRate: number | null;
  serviceTotal: number | null;
  share: PartyShare | null;
  /** ส่วนของเจ้าของ (หักในค่าเช่า) + ยอดบิลเต็ม · ลูกบ้านเห็นยอดนี้ในบิลค่าเช่าอยู่แล้ว */
  ownerTotal?: number | null;
  billTotal?: number | null;
  ownerSpecial?: string | null;
  status: "ready" | "waiting";
  reason?: string;
}

export interface TenantMonth {
  month: string;
  electric: TenantUtility;
  water: TenantUtility;
  total: number | null;
  dueDate: string | null;
  payment: Payment | null;
  bills?: MonthBills;
}

/** ค่าที่อ่านจากบิล PEA / กปภ. (มิเตอร์หลัก + ยอดบิล) */
export interface BillFields {
  mainPrev: number | null;
  mainCur: number | null;
  mainReadDate: string | null;
  ft: number | null;
  billTotal: number | null;
  dueDate: string | null;
}
export type BillStatus = "draft" | "pending" | "approved" | "rejected";

/** รูปบิลที่เจ้าของหรือลูกบ้านอัปโหลด */
export interface Bill extends BillFields {
  /** ลูกบ้าน + มีรอบก่อนหน้า → เลขครั้งก่อนถูกล็อก แก้ไม่ได้ (เจ้าของแก้ได้) */
  prevLocked?: boolean;
  /** เลขครั้งนี้ของรอบก่อนหน้า */
  prevFromLast?: number | null;
  /** รอบนี้มีบิลแล้ว → ข้อความเตือน ห้ามส่งซ้ำ */
  duplicate?: string | null;
  /** เลขครั้งก่อนที่ AI อ่านจากบิล (ใช้เตือนถ้าไม่ตรง) */
  aiPrev?: number | null;
  id: string;
  utility: Utility;
  month: string;
  ai: (BillFields & { month: string | null; confidence: "high" | "medium" | "low" | null; note: string | null }) | null;
  hasPhoto: boolean;
  takenByRole: Role;
  takenByEmail?: string;
  status: BillStatus;
  reviewNote: string | null;
  createdAt: string;
}

/** id รูปบิลที่อนุมัติแล้วของเดือนนั้น (ไว้เปิดดูรูป) */
export interface MonthBills {
  electric: string | null;
  water: string | null;
}
