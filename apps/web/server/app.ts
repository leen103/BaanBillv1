import { Hono, type Context, type Next } from "hono";
import type { Me, Utility } from "@baanbill/core";
import { monthLabel } from "@baanbill/core";
import { authenticate, DEV_ACCOUNTS, devAuth, ownerEmails, type SessionUser } from "./auth";
import { readBill, readMeter, type AiBill } from "./ai";
import { ConfigError, getDb, type Db, type Row } from "./db";
import { registerRent } from "./rent";
import { registerNotify } from "./notify";
import { applyBill, applySubReading, ensurePeriod, getTariffs, nextMonthKey, openRound, ownerMonths, tenantMonths, toBill, toPeriod, toReading } from "./data";

type AppEnv = { Variables: { user: SessionUser; db: Db } };
const app = new Hono<AppEnv>().basePath("/api");

const MAX_PHOTO_BYTES = 4 * 1024 * 1024;
const isUtility = (u: string | undefined): u is Utility => u === "electric" || u === "water";
const isMonth = (m: string | undefined): m is string => !!m && /^\d{4}-(0[1-9]|1[0-2])$/.test(m);
const today = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10); // เวลาไทย
const bad = (c: Context, msg: string, status: 400 | 401 | 403 | 404 | 409 = 400) => c.json({ error: msg }, status);

app.onError((err, c) => {
  console.error(err);
  if (err instanceof ConfigError) return c.json({ error: err.message }, 500);
  return c.json({ error: "เกิดข้อผิดพลาดที่เซิร์ฟเวอร์" }, 500);
});

// ---------- public ----------
app.get("/auth/config", (c) =>
  c.json({ dev: devAuth(), devAccounts: devAuth() ? DEV_ACCOUNTS : [], ai: !!process.env.GEMINI_API_KEY, supabase: !!process.env.SUPABASE_URL }),
);

/** Vercel Cron เรียกวันละครั้ง กันโปรเจกต์ Supabase แผนฟรีถูกพักเพราะไม่มีการใช้งาน 7 วัน */
app.get("/cron/keepalive", async (c) => {
  const secret = process.env.CRON_SECRET;
  if (secret && c.req.header("authorization") !== `Bearer ${secret}`) return bad(c, "unauthorized", 401);
  const db = await getDb();
  await db.q("select count(*) from periods");
  return c.json({ ok: true, at: new Date().toISOString() });
});

// ---------- guards ----------
app.use("*", async (c, next) => {
  const db = await getDb();
  c.set("db", db);
  if (c.req.path.startsWith("/api/auth/") || c.req.path.startsWith("/api/cron/")) return next();
  const user = await authenticate(c, db);
  if (!user) return bad(c, "กรุณาเข้าสู่ระบบ", 401);
  c.set("user", user);
  await next();
});
const requireActive = async (c: Context<AppEnv>, next: Next) => {
  const u = c.get("user");
  if (!u.role || u.status !== "active") return bad(c, "บัญชีนี้ยังไม่ได้รับอนุมัติ", 403);
  await next();
};
const requireOwner = async (c: Context<AppEnv>, next: Next) => {
  const u = c.get("user");
  if (u.role !== "owner" || u.status !== "active") return bad(c, "สำหรับเจ้าของบ้านเท่านั้น", 403);
  await next();
};
for (const p of ["/months", "/rounds/*", "/readings", "/readings/*", "/photos/*", "/settings", "/periods/*", "/payments/*", "/users", "/users/*", "/bills", "/bills/*", "/bill-photos/*"]) {
  app.use(p, requireActive);
}

// ---------- me & roles ----------
app.get("/me", (c) => {
  const u = c.get("user");
  const me: Me = { id: u.id, email: u.email, role: u.role, status: u.status, canBeOwner: ownerEmails().includes(u.email) };
  return c.json(me);
});

