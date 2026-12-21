import {
  type Bill,
  type BillFields,
  type MonthBills,
  DEFAULT_TARIFFS,
  r2,
  splitElectric,
  splitWater,
  type OwnerMonth,
  type Payment,
  type Period,
  type Reading,
  type SplitResult,
  type Tariffs,
  type TenantMonth,
  type TenantUtility,
  type Utility,
} from "@baanbill/core";
import type { Db, Row } from "./db";

const n = (v: unknown): number | null => (v == null ? null : typeof v === "number" ? v : Number(v));
const s = (v: unknown): string | null => (v == null ? null : v instanceof Date ? v.toISOString() : String(v));

export function toPeriod(r: Row): Period {
  return {
    utility: r.utility as Utility,
    month: String(r.month),
    mainPrev: n(r.main_prev),
    mainCur: n(r.main_cur),
    mainReadDate: s(r.main_read_date),
    subPrev: n(r.sub_prev),
    subCur: n(r.sub_cur),
    subReadDate: s(r.sub_read_date),
    ft: n(r.ft),
    service: n(r.service),
    vat: n(r.vat),
    minimum: n(r.minimum),
    discount: n(r.discount),
    baseOverride: n(r.base_override),
    zeroShare: n(r.zero_share),
    ownerFixed: n(r.owner_fixed),
    billTotal: n(r.bill_total),
    dueDate: s(r.due_date),
    note: s(r.note),
    updatedAt: s(r.updated_at) ?? undefined,
  };
}

export function toReading(r: Row): Reading {
  return {
    id: String(r.id),
    utility: r.utility as Utility,
    month: String(r.month),
    value: n(r.value),
    aiValue: n(r.ai_value),
    aiConfidence: (r.ai_confidence as Reading["aiConfidence"]) ?? null,
    aiNote: s(r.ai_note),
    readDate: s(r.read_date),
    hasPhoto: r.photo_id != null,
    takenByRole: (r.taker_role as Reading["takenByRole"]) ?? "owner",
    takenByEmail: s(r.taker_email) ?? undefined,
    status: r.status as Reading["status"],
    prevValue: n(r.prev_value),
    reviewNote: s(r.review_note),
    createdAt: s(r.created_at) ?? "",
  };
}

export function toBill(r: Row): Bill {
  let ai: Bill["ai"] = null;
  try {
    ai = r.ai == null ? null : ((typeof r.ai === "string" ? JSON.parse(r.ai) : r.ai) as Bill["ai"]);
  } catch {
    ai = null;
  }
  return {
    id: String(r.id),
    utility: r.utility as Utility,
    month: String(r.month),
    mainPrev: n(r.main_prev),
    mainCur: n(r.main_cur),
    mainReadDate: s(r.main_read_date),
    ft: n(r.ft),
    billTotal: n(r.bill_total),
    dueDate: s(r.due_date),
    ai,
    hasPhoto: r.photo_id != null,
    takenByRole: (r.taker_role as Bill["takenByRole"]) ?? "owner",
    takenByEmail: s(r.taker_email) ?? undefined,
    status: r.status as Bill["status"],
    reviewNote: s(r.review_note),
    createdAt: s(r.created_at) ?? "",
  };
}

/** ใส่ค่าจากบิลที่อนุมัติแล้วลงรอบบิล (ค่าที่ว่างไม่ทับของเดิม) */
export async function applyBill(db: Db, utility: Utility, month: string, f: BillFields) {
  await ensurePeriod(db, utility, month);
  await db.q(
    `update periods set main_prev = coalesce($3, main_prev), main_cur = coalesce($4, main_cur), main_read_date = coalesce($5, main_read_date),
       ft = coalesce($6, ft), bill_total = coalesce($7, bill_total), due_date = coalesce($8, due_date), updated_at = now()
     where utility = $1 and month = $2`,
    [utility, month, f.mainPrev, f.mainCur, f.mainReadDate, utility === "electric" ? f.ft : null, f.billTotal, f.dueDate],
  );
}

/** รูปบิลล่าสุดที่อนุมัติแล้วของแต่ละเดือน */
async function approvedBills(db: Db): Promise<Map<string, MonthBills>> {
  const rows = await db.q("select id, utility, month from bills where status = 'approved' order by created_at");
  const out = new Map<string, MonthBills>();
  for (const r of rows) {
    const m = out.get(String(r.month)) ?? { electric: null, water: null };
    m[r.utility as Utility] = String(r.id);
    out.set(String(r.month), m);
  }
  return out;
}

