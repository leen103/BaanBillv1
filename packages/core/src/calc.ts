import { DEFAULT_TARIFFS, type Tier, type Tariffs } from "./tariffs";

/** ปัดเศษ 2 ตำแหน่งแบบ Excel ROUND (กันปัญหาทศนิยมของ float) */
export function r2(x: number): number {
  return Math.round((x + (x >= 0 ? 1e-9 : -1e-9)) * 100) / 100;
}
export function r3(x: number): number {
  return Math.round((x + (x >= 0 ? 1e-9 : -1e-9)) * 1000) / 1000;
}

export interface TierRow {
  from: number;
  to: number;
  units: number;
  rate: number;
  cost: number;
}

/** คิดค่าแบบขั้นบันได คืนยอดรวม (ปัด 2 ตำแหน่ง) และรายละเอียดแต่ละขั้น */
export function tierCost(units: number, tiers: Tier[]): { cost: number; rows: TierRow[] } {
  let left = Math.max(0, units);
  let start = 1;
  let cost = 0;
  const rows: TierRow[] = [];
  for (const t of tiers) {
    if (left <= 0) break;
    const size = t.size == null ? left : Math.min(left, t.size);
    const c = size * t.rate;
    rows.push({ from: start, to: start + size - 1, units: size, rate: t.rate, cost: r2(c) });
    cost += c;
    left -= size;
    start += size;
  }
  return { cost: r2(cost), rows };
}

export interface PartyShare {
  /** หน่วยที่ใช้ (null = แบ่งตามสัดส่วนที่ตกลง เพราะหน่วยรวมเป็น 0) */
  units: number | null;
  /** ค่าพลังงาน/ค่าน้ำฐาน */
  base: number;
  /** ค่า Ft (เฉพาะค่าไฟ) */
  ft: number;
  /** ค่าบริการส่วนของฝ่ายนี้ */
  service: number;
  /** รวมก่อน VAT */
  subtotal: number;
  vat: number;
  /** ยอดที่ต้องจ่าย */
  total: number;
}

export interface SplitOk {
  ok: true;
  utility: "electric" | "water";
  totalUnits: number;
  /** ค่าพลังงาน/ค่าน้ำฐานของทั้งบิล */
  base: number;
  /** อัตราเฉลี่ยต่อหน่วย (ทั้งสองฝ่ายจ่ายเท่ากัน) */
  avgRate: number | null;
  ftTotal: number;
  service: number;
  subtotal: number;
  vatTotal: number;
  total: number;
  tiers: TierRow[];
  /** สัดส่วนของเจ้าของ 0–1 */
  ownerShare: number;
  owner: PartyShare;
  tenant: PartyShare;
  /** ส่วนต่างจากยอดบิลจริง (ถ้ากรอกยอดบิล) */
  diff: number | null;
  matchesBill: boolean | null;
}

export interface SplitError {
  ok: false;
  utility: "electric" | "water";
  reason: string;
  code: "missing_main" | "missing_sub" | "no_usage" | "sub_exceeds_main" | "meter_decreased";
}

export type SplitResult = SplitOk | SplitError;