app.post("/me/role", async (c) => {
  const u = c.get("user");
  const db = c.get("db");
  const { role } = await c.req.json<{ role: string }>();
  if (role === "owner") {
    if (!ownerEmails().includes(u.email)) return bad(c, "บทบาทเจ้าของใช้ได้เฉพาะอีเมลที่ตั้งไว้ใน OWNER_EMAILS", 403);
    await db.q("update users set role = 'owner', status = 'active' where id = $1", [u.id]);
  } else if (role === "tenant") {
    // ลูกบ้านต้องรอเจ้าของอนุมัติครั้งแรก (ถ้าเคยอนุมัติแล้วคงสถานะเดิม)
    const status = u.role === "tenant" ? u.status : "pending";
    await db.q("update users set role = 'tenant', status = $2 where id = $1", [u.id, status]);
  } else return bad(c, "role ไม่ถูกต้อง");
  return c.json({ ok: true });
});

// ---------- users (owner) ----------
app.get("/users", requireOwner, async (c) =>
  c.json(await c.get("db").q("select id, email, role, status, created_at from users order by created_at")),
);
app.patch("/users/:id", requireOwner, async (c) => {
  const { status } = await c.req.json<{ status?: string }>();
  if (status !== "active" && status !== "pending") return bad(c, "status ไม่ถูกต้อง");
  await c.get("db").q("update users set status = $2 where id = $1 and role = 'tenant'", [c.req.param("id"), status]);
  return c.json({ ok: true });
});
app.delete("/users/:id", requireOwner, async (c) => {
  // ถอนสิทธิ์ลูกบ้าน (เก็บประวัติรูปไว้)
  await c.get("db").q("update users set role = null, status = 'pending' where id = $1 and role = 'tenant'", [c.req.param("id")]);
  return c.json({ ok: true });
});

// ---------- summaries ----------
app.get("/months", async (c) => {
  const db = c.get("db");
  return c.json(c.get("user").role === "owner" ? await ownerMonths(db) : await tenantMonths(db));
});
app.get("/rounds/open", async (c) => {
  const db = c.get("db");
  const [electric, water] = await Promise.all([openRound(db, "electric"), openRound(db, "water")]);
  return c.json({ electric, water });
});

// ---------- periods (owner) ----------
const PERIOD_FIELDS: Record<string, string> = {
  mainPrev: "main_prev", mainCur: "main_cur", mainReadDate: "main_read_date", subPrev: "sub_prev", subCur: "sub_cur",
  subReadDate: "sub_read_date", ft: "ft", service: "service", vat: "vat", minimum: "minimum", discount: "discount",
  baseOverride: "base_override", zeroShare: "zero_share", ownerFixed: "owner_fixed", billTotal: "bill_total", dueDate: "due_date", note: "note",
};
const TEXT_FIELDS = new Set(["mainReadDate", "subReadDate", "dueDate", "note"]);

/** รอบนี้มีบิลแล้วหรือยัง (บันทึกแล้ว หรือส่งรอตรวจอยู่) → คืนข้อความเตือน · ไม่มี = null */
async function billDone(db: Db, utility: string, month: string, exceptId?: string): Promise<string | null> {
  const name = `${utility === "electric" ? "บิลค่าไฟ" : "บิลค่าน้ำ"}รอบ ${monthLabel(month, true)}`;
  const [b] = await db.q<{ status: string }>(
    "select status from bills where utility = $1 and month = $2 and status in ('pending','approved') and id::text <> $3 limit 1",
    [utility, month, exceptId ?? ""],
  );
  if (b) return b.status === "pending" ? `${name} ส่งแล้ว กำลังรอเจ้าของตรวจ — ไม่ต้องถ่ายซ้ำ` : `${name} บันทึกแล้ว — ไม่ต้องถ่ายซ้ำ`;
  const [p] = await db.q("select 1 from periods where utility = $1 and month = $2 and main_cur is not null and bill_total is not null", [utility, month]);
  return p ? `${name} บันทึกแล้ว — ไม่ต้องถ่ายซ้ำ (เจ้าของแก้ได้ที่หน้ารอบบิล)` : null;
}