export async function getTariffs(db: Db): Promise<Tariffs> {
  const [row] = await db.q<{ value: string }>("select value from settings where key = 'tariffs'");
  if (!row) return DEFAULT_TARIFFS;
  try {
    return { ...DEFAULT_TARIFFS, ...(JSON.parse(row.value) as Partial<Tariffs>) };
  } catch {
    return DEFAULT_TARIFFS;
  }
}

export function computeSplit(p: Period | null, t: Tariffs): SplitResult | null {
  if (!p) return null;
  if (p.utility === "electric")
    return splitElectric(
      { mainPrev: p.mainPrev, mainCur: p.mainCur, subPrev: p.subPrev, subCur: p.subCur, ft: p.ft ?? 0, service: p.service ?? undefined, vat: p.vat ?? undefined, billTotal: p.billTotal },
      t,
    );
  return splitWater(
    {
      mainPrev: p.mainPrev, mainCur: p.mainCur, subPrev: p.subPrev, subCur: p.subCur, minimum: p.minimum ?? undefined, service: p.service ?? undefined,
      vat: p.vat ?? undefined, discount: p.discount ?? undefined, baseOverride: p.baseOverride, zeroShare: p.zeroShare ?? undefined, ownerFixed: p.ownerFixed, billTotal: p.billTotal,
    },
    t,
  );
}

const payStatus = (received: number | null, due: number): Payment["status"] =>
  received == null ? "unpaid" : received + 0.005 >= due ? "paid" : "partial";

/**
 * สถานะรับเงินของเดือน · แยก ค่าไฟ / ค่าน้ำ
 * แถว utility = 'all' (ยืนยันรวมทั้งเดือน แบบเดิม) นับให้ทุกรายการ
 */
function paymentFor(month: string, dueE: number | null, dueW: number | null, rows: Row[]): Payment | null {
  if (dueE == null && dueW == null) return null;
  const all = rows.find((r) => (r.utility ?? "all") === "all");
  const allReceived = all ? n(all.amount_received) : null;
  const allPaid = allReceived != null && allReceived + 0.005 >= (dueE ?? 0) + (dueW ?? 0);
  const part = (u: "electric" | "water", due: number | null) => {
    if (due == null) return null;
    const row = rows.find((r) => r.utility === u);
    if (row) { const rec = n(row.amount_received); return { due, received: rec, receivedDate: s(row.received_date), status: payStatus(rec, due) }; }
    if (all) return { due, received: allPaid ? due : null, receivedDate: s(all.received_date), status: allPaid ? ("paid" as const) : ("partial" as const) };
    return { due, received: null, receivedDate: null, status: "unpaid" as const };
  };
  const parts = { electric: part("electric", dueE), water: part("water", dueW) };
  const amountDue = r2((dueE ?? 0) + (dueW ?? 0));
  const perRows = rows.filter((r) => r.utility === "electric" || r.utility === "water");
  const got = [...perRows.map((r) => n(r.amount_received) ?? 0), allReceived ?? 0];
  const anyRow = rows.length > 0;
  const amountReceived = anyRow ? r2(got.reduce((a, b) => a + b, 0)) : null;
  const ps = [parts.electric, parts.water].filter(Boolean) as { status: Payment["status"] }[];
  const status: Payment["status"] = ps.every((p) => p.status === "paid") ? "paid" : anyRow ? "partial" : "unpaid";
  const dates = rows.map((r) => s(r.received_date)).filter(Boolean).sort() as string[];
  const confirmed = rows.map((r) => s(r.confirmed_at)).filter(Boolean).sort() as string[];
  return { month, amountDue, amountReceived, receivedDate: dates[dates.length - 1] ?? null, status, confirmedAt: confirmed[confirmed.length - 1] ?? null, parts };
}

/** สรุปทุกเดือนมุมมองเจ้าของ (เห็นทั้งสองฝ่าย) */
export async function ownerMonths(db: Db): Promise<OwnerMonth[]> {
  const [periodRows, paymentRows, t, bills] = await Promise.all([
    db.q("select * from periods order by month"),
    db.q("select * from payments"),
    getTariffs(db),
    approvedBills(db),
  ]);
  const periods = periodRows.map(toPeriod);
  const payments = new Map<string, Row[]>();
  for (const r of paymentRows) payments.set(String(r.month), [...(payments.get(String(r.month)) ?? []), r]);
  const months = [...new Set(periods.map((p) => p.month))].sort();
  return months.map((month) => {
    const pe = periods.find((p) => p.month === month && p.utility === "electric") ?? null;
    const pw = periods.find((p) => p.month === month && p.utility === "water") ?? null;
    const se = computeSplit(pe, t);
    const sw = computeSplit(pw, t);
    const parts = [se, sw].filter((x): x is Extract<SplitResult, { ok: true }> => !!x && x.ok);
    const tenantTotal = parts.length ? r2(parts.reduce((a, x) => a + x.tenant.total, 0)) : null;
    const ownerTotal = parts.length ? r2(parts.reduce((a, x) => a + x.owner.total, 0)) : null;
    return { month, electric: { period: pe, split: se }, water: { period: pw, split: sw }, tenantTotal, ownerTotal, payment: paymentFor(month, se && se.ok ? se.tenant.total : null, sw && sw.ok ? sw.tenant.total : null, payments.get(month) ?? []), bills: bills.get(month) ?? { electric: null, water: null } };
  });
}

