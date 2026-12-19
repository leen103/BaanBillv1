/**
 * ตัวเชื่อมฐานข้อมูล
 * - บน Vercel: Supabase Postgres ผ่าน DATABASE_URL (ใช้ Transaction pooler พอร์ต 6543)
 * - รันในเครื่องโดยไม่มี DATABASE_URL: PGlite (Postgres ในไฟล์) — ไม่ต้องติดตั้งอะไรเพิ่ม
 */
export type Row = Record<string, unknown>;
export interface Db {
  q<T extends Row = Row>(text: string, params?: unknown[]): Promise<T[]>;
}

let db: Db | null = null;

export class ConfigError extends Error {}

/**
 * DATABASE_URL จาก Supabase (Transaction pooler) — ใส่รหัสผ่านแยกใน DATABASE_PASSWORD ได้
 * ถ้า DATABASE_URL ยังมี [YOUR-DATABASE-PASSWORD] / [YOUR-PASSWORD] อยู่ จะแทนด้วย DATABASE_PASSWORD
 */
function databaseUrl(): string | undefined {
  const raw = process.env.DATABASE_URL;
  const pw = process.env.DATABASE_PASSWORD;
  if (!raw) return undefined;
  const placeholder = /\[YOUR-(?:DATABASE-)?PASSWORD\]/;
  if (!placeholder.test(raw)) return raw;
  if (!pw) throw new ConfigError("DATABASE_URL ยังไม่มีรหัสผ่าน · ใส่ DATABASE_PASSWORD ใน Vercel");
  return raw.replace(placeholder, encodeURIComponent(pw));
}

export async function getDb(): Promise<Db> {
  if (db) return db;
  const url = databaseUrl();
  if (!url && process.env.VERCEL) throw new ConfigError("ยังไม่ได้ตั้ง DATABASE_URL ใน Vercel → Settings → Environment Variables");
  if (url) {
    const { default: postgres } = await import("postgres");
    // prepare:false จำเป็นสำหรับ Supabase transaction pooler
    const sql = postgres(url, { prepare: false, max: 4, idle_timeout: 20, connect_timeout: 10, ssl: "require" });
    db = { q: async (text, params = []) => (await sql.unsafe(text, params as never[])) as never };
    return db;
  }
  db = await createLocalDb(process.env.PGLITE_DIR ?? ".pglite");
  return db;
}

export async function createLocalDb(dir: string | undefined): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  const pg = dir ? new PGlite(dir) : new PGlite();
  await pg.waitReady;
  const local: Db = { q: async (text, params = []) => (await pg.query(text, params)).rows as never };
  await runMigrations(pg);
  return local;
}

async function runMigrations(pg: { exec: (sql: string) => Promise<unknown>; query: (sql: string, p?: unknown[]) => Promise<{ rows: unknown[] }> }) {
  const fs = await import("node:fs/promises");
  const path = await import("node:path");
  const { fileURLToPath } = await import("node:url");
  const here = path.dirname(fileURLToPath(import.meta.url));
  const dir = path.resolve(here, "../../../supabase/migrations");
  await pg.exec("create table if not exists _migrations (name text primary key, applied_at timestamptz default now())");
  const done = new Set((await pg.query("select name from _migrations")).rows.map((r) => (r as { name: string }).name));
  for (const f of (await fs.readdir(dir)).filter((x) => x.endsWith(".sql")).sort()) {
    if (done.has(f)) continue;
    await pg.exec(await fs.readFile(path.join(dir, f), "utf8"));
    await pg.query("insert into _migrations (name) values ($1)", [f]);
    console.log(`[db] applied ${f}`);
  }
}
