import type { Context, Hono, MiddlewareHandler } from "hono";
import {
  baht,
  currentMonth,
  HOUSES,
  isHouse,
  maskPromptPay,
  nextMonth,
  prevMonth,
  promptPayPayload,
  r2,
  rentNet,
  rentRateFor,
  thaiDate,
  validPromptPay,
  type HouseId,
  type PromptPayType,
  type RentBill,
  type RentHouseBill,
  type RentRate,
  type RentSlip,
  type SlipCheck,
} from "@baanbill/core";
import type { SessionUser } from "./auth";
import { readSlip } from "./ai";
import type { Db, Row } from "./db";
import { ownerMonths } from "./data";

type AppEnv = { Variables: { user: SessionUser; db: Db } };
type Guards = { requireActive: MiddlewareHandler<AppEnv>; requireOwner: MiddlewareHandler<AppEnv> };

const MAX_PHOTO_BYTES = 4 * 1024 * 1024;
const isMonth = (m: string | undefined): m is string => !!m && /^\d{4}-(0[1-9]|1[0-2])$/.test(m);
const isDate = (d: unknown): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d);
const bad = (c: Context, msg: string, status: 400 | 403 | 404 | 409 | 422 = 400) => c.json({ error: msg }, status);
const n = (v: unknown): number | null => (v == null ? null : Number(v));
const s = (v: unknown): string | null => (v == null ? null : v instanceof Date ? v.toISOString() : String(v));
const ymd = (v: unknown): string | null => (v == null ? null : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));
const thaiToday = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);

// ---------- schema (สร้างให้เองครั้งแรก ไม่ต้องรัน SQL ใน Supabase) ----------
const SCHEMA = [
  `create table if not exists rent_rates (
    id uuid primary key default gen_random_uuid(), house text not null check (house in ('26/147', '26/148')),
    from_month text not null, amount numeric(12, 2) not null check (amount >= 0), notify boolean not null default false,
    note text, created_at timestamptz not null default now(), unique (house, from_month))`,
  `create table if not exists rent_slips (
    id uuid primary key default gen_random_uuid(), month text not null, houses text not null,
    photo_id uuid references photos(id) on delete set null, ai jsonb, amount numeric(12, 2), transfer_date date, transfer_time text,
    receiver_name text, checks jsonb, status text not null default 'draft' check (status in ('draft', 'pending', 'approved', 'rejected')),
    uploaded_by uuid references users(id), created_at timestamptz not null default now())`,
  `create table if not exists rent_payments (
    month text not null, house text not null check (house in ('26/147', '26/148')), amount numeric(12, 2) not null,
    received_date date, slip_id uuid references rent_slips(id) on delete set null, confirmed_by uuid references users(id),
    confirmed_at timestamptz not null default now(), primary key (month, house))`,
  "alter table rent_rates enable row level security",
  "alter table rent_slips enable row level security",
  "alter table rent_payments enable row level security",
  `insert into rent_rates (house, from_month, amount)
   select v.house, v.from_month, v.amount from (values ('26/147', '2569-07', 16000), ('26/147', '2570-01', 18000), ('26/148', '2566-08', 13000), ('26/148', '2567-08', 14000), ('26/148', '2568-08', 15000)) as v(house, from_month, amount)
   where not exists (select 1 from rent_rates)`,
];
let schemaReady: Promise<void> | null = null;
export function ensureRentSchema(db: Db): Promise<void> {
  schemaReady ??= (async () => {
    const [t] = await db.q<{ ok: boolean }>("select to_regclass('public.rent_payments') is not null as ok");
    if (t?.ok) return;
    for (const sql of SCHEMA) await db.q(sql);
  })().catch((e) => {
    schemaReady = null;
    throw e;
  });
  return schemaReady;
}

// ---------- settings ----------
export interface RentSettings {
  promptpay: { type: PromptPayType; id: string; name: string } | null;
  dueDay: number;
  /** เริ่มออกบิลค่าเช่าในแอปตั้งแต่รอบนี้ (อัตราก่อนหน้าเก็บไว้เป็นประวัติ) */
  startMonth: string;
  /** เริ่มหักส่วนน้ำไฟของเจ้าของตั้งแต่รอบนี้ · เดือนแรกที่เข้าอยู่ (ก.ค. 69) ยังไม่มีบิลให้หัก เจ้าของจ่ายบิลก่อนเข้าอยู่เอง */
  deductFrom: string;
}
async function rentSettings(db: Db): Promise<RentSettings> {
  const [row] = await db.q<{ value: string }>("select value from settings where key = 'rent'");
  const base: RentSettings = { promptpay: null, dueDay: 5, startMonth: "2569-07", deductFrom: "2569-08" };
  if (!row) return base;
  try {
    return { ...base, ...(JSON.parse(row.value) as Partial<RentSettings>) };
  } catch {
    return base;
  }
}