function tenantUtility(p: Period | null, split: SplitResult | null): TenantUtility {
  const empty = { mainUnits: null, subUnits: null, avgRate: null, ftRate: null, serviceTotal: null, share: null, status: "waiting" as const };
  if (!p || !split) return { ...empty, reason: "ยังไม่มีบิล" };
  if (!split.ok) return { ...empty, reason: split.reason };
  return {
    mainUnits: split.totalUnits,
    subUnits: split.owner.units,
    avgRate: split.avgRate,
    ftRate: p.utility === "electric" ? p.ft : null,
    serviceTotal: split.service,
    share: split.tenant,
    ownerTotal: split.owner.total,
    billTotal: split.total,
    ownerSpecial: split.owner.special?.label ?? null,
    status: "ready",
  };
}

/** สรุปทุกเดือนมุมมองลูกบ้าน (เห็นเฉพาะส่วนของตัวเอง) */
export async function tenantMonths(db: Db): Promise<TenantMonth[]> {
  return (await ownerMonths(db)).map((m) => ({
    month: m.month,
    electric: tenantUtility(m.electric.period, m.electric.split),
    water: tenantUtility(m.water.period, m.water.split),
    total: m.tenantTotal,
    dueDate: m.electric.period?.dueDate ?? m.water.period?.dueDate ?? null,
    payment: m.payment,
    bills: m.bills,
  }));
}

export function nextMonthKey(month: string) {
  const [y, m] = month.split("-").map(Number);
  return m >= 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}

/** รอบที่เปิดอยู่ของแต่ละสาธารณูปโภค (รอบล่าสุดที่ยังไม่มีเลขมิเตอร์ หรือรอบถัดไป) */
export async function openRound(db: Db, utility: Utility): Promise<{ month: string; prevSub: number | null; prevSubDate: string | null }> {
  const rows = (await db.q("select * from periods where utility = $1 order by month desc limit 2", [utility])).map(toPeriod);
  const latest = rows[0];
  if (!latest) {
    const d = new Date();
    return { month: `${d.getFullYear() + 543}-${String(d.getMonth() + 1).padStart(2, "0")}`, prevSub: null, prevSubDate: null };
  }
  if (latest.mainCur == null && latest.subCur == null) return { month: latest.month, prevSub: latest.subPrev, prevSubDate: rows[1]?.subReadDate ?? null };
  return { month: nextMonthKey(latest.month), prevSub: latest.subCur, prevSubDate: latest.subReadDate };
}

async function previousPeriod(db: Db, utility: Utility, month: string): Promise<Period | null> {
  const [row] = await db.q("select * from periods where utility = $1 and month < $2 order by month desc limit 1", [utility, month]);
  return row ? toPeriod(row) : null;
}

/** สร้างรอบบิลใหม่ (ถ้ายังไม่มี) โดยดึงค่าตั้งต้นจากรอบก่อน */
export async function ensurePeriod(db: Db, utility: Utility, month: string) {
  const t = await getTariffs(db);
  const pp = await previousPeriod(db, utility, month);
  await db.q(
    `insert into periods (utility, month, main_prev, sub_prev, ft, service, vat, minimum, zero_share)
     values ($1, $2, $3, $4, $5, $6, $7, $8, null) on conflict do nothing`,
    [
      utility, month, pp?.mainCur ?? null, pp?.subCur ?? null, utility === "electric" ? pp?.ft ?? null : null,
      pp?.service ?? (utility === "electric" ? t.electric.service : t.water.service), pp?.vat ?? t.vat,
      utility === "water" ? pp?.minimum ?? t.water.minimum : null,
    ],
  );
}

/** ใส่เลขมิเตอร์ย่อยที่อนุมัติแล้วลงรอบบิล */
export async function applySubReading(db: Db, utility: Utility, month: string, value: number, readDate: string | null) {
  await ensurePeriod(db, utility, month);
  const pp = await previousPeriod(db, utility, month);
  await db.q(
    `update periods set sub_cur = $3, sub_read_date = $4, sub_prev = coalesce(sub_prev, $5), updated_at = now()
     where utility = $1 and month = $2`,
    [utility, month, value, readDate, pp?.subCur ?? null],
  );
}
