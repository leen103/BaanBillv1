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
export async function authenticate(c: Context, db: Db): Promise<SessionUser | null> {
  if (devAuth()) {
    const devEmail = c.req.header("x-dev-email");
    if (devEmail && devEmail.includes("@")) return upsertUser(db, devEmail, null);
  }
  const auth = c.req.header("authorization");
  const token = auth?.startsWith("Bearer ") ? auth.slice(7) : null;
  const client = supabase();
  if (!token || !client) return null;
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user?.email) return null;
  return upsertUser(db, data.user.email, data.user.id);
}