function isNum(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

function splitParty(
  base: number,
  ft: number,
  service: number,
  vatRate: number,
  ownerShare: number,
  ownerUnits: number | null,
  tenantUnits: number | null,
  ownerFtExact: number | null,
): { owner: PartyShare; tenant: PartyShare; subtotal: number; vatTotal: number; total: number } {
  // ค่าฐาน: แบ่งตามสัดส่วน เศษสตางค์ไปฝั่งลูกบ้าน
  const baseO = r2(base * ownerShare);
  const baseT = r2(base - baseO);
  // Ft: คิดตามหน่วยของแต่ละคน เศษสตางค์ไปฝั่งลูกบ้าน
  const ftO = ownerFtExact ?? r2(ft * ownerShare);
  const ftT = r2(ft - ftO);
  // ค่าบริการ: หารเท่ากัน
  const svcO = r2(service / 2);
  const svcT = r2(service - svcO);
  const subO = r2(baseO + ftO + svcO);
  const subT = r2(baseT + ftT + svcT);
  const subtotal = r2(base + ft + service);
  // VAT คิดจากยอดของแต่ละคน; ยอดรวม VAT = VAT ของทั้งบิล (เศษไปฝั่งลูกบ้าน)
  const vatTotal = r2(subtotal * vatRate);
  const vatO = r2(subO * vatRate);
  const vatT = r2(vatTotal - vatO);
  return {
    owner: { units: ownerUnits, base: baseO, ft: ftO, service: svcO, subtotal: subO, vat: vatO, total: r2(subO + vatO) },
    tenant: { units: tenantUnits, base: baseT, ft: ftT, service: svcT, subtotal: subT, vat: vatT, total: r2(subT + vatT) },
    subtotal,
    vatTotal,
    total: r2(subtotal + vatTotal),
  };
}

export interface ElectricInput {
  mainPrev: number | null;
  mainCur: number | null;
  subPrev: number | null;
  subCur: number | null;
  /** ค่า Ft บาท/หน่วย ของรอบนี้ */
  ft: number;
  service?: number;
  vat?: number;
  billTotal?: number | null;
}

/**
 * ค่าไฟ: PEA คิดขั้นบันไดจากหน่วยรวมของมิเตอร์หลักครั้งเดียว
 * แล้วแบ่งค่าพลังงานตามสัดส่วนหน่วย (ทั้งสองฝ่ายจ่ายอัตราเฉลี่ยเท่ากัน)
 * Ft ตามหน่วยของแต่ละคน · ค่าบริการหาร 2 · VAT จากยอดของแต่ละคน
 */
export function splitElectric(input: ElectricInput, tariffs: Tariffs = DEFAULT_TARIFFS): SplitResult {
  const u = "electric" as const;
  if (!isNum(input.mainPrev) || !isNum(input.mainCur)) return { ok: false, utility: u, code: "missing_main", reason: "รอเลขมิเตอร์หลักจากบิล PEA" };
  if (!isNum(input.subPrev) || !isNum(input.subCur)) return { ok: false, utility: u, code: "missing_sub", reason: "รอเลขมิเตอร์ย่อย" };
  const E = Math.round(input.mainCur - input.mainPrev);
  const H = Math.round(input.subCur - input.subPrev);
  if (E < 0 || H < 0) return { ok: false, utility: u, code: "meter_decreased", reason: "เลขมิเตอร์ครั้งนี้น้อยกว่าครั้งก่อน ตรวจเลขอีกครั้ง" };
  if (E === 0) return { ok: false, utility: u, code: "no_usage", reason: "มิเตอร์หลักไม่ขยับ (0 หน่วย)" };
  if (H > E) return { ok: false, utility: u, code: "sub_exceeds_main", reason: `มิเตอร์ย่อย (${H}) มากกว่ามิเตอร์หลัก (${E}) ตรวจเลขอีกครั้ง` };
  const I = E - H;
  const service = input.service ?? tariffs.electric.service;
  const vat = input.vat ?? tariffs.vat;
  const { cost: base, rows } = tierCost(E, tariffs.electric.tiers);
  const ftTotal = r2(E * input.ft);
  const ftOwner = r2(H * input.ft);
  const s = splitParty(base, ftTotal, service, vat, H / E, H, I, ftOwner);
  const diff = isNum(input.billTotal) ? r2(s.total - input.billTotal) : null;
  return {
    ok: true,
    utility: u,
    totalUnits: E,
    base,
    avgRate: base / E,
    ftTotal,
    service,
    subtotal: s.subtotal,
    vatTotal: s.vatTotal,
    total: s.total,
    tiers: rows,
    ownerShare: H / E,
    owner: s.owner,
    tenant: s.tenant,
    diff,
    matchesBill: diff == null ? null : Math.abs(diff) <= 0.01,
  };
}

export interface WaterInput {
  mainPrev: number | null;
  mainCur: number | null;
  subPrev?: number | null;
  subCur?: number | null;
  minimum?: number;
  service?: number;
  vat?: number;
  discount?: number;
  /** ค่าน้ำตามบิล (ใช้แทนสูตร เช่นบิลเก่าที่ใช้อัตราอื่น) */
  baseOverride?: number | null;
  /** กรณีพิเศษเท่านั้น (เช่น มิเตอร์หลักค้างจากอุบัติเหตุ): สัดส่วนของเจ้าของที่ตกลงกัน เช่น 0.5 = หารครึ่ง */
  zeroShare?: number | null;
  billTotal?: number | null;
}

/**
 * ค่าน้ำ: ขั้นบันไดจากหน่วยมิเตอร์หลัก (ไม่ต่ำกว่าขั้นต่ำ) แล้วแบ่งตามสัดส่วนหน่วย
 * ปกติ: เจ้าของ = มิเตอร์ย่อย · ลูกบ้าน = หลัก − ย่อย (เหมือนค่าไฟ)
 * กรณีพิเศษ: ถ้ากำหนด zeroShare จะหารตามสัดส่วนที่ตกลงแทน
 */
export function splitWater(input: WaterInput, tariffs: Tariffs = DEFAULT_TARIFFS): SplitResult {
  const u = "water" as const;
  if (!isNum(input.mainPrev) || !isNum(input.mainCur)) return { ok: false, utility: u, code: "missing_main", reason: "รอเลขมิเตอร์หลักจากบิล กปภ." };
  const E = Math.round(input.mainCur - input.mainPrev);
  if (E < 0) return { ok: false, utility: u, code: "meter_decreased", reason: "เลขมิเตอร์หลักครั้งนี้น้อยกว่าครั้งก่อน" };
  const hasSub = isNum(input.subPrev) && isNum(input.subCur);
  const H = hasSub ? r3((input.subCur as number) - (input.subPrev as number)) : null;
  if (H != null && H < 0) return { ok: false, utility: u, code: "meter_decreased", reason: "เลขมิเตอร์ย่อยครั้งนี้น้อยกว่าครั้งก่อน" };
  const minimum = input.minimum ?? tariffs.water.minimum;
  const service = input.service ?? tariffs.water.service;
  const vat = input.vat ?? tariffs.vat;
  const t = tierCost(E, tariffs.water.tiers);
  const base = r2((isNum(input.baseOverride) ? input.baseOverride : Math.max(t.cost, minimum)) - (input.discount ?? 0));
  let share: number;
  const special = isNum(input.zeroShare);
  if (special) share = input.zeroShare as number;
  else if (E === 0) return { ok: false, utility: u, code: "no_usage", reason: "มิเตอร์หลักไม่ขยับ (0 หน่วย) · ตรวจบิล กปภ. หรือเปิด \"กรณีพิเศษ: หารตามที่ตกลง\"" };
  else if (H == null) return { ok: false, utility: u, code: "missing_sub", reason: "รอเลขมิเตอร์ย่อย" };
  else if (H > E) return { ok: false, utility: u, code: "sub_exceeds_main", reason: `มิเตอร์ย่อย (${H}) มากกว่ามิเตอร์หลัก (${E}) ควรตรวจมิเตอร์หลัก` };
  else share = H / E;
  const ownerUnits = special ? null : H;
  const tenantUnits = special || H == null ? null : r3(E - H);
  const s = splitParty(base, 0, service, vat, share, ownerUnits, tenantUnits, 0);
  const diff = isNum(input.billTotal) ? r2(s.total - input.billTotal) : null;
  return {
    ok: true,
    utility: u,
    totalUnits: E,
    base,
    avgRate: E > 0 ? base / E : null,
    ftTotal: 0,
    service,
    subtotal: s.subtotal,
    vatTotal: s.vatTotal,
    total: s.total,
    tiers: isNum(input.baseOverride) ? [] : t.rows,
    ownerShare: share,
    owner: s.owner,
    tenant: s.tenant,
    diff,
    matchesBill: diff == null ? null : Math.abs(diff) <= 0.01,
  };
}