/** เลข "ครั้งก่อน" ล็อกตามเลข "ครั้งนี้" ของรอบก่อนหน้า — กันแก้แล้วยอดเพี้ยน (ไม่มีรอบก่อน = ยังกรอกเองได้) */
async function lockedPrev(db: Db, utility: string, month: string): Promise<{ mainPrev: number | null; subPrev: number | null }> {
  const [m] = await db.q<{ main_cur: number }>("select main_cur from periods where utility = $1 and month < $2 and main_cur is not null order by month desc limit 1", [utility, month]);
  const [s] = await db.q<{ sub_cur: number }>("select sub_cur from periods where utility = $1 and month < $2 and sub_cur is not null order by month desc limit 1", [utility, month]);
  return { mainPrev: m ? Number(m.main_cur) : null, subPrev: s ? Number(s.sub_cur) : null };
}

app.get("/periods/:utility/:month/prev", async (c) => {
  const utility = c.req.param("utility");
  const month = c.req.param("month");
  if (!isUtility(utility) || !isMonth(month)) return bad(c, "utility/month ไม่ถูกต้อง");
  return c.json(await lockedPrev(c.get("db"), utility, month));
});

app.get("/periods/:utility/:month", requireOwner, async (c) => {
  const [row] = await c.get("db").q("select * from periods where utility = $1 and month = $2", [c.req.param("utility"), c.req.param("month")]);
  return row ? c.json(toPeriod(row)) : bad(c, "ไม่พบรอบบิล", 404);
});

app.put("/periods/:utility/:month", requireOwner, async (c) => {
  const db = c.get("db");
  const utility = c.req.param("utility");
  const month = c.req.param("month");
  if (!isUtility(utility) || !isMonth(month)) return bad(c, "utility/month ไม่ถูกต้อง");
  const body = await c.req.json<Record<string, unknown>>();
  const sets: string[] = [];
  const vals: unknown[] = [utility, month];
  for (const [k, col] of Object.entries(PERIOD_FIELDS)) {
    if (!(k in body)) continue;
    const v = body[k];
    const okType = v === null || (TEXT_FIELDS.has(k) ? typeof v === "string" : typeof v === "number" && Number.isFinite(v));
    if (!okType) return bad(c, `${k} ไม่ถูกต้อง`);
    vals.push(v);
    sets.push(`${col} = $${vals.length}`);
  }
  await ensurePeriod(db, utility, month);
  if (sets.length) await db.q(`update periods set ${sets.join(", ")}, updated_at = now() where utility = $1 and month = $2`, vals);
  const [row] = await db.q("select * from periods where utility = $1 and month = $2", [utility, month]);
  return c.json(toPeriod(row));
});

app.delete("/periods/:utility/:month", requireOwner, async (c) => {
  await c.get("db").q("delete from periods where utility = $1 and month = $2", [c.req.param("utility"), c.req.param("month")]);
  return c.json({ ok: true });
});

// ---------- readings (sub-meter photos) ----------
const READING_SELECT = `select r.*, u.role as taker_role, u.email as taker_email,
  (select p.sub_cur from periods p where p.utility = r.utility and p.month < r.month order by p.month desc limit 1) as prev_value
  from readings r join users u on u.id = r.taken_by`;

app.get("/readings", async (c) => {
  const u = c.get("user");
  const status = c.req.query("status");
  const where: string[] = [];
  const binds: unknown[] = [];
  if (u.role !== "owner") { binds.push(u.id); where.push(`r.taken_by = $${binds.length}`); }
  if (status) { binds.push(status); where.push(`r.status = $${binds.length}`); }
  const rows = await c.get("db").q(`${READING_SELECT} ${where.length ? "where " + where.join(" and ") : ""} order by r.created_at desc limit 100`, binds);
  const list = rows.map(toReading);
  if (u.role !== "owner") list.forEach((r) => delete r.takenByEmail);
  return c.json(list);
});