// ---------- data ----------
const toRate = (r: Row): RentRate => ({ id: String(r.id), house: r.house as HouseId, fromMonth: String(r.from_month), amount: Number(r.amount), notify: !!r.notify, note: s(r.note) });
const loadRates = async (db: Db) => (await db.q("select * from rent_rates order by house, from_month")).map(toRate);

function toSlip(r: Row, uploaderRole: string | null): RentSlip {
  return {
    id: String(r.id),
    month: String(r.month),
    houses: String(r.houses).split(",").filter(isHouse),
    amount: n(r.amount),
    transferDate: ymd(r.transfer_date),
    transferTime: s(r.transfer_time),
    receiverName: s(r.receiver_name),
    checks: (typeof r.checks === "string" ? JSON.parse(r.checks) : r.checks) ?? [],
    status: r.status as RentSlip["status"],
    uploadedByRole: uploaderRole === "owner" ? "owner" : "tenant",
    createdAt: s(r.created_at) ?? "",
  };
}
const SLIP_SELECT = "select s.*, u.role as uploader_role from rent_slips s left join users u on u.id = s.uploaded_by";

/** รอบค่าเช่าที่ควรเปิด = เดือนนี้ ถ้ายังมีหลังที่ยังไม่ได้รับเงิน · รับครบแล้ว → เดือนหน้า (เก็บล่วงหน้า ครบกำหนดวันที่ 5 ของเดือนนั้น) */
async function defaultRentMonth(db: Db): Promise<string> {
  const cur = currentMonth(new Date(Date.now() + 7 * 3600_000));
  const [rates, paid] = await Promise.all([loadRates(db), db.q<{ house: string }>("select house from rent_payments where month = $1", [cur])]);
  const owed = HOUSES.filter((h) => rentRateFor(rates, h.id, cur) != null && !paid.some((p) => p.house === h.id));
  return owed.length ? cur : nextMonth(cur);
}

function dueDateOf(month: string, dueDay: number): string {
  const [y, m] = month.split("-").map(Number);
  return `${y - 543}-${String(m).padStart(2, "0")}-${String(Math.min(Math.max(dueDay, 1), 28)).padStart(2, "0")}`;
}

type Pre = { rates: RentRate[]; months: Awaited<ReturnType<typeof ownerMonths>>; settings: RentSettings; def: string; payRows: Row[]; slipRows: Row[] };

