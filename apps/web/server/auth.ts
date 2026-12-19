import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Context } from "hono";
import type { Db } from "./db";

export interface SessionUser {
  id: string;
  email: string;
  role: "owner" | "tenant" | null;
  status: "active" | "pending";
}

let supa: SupabaseClient | null = null;
function supabase(): SupabaseClient | null {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  supa ??= createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return supa;
}

/** ล็อกอินทดสอบ — ปิดเสมอบน Vercel แม้จะเผลอตั้ง DEV_AUTH ไว้ */
export const devAuth = () => process.env.DEV_AUTH === "true" && !process.env.VERCEL;

export function ownerEmails(): string[] {
  return (process.env.OWNER_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

async function upsertUser(db: Db, email: string, authId: string | null): Promise<SessionUser> {
  // ส่วนใหญ่มีผู้ใช้อยู่แล้ว: อ่านอย่างเดียว (เร็วกว่า insert ทุกครั้ง)
  const [found] = await db.q<SessionUser & Record<string, unknown>>(
    "select id, email, role, status, auth_id from users where email = $1",
    [email.toLowerCase()],
  );
  if (found && (found.auth_id || !authId)) return { id: String(found.id), email: found.email, role: found.role, status: found.status };
  const rows = await db.q<SessionUser & Record<string, unknown>>(
    `insert into users (email, auth_id) values ($1, $2)
     on conflict (email) do update set auth_id = coalesce(excluded.auth_id, users.auth_id)
     returning id, email, role, status`,
    [email.toLowerCase(), authId],
  );
  return rows[0];
}

/**
 * ตรวจผู้ใช้จาก access token ของ Supabase Auth (ล็อกอินด้วย Google)
 * โหมดทดสอบ: DEV_AUTH=true แล้วส่ง header x-dev-email
 */
/** บัญชีทดสอบ (เฉพาะ DEV_AUTH) — ล็อกอินครั้งแรกจะตั้งบทบาทให้เลย ไม่ต้องเลือก/อนุมัติ */
export const DEV_ACCOUNTS: { email: string; role: "owner" | "tenant" | null; label: string }[] = [
  { email: "owner@test.dev", role: "owner", label: "เจ้าของบ้าน" },
  { email: "tenant@test.dev", role: "tenant", label: "ลูกบ้าน (อนุมัติแล้ว)" },
  { email: "newtenant@test.dev", role: null, label: "ผู้ใช้ใหม่ (รออนุมัติ)" },
];

async function applyDevPreset(db: Db, u: SessionUser): Promise<SessionUser> {
  const preset = DEV_ACCOUNTS.find((a) => a.email === u.email);
  if (!preset?.role || u.role) return u;
  if (preset.role === "owner" && !ownerEmails().includes(u.email)) return u;
  const [row] = await db.q<SessionUser & Record<string, unknown>>(
    "update users set role = $2, status = 'active' where id = $1 returning id, email, role, status",
    [u.id, preset.role],
  );
  return row;
}

export async function authenticate(c: Context, db: Db): Promise<SessionUser | null> {
  if (devAuth()) {
    const devEmail = c.req.header("x-dev-email");
    if (devEmail && devEmail.includes("@")) return applyDevPreset(db, await upsertUser(db, devEmail, null));
  }
  const auth = c.req.header("authorization");
  const token = auth?.startsWith("Bearer ") ? auth.slice(7) : null;
  const client = supabase();
  if (!token || !client) return null;
  const cached = tokenCache.get(token);
  if (cached && cached.until > Date.now()) return upsertUser(db, cached.email, cached.authId);
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user?.email) return null;
  // จำผลตรวจ token ไว้ 5 นาที (ไม่เกินเวลาหมดอายุของ token) · ไม่ต้องถาม Supabase ทุกคำขอ
  const exp = tokenExp(token);
  tokenCache.set(token, { email: data.user.email, authId: data.user.id, until: Math.min(Date.now() + 5 * 60_000, exp ?? Infinity) });
  if (tokenCache.size > 200) for (const [k, v] of tokenCache) if (v.until <= Date.now() || tokenCache.size > 200) tokenCache.delete(k);
  return upsertUser(db, data.user.email, data.user.id);
}

const tokenCache = new Map<string, { email: string; authId: string; until: number }>();
function tokenExp(token: string): number | null {
  try {
    const payload = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8")) as { exp?: number };
    return typeof payload.exp === "number" ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}