app.post("/readings", async (c) => {
  const u = c.get("user");
  const db = c.get("db");
  const form = await c.req.formData();
  const utility = String(form.get("utility") ?? "");
  if (!isUtility(utility)) return bad(c, "utility ไม่ถูกต้อง");
  const round = await openRound(db, utility);
  const m = String(form.get("month") ?? "");
  const month = isMonth(m) ? m : round.month;
  const photo = form.get("photo") as unknown as File | string | null;
  // ไม่มีรูปก็ได้ (กรอกเลขเอง) — ถ้าเป็นลูกบ้าน เจ้าของยังต้องตรวจก่อนเหมือนเดิม
  let photoId: string | null = null;
  let ai: { value: number | null; confidence: "high" | "medium" | "low" | null; note: string | null } = { value: null, confidence: null, note: null };
  if (photo instanceof File) {
    if (photo.size > MAX_PHOTO_BYTES) return bad(c, "รูปใหญ่เกิน 4 MB");
    if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(photo.type)) return bad(c, "รองรับเฉพาะรูป JPG PNG WEBP HEIC");
    const bytes = new Uint8Array(await photo.arrayBuffer());
    const t0 = Date.now();
    const [p] = await db.q<{ id: string }>("insert into photos (mime, data) values ($1, $2) returning id", [photo.type, Buffer.from(bytes)]);
    photoId = p.id;
    console.log(`reading: photo ${Math.round(bytes.length / 1024)}KB saved in ${Date.now() - t0}ms`);
    ai = await readMeter(bytes, photo.type, utility, round.prevSub);
  }
  const readDate = String(form.get("readDate") ?? "") || today();
  const [row] = await db.q<{ id: string }>(
    `insert into readings (utility, month, value, ai_value, ai_confidence, ai_note, read_date, photo_id, taken_by, status)
     values ($1, $2, $3, $3, $4, $5, $6, $7, $8, 'draft') returning id`,
    [utility, month, ai.value, ai.confidence, ai.note, readDate, photoId, u.id],
  );
  const [full] = await db.q(`${READING_SELECT} where r.id = $1`, [row.id]);
  return c.json(toReading(full));
});

/** ผู้ถ่ายยืนยันเลข: เจ้าของ → อนุมัติทันที · ลูกบ้าน → รอเจ้าของตรวจ */
app.patch("/readings/:id/confirm", async (c) => {
  const u = c.get("user");
  const db = c.get("db");
  const body = await c.req.json<{ value: number; readDate?: string }>();
  if (typeof body.value !== "number" || !Number.isFinite(body.value) || body.value < 0) return bad(c, "เลขมิเตอร์ไม่ถูกต้อง");
  const [row] = await db.q<Row>("select * from readings where id = $1", [c.req.param("id")]);
  if (!row) return bad(c, "ไม่พบรายการ", 404);
  if (String(row.taken_by) !== u.id) return bad(c, "แก้ได้เฉพาะรายการของตัวเอง", 403);
  if (row.status !== "draft" && row.status !== "retake") return bad(c, "รายการนี้ส่งไปแล้ว");
  const readDate = body.readDate || String(row.read_date ?? today());
  const status = u.role === "owner" ? "approved" : "pending";
  await db.q(
    "update readings set value = $2, read_date = $3, status = $4, reviewed_by = $5, reviewed_at = $6 where id = $1",
    [row.id, body.value, readDate, status, u.role === "owner" ? u.id : null, u.role === "owner" ? new Date().toISOString() : null],
  );
  if (status === "approved") await applySubReading(db, row.utility as Utility, String(row.month), body.value, readDate);
  return c.json({ ok: true, status });
});