export async function rentBill(db: Db, month: string, pre?: Pre): Promise<RentBill> {
  const [rates, months, settings, payRows, slipRows, def] = pre
    ? [pre.rates, pre.months, pre.settings, pre.payRows.filter((r) => r.month === month), pre.slipRows.filter((r) => r.month === month), pre.def]
    : await Promise.all([
        loadRates(db),
        ownerMonths(db),
        rentSettings(db),
        db.q("select * from rent_payments where month = $1", [month]),
        db.q(`${SLIP_SELECT} where s.month = $1 and s.status in ('pending', 'approved') order by s.created_at desc`, [month]),
        defaultRentMonth(db),
      ]);
  const um = months.find((m) => m.month === prevMonth(month));
  const own = (x: { split: unknown } | undefined) => {
    const sp = x?.split as { ok: boolean; owner: { total: number } } | null | undefined;
    return sp && sp.ok ? sp.owner.total : null;
  };
  const e = own(um?.electric);
  const w = own(um?.water);
  const deduct = { electric: e, water: w, month: prevMonth(month), ready: e != null && w != null };
  const slips = slipRows.map((r) => toSlip(r, s(r.uploader_role)));

  const houses: RentHouseBill[] = HOUSES.map((h) => {
    const rent = rentRateFor(rates, h.id, month)?.amount ?? null;
    const pay = payRows.find((r) => r.house === h.id);
    const slip = slips.find((x) => x.houses.includes(h.id) && (pay ? true : x.status === "pending")) ?? null;
    const deducts = h.deductUtilities && month >= settings.deductFrom;
    const d = deducts ? deduct : null;
    return {
      house: h.id,
      rent,
      deductUtilities: deducts,
      deduct: d,
      net: rentNet(rent, deducts, d),
      status: pay ? "paid" : slip?.status === "pending" ? "pending" : "unpaid",
      received: pay ? { amount: Number(pay.amount), date: ymd(pay.received_date), confirmedAt: s(pay.confirmed_at) } : null,
      slip,
    };
  });
  const nets = houses.map((h) => h.net);
  const total = nets.every((x) => x != null) ? r2(nets.reduce((a, b) => a + (b ?? 0), 0)) : null;
  const paid = r2(houses.reduce((a, h) => a + (h.received?.amount ?? 0), 0));

  const now = currentMonth(new Date(Date.now() + 7 * 3600_000));
  const firstRate = [def, ...rates.map((r) => r.fromMonth)].sort()[0];
  const first = firstRate < settings.startMonth ? (settings.startMonth < def ? settings.startMonth : def) : firstRate;
  const last = [def, nextMonth(now)].sort().reverse()[0];
  const list: string[] = [];
  for (let m = first; m <= last && list.length < 240; m = nextMonth(m)) list.push(m);
  if (!list.includes(month)) list.push(month);
  list.sort();

  const upcoming = HOUSES.flatMap((h) => {
    const next = rates.filter((r) => r.house === h.id && r.notify && r.fromMonth > month).sort((a, b) => a.fromMonth.localeCompare(b.fromMonth))[0];
    return next ? [{ house: h.id, amount: next.amount, fromMonth: next.fromMonth, previous: rentRateFor(rates, h.id, prevMonth(next.fromMonth))?.amount ?? null }] : [];
  });

  const pp = settings.promptpay;
  return {
    month,
    dueDate: dueDateOf(month, settings.dueDay),
    houses,
    total,
    paid,
    months: list,
    promptpay: { ready: !!pp && validPromptPay(pp.type, pp.id), name: pp?.name ?? null, masked: pp ? maskPromptPay(pp.type, pp.id) : null },
    upcoming,
  };
}

/** ประวัติค่าเช่าทั้งปี (พ.ศ.) · โหลดข้อมูลร่วมครั้งเดียวแล้วคิดทีละเดือน */
export async function rentYear(db: Db, year: number): Promise<{ year: number; years: number[]; months: RentBill[] }> {
  const like = `${year}-%`;
  const [rates, months, settings, payRows, slipRows, def] = await Promise.all([
    loadRates(db),
    ownerMonths(db),
    rentSettings(db),
    db.q("select * from rent_payments where month like $1", [like]),
    db.q(`${SLIP_SELECT} where s.month like $1 and s.status in ('pending', 'approved') order by s.created_at desc`, [like]),
    defaultRentMonth(db),
  ]);
  const pre: Pre = { rates, months, settings, def, payRows, slipRows };
  const probe = await rentBill(db, def, pre);
  const years = [...new Set(probe.months.map((m) => Number(m.slice(0, 4))))].sort();
  const inYear = probe.months.filter((m) => m.startsWith(`${year}-`));
  const bills = await Promise.all(inYear.map((m) => rentBill(db, m, pre)));
  return { year, years, months: bills.filter((b) => b.houses.some((h) => h.rent != null)) };
}

function pickHouses(raw: unknown): HouseId[] | null {
  const list = (Array.isArray(raw) ? raw : String(raw ?? "").split(",")).map((x) => String(x).trim()).filter(Boolean);
  if (!list.length || !list.every(isHouse)) return null;
  return [...new Set(list)] as HouseId[];
}

/** ยอดที่ต้องโอนของบ้านที่เลือก · ต้องยังไม่ได้รับเงินและคิดยอดได้แล้ว */
function amountFor(bill: RentBill, houses: HouseId[]): { amount: number } | { error: string } {
  let sum = 0;
  for (const id of houses) {
    const h = bill.houses.find((x) => x.house === id)!;
    if (h.status === "paid") return { error: `บ้าน ${id} ได้รับเงินแล้ว` };
    if (h.net == null) return { error: h.rent == null ? `บ้าน ${id} ยังไม่ได้ตั้งค่าเช่า` : `บ้าน ${id} รอบิลน้ำไฟ ${thaiMonth(prevMonth(bill.month))} ก่อน` };
    sum += h.net;
  }
  return { amount: r2(sum) };
}
const thaiMonth = (m: string) => {
  const names = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
  return `${names[Number(m.slice(5)) - 1]} ${m.slice(2, 4)}`;
};

