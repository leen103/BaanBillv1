import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** Supabase ใช้แค่ล็อกอิน Google — ข้อมูลทั้งหมดอ่าน/เขียนผ่าน /api เท่านั้น */
export const supabase: SupabaseClient | null = url && anon ? createClient(url, anon) : null;

const DEV_KEY = "bb_dev_email";
export const devEmail = {
  get: (): string | null => {
    try { return localStorage.getItem(DEV_KEY); } catch { return null; }
  },
  set: (v: string | null) => {
    try { v ? localStorage.setItem(DEV_KEY, v) : localStorage.removeItem(DEV_KEY); } catch { /* ignore */ }
  },
};

export async function authHeaders(): Promise<Record<string, string>> {
  const dev = devEmail.get();
  if (dev) return { "x-dev-email": dev };
  if (!supabase) return {};
  const { data } = await supabase.auth.getSession();
  return data.session ? { authorization: `Bearer ${data.session.access_token}` } : {};
}

export async function signInWithGoogle() {
  if (!supabase) throw new Error("ยังไม่ได้ตั้งค่า VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY");
  await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: window.location.origin, queryParams: { prompt: "select_account" } } });
}

export async function signOut() {
  devEmail.set(null);
  await supabase?.auth.signOut();
}