/** เจ้าของตรวจรูปจากลูกบ้าน */
app.post("/readings/:id/review", requireOwner, async (c) => {
  const u = c.get("user");
  const db = c.get("db");
  const body = await c.req.json<{ action: "approve" | "edit" | "retake" | "reject"; value?: number; note?: string }>();
  const [row] = await db.q<Row>("select * from readings where id = $1", [c.req.param("id")]);
  if (!row) return bad(c, "ไม่พบรายการ", 404);
  let value = typeof row.value === "number" ? row.value : null;
  if (body.action === "edit") {
    if (typeof body.value !== "number" || !Number.isFinite(body.value)) return bad(c, "ต้องใส่เลขที่ถูกต้อง");
    value = body.value;
  }
  const status = body.action === "approve" || body.action === "edit" ? "approved" : body.action === "retake" ? "retake" : "rejected";
  await db.q("update readings set value = $2, status = $3, reviewed_by = $4, reviewed_at = now(), review_note = $5 where id = $1", [row.id, value, status, u.id, body.note ?? null]);
  if (status === "approved" && value != null) await applySubReading(db, row.utility as Utility, String(row.month), value, String(row.read_date ?? today()));
  return c.json({ ok: true, status });
});

app.get("/photos/:readingId", async (c) => {
  const u = c.get("user");
  const [row] = await c.get("db").q<{ mime: string; data: Uint8Array; taken_by: string }>(
    "select p.mime, p.data, r.taken_by from readings r join photos p on p.id = r.photo_id where r.id = $1",
    [c.req.param("readingId")],
  );
  if (!row) return bad(c, "ไม่พบรูป", 404);
  if (u.role !== "owner" && String(row.taken_by) !== u.id) return bad(c, "ไม่มีสิทธิ์ดูรูปนี้", 403);
  return new Response(new Uint8Array(row.data), { headers: { "content-type": row.mime, "cache-control": "private, max-age=86400" } });
});

// ---------- bills (รูปบิล PEA / กปภ.) ----------
const BILL_SELECT = `select b.*, u.role as taker_role, u.email as taker_email from bills b join users u on u.id = b.taken_by`;

/** เดือนของบิลถ้าไม่ได้ระบุ: รอบล่าสุดที่ยังไม่มีเลขมิเตอร์หลัก ไม่งั้นรอบถัดไป */
async function defaultBillMonth(db: Db, utility: Utility): Promise<string> {
  const [latest] = await db.q<{ month: string; main_cur: number | null }>("select month, main_cur from periods where utility = $1 order by month desc limit 1", [utility]);
  if (!latest) return (await openRound(db, utility)).month;
  return latest.main_cur == null ? String(latest.month) : nextMonthKey(String(latest.month));
}

type BillBody = { month?: string; mainPrev?: unknown; mainCur?: unknown; mainReadDate?: unknown; ft?: unknown; billTotal?: unknown; dueDate?: unknown };
function billFields(b: BillBody) {
  const num = (v: unknown) => (v == null || v === "" ? null : typeof v === "number" && Number.isFinite(v) ? v : NaN);
  const date = (v: unknown) => (v == null || v === "" ? null : typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "bad");
  const f = { mainPrev: num(b.mainPrev), mainCur: num(b.mainCur), mainReadDate: date(b.mainReadDate), ft: num(b.ft), billTotal: num(b.billTotal), dueDate: date(b.dueDate) };
  const bad = Object.entries(f).find(([, v]) => (typeof v === "number" && Number.isNaN(v)) || v === "bad");
  return bad ? { error: `${bad[0]} ไม่ถูกต้อง` } : { fields: f as { mainPrev: number | null; mainCur: number | null; mainReadDate: string | null; ft: number | null; billTotal: number | null; dueDate: string | null } };
}

