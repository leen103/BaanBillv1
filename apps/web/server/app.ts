import { Hono, type Context, type Next } from "hono";
import type { Me, Utility } from "@baanbill/core";
import { authenticate, DEV_ACCOUNTS, devAuth, ownerEmails, type SessionUser } from "./auth";
import { readMeter } from "./ai";
import { ConfigError, getDb, type Db, type Row } from "./db";
import { applySubReading, ensurePeriod, getTariffs, openRound, ownerMonths, tenantMonths, toPeriod, toReading } from "./data";

type AppEnv = { Variables: { user: SessionUser; db: Db } };
const app = new Hono<AppEnv>().basePath("/api");

const MAX_PHOTO_BYTES = 4 * 1024 * 1024;
const isUtility = (u: string | undefined): u is Utility => u === "electric" || u === "water";
const isMonth = (m: string | undefined): m is string => !!m && /^\d{4}-(0[1-9]|1[0-2])$/.test(m);
const today = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10); // เวลาไทย
const bad = (c: Context, msg: string, status: 400 | 401 | 403 | 404 = 400) => c.json({ error: msg }, status);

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
for (const p of ["/months", "/rounds/*", "/readings", "/readings/*", "/photos/*", "/settings", "/periods/*", "/payments/*", "/users", "/users/*"]) {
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
  baseOverride: "base_override", zeroShare: "zero_share", billTotal: "bill_total", dueDate: "due_date", note: "note",
};
const TEXT_FIELDS = new Set(["mainReadDate", "subReadDate", "dueDate", "note"]);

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
  if (u.role === "tenant" && !(photo instanceof File)) return bad(c, "ลูกบ้านต้องแนบรูปมิเตอร์");
  let photoId: string | null = null;
  let ai: { value: number | null; confidence: "high" | "medium" | "low" | null; note: string | null } = { value: null, confidence: null, note: null };
  if (photo instanceof File) {
    if (photo.size > MAX_PHOTO_BYTES) return bad(c, "รูปใหญ่เกิน 4 MB");
    if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(photo.type)) return bad(c, "รองรับเฉพาะรูป JPG PNG WEBP HEIC");
    const bytes = new Uint8Array(await photo.arrayBuffer());
    const [p] = await db.q<{ id: string }>("insert into photos (mime, data) values ($1, $2) returning id", [photo.type, Buffer.from(bytes)]);
    photoId = p.id;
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

// ---------- payments (owner confirms after checking LINE / bank app) ----------
app.post("/payments/:month", requireOwner, async (c) => {
  const month = c.req.param("month");
  const body = await c.req.json<{ amount: number; date?: string }>();
  if (!isMonth(month) || typeof body.amount !== "number" || !(body.amount >= 0)) return bad(c, "ข้อมูลไม่ถูกต้อง");
  await c.get("db").q(
    `insert into payments (month, amount_received, received_date, confirmed_by) values ($1, $2, $3, $4)
     on conflict (month) do update set amount_received = excluded.amount_received, received_date = excluded.received_date,
       confirmed_by = excluded.confirmed_by, confirmed_at = now()`,
    [month, body.amount, body.date || today(), c.get("user").id],
  );
  return c.json({ ok: true });
});
app.delete("/payments/:month", requireOwner, async (c) => {
  await c.get("db").q("delete from payments where month = $1", [c.req.param("month")]);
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

app.all("*", (c) => bad(c, "not found", 404));

export default app;