// ---------- routes ----------
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function registerRent(app: Hono<AppEnv, any, any>, { requireActive, requireOwner }: Guards) {
  for (const p of ["/rent", "/rent/*", "/rent-history/*", "/rent-rates", "/rent-rates/*", "/rent-slip-photos/*", "/settings/rent", "/settings/rent/*"]) {
    app.use(p, requireActive, async (c, next) => {
      await ensureRentSchema(c.get("db"));
      await next();
    });
  }

  app.get("/rent", async (c) => c.json(await rentBill(c.get("db"), await defaultRentMonth(c.get("db")))));
  app.get("/rent-history/:year", async (c) => {
    const year = Number(c.req.param("year"));
    if (!Number.isInteger(year) || year < 2500 || year > 2700) return bad(c, "ปีไม่ถูกต้อง");
    return c.json(await rentYear(c.get("db"), year));
  });
  app.get("/rent/:month", async (c) => {
    const month = c.req.param("month");
    if (!isMonth(month)) return bad(c, "เดือนไม่ถูกต้อง");
    return c.json(await rentBill(c.get("db"), month));
  });

  /** QR พร้อมเพย์ที่ฝังยอดเงินของบ้านที่ติ๊กเลือก */
  app.get("/rent/:month/qr", async (c) => {
    const db = c.get("db");
    const month = c.req.param("month");
    const houses = pickHouses(c.req.query("houses"));
    if (!isMonth(month) || !houses) return bad(c, "เลือกบ้านที่จะโอนก่อน");
    const settings = await rentSettings(db);
    const pp = settings.promptpay;
    if (!pp || !validPromptPay(pp.type, pp.id)) return bad(c, "เจ้าของยังไม่ได้ตั้งค่าพร้อมเพย์", 409);
    const bill = await rentBill(db, month);
    const a = amountFor(bill, houses);
    if ("error" in a) return bad(c, a.error, 409);
    return c.json({ payload: promptPayPayload(pp.type, pp.id, a.amount), amount: a.amount, name: pp.name, masked: maskPromptPay(pp.type, pp.id), houses, month });
  });

  /** แนบสลิป → AI อ่าน → เช็คยอด / ชื่อผู้รับ / วันที่ (ยังเป็นร่าง จนกว่าจะกดส่ง) */
  app.post("/rent/:month/slips", async (c) => {
    const db = c.get("db");
    const u = c.get("user");
    const month = c.req.param("month");
    const form = await c.req.formData();
    const houses = pickHouses(form.get("houses"));
    if (!isMonth(month) || !houses) return bad(c, "เลือกบ้านที่จะโอนก่อน");
    const photo = form.get("photo") as unknown as File | string | null;
    if (!(photo instanceof File)) return bad(c, "แนบรูปสลิปก่อน");
    if (photo.size > MAX_PHOTO_BYTES) return bad(c, "รูปใหญ่เกิน 4 MB");
    if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(photo.type)) return bad(c, "รองรับเฉพาะรูป JPG PNG WEBP HEIC");
    const bill = await rentBill(db, month);
    const a = amountFor(bill, houses);
    if ("error" in a) return bad(c, a.error, 409);
    const settings = await rentSettings(db);
    const bytes = new Uint8Array(await photo.arrayBuffer());
    const ai = await readSlip(bytes, photo.type, settings.promptpay?.name ?? null);
    if (ai.isSlip === false) return bad(c, "รูปนี้ไม่ใช่สลิปโอนเงิน — เลือกรูปสลิปจากแอปธนาคาร", 422);

    const checks: SlipCheck[] = [];
    const label = houses.join(" + ");
    if (ai.amount == null) checks.push({ key: "amount", ok: null, label: "ยอดเงิน", detail: `AI อ่านยอดไม่ออก · ต้องเป็น ${baht(a.amount)}` });
    else {
      const diff = r2(ai.amount - a.amount);
      checks.push(
        Math.abs(diff) < 0.01
          ? { key: "amount", ok: true, label: "ยอดตรงกับบิลที่เลือก", detail: `${baht(a.amount)} = ${label}` }
          : { key: "amount", ok: false, label: "ยอดไม่ตรงกับบิลที่เลือก", detail: diff < 0 ? `ขาดอีก ${baht(-diff)} บาท` : `เกินมา ${baht(diff)} บาท` },
      );
    }
    const recv = ai.receiverName ?? ai.receiverAccount;
    checks.push(
      ai.nameMatch === true
        ? { key: "receiver", ok: true, label: "ผู้รับตรงกับเจ้าของ", detail: recv ?? settings.promptpay?.name ?? "–" }
        : ai.nameMatch === false
          ? { key: "receiver", ok: false, label: "ชื่อผู้รับไม่ตรงกับเจ้าของ", detail: `${recv ?? "–"} (ไม่ใช่บัญชีเจ้าของ)` }
          : { key: "receiver", ok: null, label: "ผู้รับ", detail: recv ? `${recv} · ให้เจ้าของเช็ค` : "อ่านชื่อผู้รับไม่ออก · ให้เจ้าของเช็ค" },
    );
    const [dup] = ai.amount != null && ai.date && ai.time
      ? await db.q("select id from rent_slips where amount = $1 and transfer_date = $2 and transfer_time = $3 and status <> 'draft' and status <> 'rejected' limit 1", [ai.amount, ai.date, ai.time])
      : [];
    const oldest = dueDateOf(prevMonth(prevMonth(month)), 1);
    if (dup) checks.push({ key: "date", ok: false, label: "สลิปนี้เคยส่งแล้ว", detail: `${thaiDate(ai.date)} · ${ai.time} น.` });
    else if (!ai.date) checks.push({ key: "date", ok: null, label: "วันที่โอน", detail: "อ่านวันที่ไม่ออก" });
    else if (ai.date < oldest) checks.push({ key: "date", ok: false, label: "สลิปเก่าเกินไป", detail: `${thaiDate(ai.date)} · ก่อนรอบบิลนี้` });
    else
      checks.push({
        key: "date",
        ok: ai.date <= bill.dueDate,
        label: "วันที่โอน",
        detail: `${thaiDate(ai.date)} · ${ai.date <= bill.dueDate ? "ก่อนครบกำหนด" : "หลังครบกำหนด"}`,
      });

    const [p] = await db.q<{ id: string }>("insert into photos (mime, data) values ($1, $2) returning id", [photo.type, Buffer.from(bytes)]);
    const [row] = await db.q(
      `insert into rent_slips (month, houses, photo_id, ai, amount, transfer_date, transfer_time, receiver_name, checks, uploaded_by)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) returning *`,
      [month, houses.join(","), p.id, JSON.stringify(ai), ai.amount, ai.date, ai.time, ai.receiverName, JSON.stringify(checks), u.id],
    );
    return c.json({ slip: toSlip(row, u.role), expected: a.amount, note: ai.note });
  });

  const ownSlip = async (c: Context<AppEnv>) => {
    const [row] = await c.get("db").q(`${SLIP_SELECT} where s.id = $1`, [c.req.param("id")]);
    const u = c.get("user");
    if (!row) return null;
    if (u.role !== "owner" && String(row.uploaded_by) !== u.id) return null;
    return row;
  };

  app.post("/rent/slips/:id/submit", async (c) => {
    const row = await ownSlip(c);
    if (!row) return bad(c, "ไม่พบสลิป", 404);
    if (row.status !== "draft") return bad(c, "ส่งสลิปนี้ไปแล้ว", 409);
    const db = c.get("db");
    const bill = await rentBill(db, String(row.month));
    const a = amountFor(bill, String(row.houses).split(",") as HouseId[]);
    if ("error" in a) return bad(c, a.error, 409);
    await db.q("update rent_slips set status = 'pending' where id = $1", [row.id]);
    return c.json({ ok: true });
  });

  app.delete("/rent/slips/:id", async (c) => {
    const row = await ownSlip(c);
    if (!row) return bad(c, "ไม่พบสลิป", 404);
    if (row.status !== "draft" && c.get("user").role !== "owner") return bad(c, "ส่งให้เจ้าของแล้ว ลบไม่ได้", 409);
    if (row.status === "approved") return bad(c, "สลิปนี้ยืนยันรับเงินแล้ว · ยกเลิกการยืนยันก่อน", 409);
    await c.get("db").q("delete from rent_slips where id = $1", [row.id]);
    if (row.photo_id) await c.get("db").q("delete from photos where id = $1", [row.photo_id]);
    return c.json({ ok: true });
  });

  app.post("/rent/slips/:id/reject", requireOwner, async (c) => {
    const db = c.get("db");
    const [row] = await db.q("update rent_slips set status = 'rejected' where id = $1 and status = 'pending' returning id", [c.req.param("id")]);
    if (!row) return bad(c, "ไม่พบสลิปที่รอตรวจ", 404);
    return c.json({ ok: true });
  });

  app.get("/rent-slip-photos/:id", async (c) => {
    const u = c.get("user");
    const [row] = await c.get("db").q<{ mime: string; data: Uint8Array; uploaded_by: string }>(
      "select p.mime, p.data, s.uploaded_by from rent_slips s join photos p on p.id = s.photo_id where s.id = $1",
      [c.req.param("id")],
    );
    if (!row) return bad(c, "ไม่พบรูป", 404);
    if (u.role !== "owner" && String(row.uploaded_by) !== u.id) return bad(c, "ไม่มีสิทธิ์ดูรูปนี้", 403);
    return new Response(new Uint8Array(row.data), { headers: { "content-type": row.mime, "cache-control": "private, max-age=86400" } });
  });

  /** เจ้าของยืนยันรับเงินค่าเช่า (เลือกได้ทีละหลัง) */
  app.post("/rent/:month/confirm", requireOwner, async (c) => {
    const db = c.get("db");
    const u = c.get("user");
    const month = c.req.param("month");
    const body = await c.req.json<{ houses?: unknown; date?: unknown; slipId?: unknown; amounts?: Record<string, unknown> }>();
    const houses = pickHouses(body.houses);
    if (!isMonth(month) || !houses) return bad(c, "เลือกบ้านก่อน");
    const date = isDate(body.date) ? body.date : thaiToday();
    const bill = await rentBill(db, month);
    for (const id of houses) {
      const h = bill.houses.find((x) => x.house === id)!;
      if (h.status === "paid") continue;
      // เจ้าของใส่ยอดที่ได้รับจริงได้ (เช่น บันทึกย้อนหลัง หรือเดือนที่ไม่มีบิลน้ำไฟในแอป)
      const given = body.amounts?.[id];
      const amount = given == null || given === "" ? h.net : Number(given);
      if (amount == null) return bad(c, `บ้าน ${id} ยังคิดยอดไม่ได้ · ใส่ยอดที่ได้รับเอง`, 409);
      if (!Number.isFinite(amount) || amount < 0 || amount > 10_000_000) return bad(c, `ยอดบ้าน ${id} ไม่ถูกต้อง`);
      const slipId = typeof body.slipId === "string" ? body.slipId : h.slip?.id ?? null;
      await db.q(
        `insert into rent_payments (month, house, amount, received_date, slip_id, confirmed_by) values ($1, $2, $3, $4, $5, $6)
         on conflict (month, house) do update set amount = excluded.amount, received_date = excluded.received_date, slip_id = excluded.slip_id, confirmed_by = excluded.confirmed_by, confirmed_at = now()`,
        [month, id, r2(amount), date, slipId, u.id],
      );
    }
    // สลิปที่ทุกหลังในสลิปยืนยันแล้ว → อนุมัติ
    await db.q(
      `update rent_slips s set status = 'approved' where s.month = $1 and s.status = 'pending'
       and not exists (select 1 from unnest(string_to_array(s.houses, ',')) h where h not in (select house from rent_payments where month = $1))`,
      [month],
    );
    return c.json({ ok: true });
  });

  app.delete("/rent/:month/confirm", requireOwner, async (c) => {
    const db = c.get("db");
    const month = c.req.param("month");
    const houses = pickHouses(c.req.query("houses"));
    if (!isMonth(month) || !houses) return bad(c, "เลือกบ้านก่อน");
    const rows = await db.q("delete from rent_payments where month = $1 and house = any($2::text[]) returning slip_id", [month, houses]);
    const slips = rows.map((r) => r.slip_id).filter(Boolean);
    if (slips.length) await db.q("update rent_slips set status = 'pending' where id = any($1::uuid[]) and status = 'approved'", [slips]);
    return c.json({ ok: true });
  });

  // ---------- อัตราค่าเช่า (เจ้าของแก้ได้เท่านั้น · ลูกบ้านดูได้) ----------
  app.get("/rent-rates", async (c) => c.json(await loadRates(c.get("db"))));

  app.post("/rent-rates", requireOwner, async (c) => {
    const db = c.get("db");
    const b = await c.req.json<{ house?: unknown; fromMonth?: unknown; amount?: unknown; notify?: unknown; note?: unknown }>();
    const amount = typeof b.amount === "number" ? b.amount : Number(b.amount);
    if (!isHouse(b.house)) return bad(c, "เลือกบ้านก่อน");
    if (typeof b.fromMonth !== "string" || !isMonth(b.fromMonth)) return bad(c, "เลือกรอบที่เริ่มใช้");
    if (!Number.isFinite(amount) || amount < 0 || amount > 10_000_000) return bad(c, "ค่าเช่าไม่ถูกต้อง");
    const [paid] = await db.q("select month from rent_payments where house = $1 and month >= $2 order by month desc limit 1", [b.house, b.fromMonth]);
    if (paid) return bad(c, `รับเงินค่าเช่า ${thaiMonth(String(paid.month))} ไปแล้ว · ตั้งค่าเช่าใหม่ได้ตั้งแต่ ${thaiMonth(nextMonth(String(paid.month)))}`, 409);
    await db.q(
      `insert into rent_rates (house, from_month, amount, notify, note) values ($1, $2, $3, $4, $5)
       on conflict (house, from_month) do update set amount = excluded.amount, notify = excluded.notify, note = excluded.note`,
      [b.house, b.fromMonth, r2(amount), b.notify === true, typeof b.note === "string" ? b.note.slice(0, 200) : null],
    );
    return c.json(await loadRates(db));
  });

  app.delete("/rent-rates/:id", requireOwner, async (c) => {
    const db = c.get("db");
    const [rate] = await db.q("select * from rent_rates where id = $1", [c.req.param("id")]);
    if (!rate) return bad(c, "ไม่พบอัตรานี้", 404);
    const [paid] = await db.q("select month from rent_payments where house = $1 and month >= $2 limit 1", [rate.house, rate.from_month]);
    if (paid) return bad(c, "อัตรานี้ใช้กับเดือนที่รับเงินแล้ว ลบไม่ได้", 409);
    await db.q("delete from rent_rates where id = $1", [rate.id]);
    return c.json(await loadRates(db));
  });

  // ---------- พร้อมเพย์ของเจ้าของ ----------
  app.get("/settings/rent", requireOwner, async (c) => c.json(await rentSettings(c.get("db"))));
  app.put("/settings/rent", requireOwner, async (c) => {
    const db = c.get("db");
    const b = await c.req.json<{ promptpay?: { type?: unknown; id?: unknown; name?: unknown } | null; dueDay?: unknown }>();
    const cur = await rentSettings(db);
    let promptpay = cur.promptpay;
    if (b.promptpay !== undefined) {
      if (b.promptpay === null) promptpay = null;
      else {
        const type = b.promptpay.type === "id" ? "id" : "phone";
        const id = String(b.promptpay.id ?? "").replace(/\D/g, "");
        const name = String(b.promptpay.name ?? "").trim().slice(0, 80);
        if (!validPromptPay(type, id)) return bad(c, type === "phone" ? "เบอร์พร้อมเพย์ต้องเป็นเบอร์มือถือ 10 หลัก" : "เลขบัตรประชาชนต้องมี 13 หลัก");
        if (!name) return bad(c, "ใส่ชื่อบัญชี");
        promptpay = { type, id, name };
      }
    }
    const dueDay = b.dueDay === undefined ? cur.dueDay : Number(b.dueDay);
    if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 28) return bad(c, "วันครบกำหนดต้องเป็น 1–28");
    const next: RentSettings = { promptpay, dueDay, startMonth: cur.startMonth, deductFrom: cur.deductFrom };
    await db.q("insert into settings (key, value) values ('rent', $1) on conflict (key) do update set value = excluded.value", [JSON.stringify(next)]);
    return c.json(next);
  });

  /** QR ทดสอบ 1 บาท ให้เจ้าของสแกนเช็คชื่อบัญชี */
  app.get("/settings/rent/test-qr", requireOwner, async (c) => {
    const pp = (await rentSettings(c.get("db"))).promptpay;
    if (!pp) return bad(c, "ยังไม่ได้ตั้งค่าพร้อมเพย์", 409);
    return c.json({ payload: promptPayPayload(pp.type, pp.id, 1), amount: 1, name: pp.name, masked: maskPromptPay(pp.type, pp.id) });
  });
}