app.get("/bills", async (c) => {
  const u = c.get("user");
  const where: string[] = [];
  const binds: unknown[] = [];
  const status = c.req.query("status");
  const month = c.req.query("month");
  if (u.role !== "owner") { binds.push(u.id); where.push(`(b.taken_by = $${binds.length} or b.status = 'approved')`); }
  if (status) { binds.push(status); where.push(`b.status = $${binds.length}`); }
  if (month) { binds.push(month); where.push(`b.month = $${binds.length}`); }
  const rows = await c.get("db").q(`${BILL_SELECT} ${where.length ? "where " + where.join(" and ") : ""} order by b.created_at desc limit 100`, binds);
  const list = rows.map(toBill);
  if (u.role !== "owner") list.forEach((b) => delete b.takenByEmail);
  return c.json(list);
});

/** อัปโหลดรูปบิล → AI อ่านค่า → ได้ร่าง (draft) ให้ผู้อัปโหลดตรวจ */
app.post("/bills", async (c) => {
  const u = c.get("user");
  const db = c.get("db");
  const form = await c.req.formData();
  const utility = String(form.get("utility") ?? "");
  if (!isUtility(utility)) return bad(c, "utility ไม่ถูกต้อง");
  const photo = form.get("photo") as unknown as File | string | null;
  const askMonth = String(form.get("month") ?? "");
  if (isMonth(askMonth)) {
    const dup = await billDone(db, utility, askMonth);
    if (dup) return bad(c, dup, 409);
  }
  let photoId: string | null = null;
  let ai: AiBill = { month: null, mainPrev: null, mainCur: null, mainReadDate: null, ft: null, billTotal: null, dueDate: null, confidence: null, note: null };
  if (photo instanceof File) {
    if (photo.size > MAX_PHOTO_BYTES) return bad(c, "รูปใหญ่เกิน 4 MB");
    if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(photo.type)) return bad(c, "รองรับเฉพาะรูป JPG PNG WEBP HEIC");
    const bytes = new Uint8Array(await photo.arrayBuffer());
    const [p] = await db.q<{ id: string }>("insert into photos (mime, data) values ($1, $2) returning id", [photo.type, Buffer.from(bytes)]);
    photoId = p.id;
    ai = await readBill(bytes, photo.type, utility);
    // เลือกแท็บบิลไฟ แต่รูปเป็นบิลน้ำ (หรือกลับกัน) → ไม่บันทึก ให้ผู้ใช้เลือกใหม่ · force=1 = ผู้ใช้ยืนยันแล้วว่าถูก
    const wrongKind = (ai.kind === "electric" || ai.kind === "water") && ai.kind !== utility;
    if ((wrongKind || ai.kind === "other") && form.get("force") !== "1") {
      await db.q("delete from photos where id = $1", [photoId]);
      const name = (k: string) => (k === "electric" ? "บิลค่าไฟ" : "บิลค่าน้ำ");
      return c.json(
        wrongKind
          ? { error: `รูปนี้ดูเหมือน${name(ai.kind!)} แต่เลือก${name(utility)}ไว้`, wrongKind: ai.kind }
          : { error: `รูปนี้ไม่เหมือน${name(utility)} — ลองถ่ายใหม่ให้เห็นทั้งใบ`, wrongKind: "other" },
        422,
      );
    }
  }
  const m = String(form.get("month") ?? "");
  const month = isMonth(m) ? m : ai.month && isMonth(ai.month) ? ai.month : await defaultBillMonth(db, utility);
  // เลขครั้งก่อน = เลขครั้งนี้ของรอบก่อนหน้าเสมอ (ล็อก) · AI อ่านได้ต่างจากนี้ → แจ้งเตือนเฉย ๆ
  const lock = await lockedPrev(db, utility, month);
  const aiPrev = ai.mainPrev;
  if (lock.mainPrev != null) ai.mainPrev = lock.mainPrev;
  const [row] = await db.q<{ id: string }>(
    `insert into bills (utility, month, photo_id, main_prev, main_cur, main_read_date, ft, bill_total, due_date, ai, taken_by, status)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'draft') returning id`,
    [utility, month, photoId, ai.mainPrev, ai.mainCur, ai.mainReadDate, ai.ft, ai.billTotal, ai.dueDate, photoId ? JSON.stringify(ai) : null, u.id],
  );
  const [full] = await db.q(`${BILL_SELECT} where b.id = $1`, [row.id]);
  return c.json({ ...toBill(full), prevLocked: lock.mainPrev != null && u.role !== "owner", prevFromLast: lock.mainPrev, aiPrev, duplicate: await billDone(db, utility, month, row.id) });
});

/** ผู้อัปโหลดยืนยันค่า: เจ้าของ → อนุมัติ + ใส่ลงรอบบิลทันที · ลูกบ้าน → รอเจ้าของตรวจ */
app.patch("/bills/:id/confirm", async (c) => {
  const u = c.get("user");
  const db = c.get("db");
  const body = await c.req.json<BillBody>();
  const parsed = billFields(body);
  if ("error" in parsed) return bad(c, parsed.error!);
  const [row] = await db.q<Row>("select * from bills where id = $1", [c.req.param("id")]);
  if (!row) return bad(c, "ไม่พบรายการ", 404);
  if (String(row.taken_by) !== u.id) return bad(c, "แก้ได้เฉพาะรายการของตัวเอง", 403);
  if (row.status !== "draft") return bad(c, "รายการนี้ส่งไปแล้ว");
  const month = isMonth(body.month) ? body.month : String(row.month);
  const f = parsed.fields!;
  // ลูกบ้านแก้เลขครั้งก่อนไม่ได้ (ล็อกตามเดือนก่อน) · เจ้าของแก้ได้
  if (u.role !== "owner") {
    const lockC = await lockedPrev(db, String(row.utility), month);
    if (lockC.mainPrev != null) f.mainPrev = lockC.mainPrev;
  }
  const dupC = await billDone(db, String(row.utility), month, String(row.id));
  if (dupC) return bad(c, dupC, 409);
  const status = u.role === "owner" ? "approved" : "pending";
  await db.q(
    `update bills set month = $2, main_prev = $3, main_cur = $4, main_read_date = $5, ft = $6, bill_total = $7, due_date = $8, status = $9,
       reviewed_by = $10, reviewed_at = $11 where id = $1`,
    [row.id, month, f.mainPrev, f.mainCur, f.mainReadDate, f.ft, f.billTotal, f.dueDate, status, u.role === "owner" ? u.id : null, u.role === "owner" ? new Date().toISOString() : null],
  );
  if (status === "approved") await applyBill(db, row.utility as Utility, month, f);
  return c.json({ ok: true, status, month });
});

/** เจ้าของตรวจรูปบิลจากลูกบ้าน (แก้ค่าได้ก่อนอนุมัติ) */
app.post("/bills/:id/review", requireOwner, async (c) => {
  const u = c.get("user");
  const db = c.get("db");
  const body = await c.req.json<BillBody & { action: "approve" | "reject"; note?: string }>();
  const [row] = await db.q<Row>("select * from bills where id = $1", [c.req.param("id")]);
  if (!row) return bad(c, "ไม่พบรายการ", 404);
  if (body.action === "reject") {
    await db.q("update bills set status = 'rejected', reviewed_by = $2, reviewed_at = now(), review_note = $3 where id = $1", [row.id, u.id, body.note ?? null]);
    return c.json({ ok: true, status: "rejected" });
  }
  if (body.action !== "approve") return bad(c, "action ไม่ถูกต้อง");
  const has = ["mainPrev", "mainCur", "mainReadDate", "ft", "billTotal", "dueDate"].some((k) => k in body);
  const parsed = has ? billFields(body) : { fields: { mainPrev: row.main_prev, mainCur: row.main_cur, mainReadDate: row.main_read_date, ft: row.ft, billTotal: row.bill_total, dueDate: row.due_date } as never };
  if ("error" in parsed) return bad(c, parsed.error!);
  const f = parsed.fields!;
  const month = isMonth(body.month) ? body.month : String(row.month);
  await db.q(
    `update bills set month = $2, main_prev = $3, main_cur = $4, main_read_date = $5, ft = $6, bill_total = $7, due_date = $8,
       status = 'approved', reviewed_by = $9, reviewed_at = now(), review_note = $10 where id = $1`,
    [row.id, month, f.mainPrev, f.mainCur, f.mainReadDate, f.ft, f.billTotal, f.dueDate, u.id, body.note ?? null],
  );
  await applyBill(db, row.utility as Utility, month, f);
  return c.json({ ok: true, status: "approved", month });
});

app.get("/bill-photos/:billId", async (c) => {
  const u = c.get("user");
  const [row] = await c.get("db").q<{ mime: string; data: Uint8Array; taken_by: string; status: string }>(
    "select p.mime, p.data, b.taken_by, b.status from bills b join photos p on p.id = b.photo_id where b.id = $1",
    [c.req.param("billId")],
  );
  if (!row) return bad(c, "ไม่พบรูป", 404);
  if (u.role !== "owner" && String(row.taken_by) !== u.id && row.status !== "approved") return bad(c, "ไม่มีสิทธิ์ดูรูปนี้", 403);
  return new Response(new Uint8Array(row.data), { headers: { "content-type": row.mime, "cache-control": "private, max-age=86400" } });
});

// ---------- payments (owner confirms after checking LINE / bank app) ----------
app.post("/payments/:month", requireOwner, async (c) => {
  const month = c.req.param("month");
  const body = await c.req.json<{ amount: number; date?: string; utility?: string }>();
  const utility = body.utility ?? "all";
  if (!isMonth(month) || typeof body.amount !== "number" || !(body.amount >= 0) || !["all", "electric", "water"].includes(utility)) return bad(c, "ข้อมูลไม่ถูกต้อง");
  const db = c.get("db");
  // ยืนยันแยกรายการแล้ว ไม่ใช้แถวรวมแบบเดิมของเดือนนั้นอีก (กันนับซ้ำ)
  if (utility !== "all") await db.q("delete from payments where month = $1 and utility = 'all'", [month]);
  else await db.q("delete from payments where month = $1 and utility <> 'all'", [month]);
  await db.q(
    `insert into payments (month, utility, amount_received, received_date, confirmed_by) values ($1, $2, $3, $4, $5)
     on conflict (month, utility) do update set amount_received = excluded.amount_received, received_date = excluded.received_date,
       confirmed_by = excluded.confirmed_by, confirmed_at = now()`,
    [month, utility, body.amount, body.date || today(), c.get("user").id],
  );
  return c.json({ ok: true });
});
app.delete("/payments/:month", requireOwner, async (c) => {
  const utility = c.req.query("utility");
  if (utility === "electric" || utility === "water") {
    await c.get("db").q("delete from payments where month = $1 and utility = $2", [c.req.param("month"), utility]);
  } else await c.get("db").q("delete from payments where month = $1", [c.req.param("month")]);
  return c.json({ ok: true });
});

// ---------- settings ----------
app.get("/settings", async (c) => c.json({ tariffs: await getTariffs(c.get("db")) }));
app.put("/settings", requireOwner, async (c) => {
  const body = await c.req.json<{ tariffs?: unknown }>();
  if (!body.tariffs || typeof body.tariffs !== "object") return bad(c, "tariffs ไม่ถูกต้อง");
  await c.get("db").q("insert into settings (key, value) values ('tariffs', $1) on conflict (key) do update set value = excluded.value", [JSON.stringify(body.tariffs)]);
  return c.json({ ok: true });
});

registerRent(app, { requireActive, requireOwner });
registerNotify(app, { requireActive });

app.all("*", (c) => bad(c, "not found", 404));

export default app;
