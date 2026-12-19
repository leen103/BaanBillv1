// สร้าง .vercel/output ตาม Vercel Build Output API v3
// - static/            ← หน้าเว็บจาก vite build (dist)
// - functions/api.func ← API (Hono) bundle เป็นไฟล์เดียวด้วย esbuild
// ทำให้ deploy ได้ตรงตัว ไม่ต้องพึ่งการเดาโครงสร้าง monorepo ของ Vercel
import { build } from "esbuild";
import { cp, mkdir, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
// เขียน .vercel/output ไว้ที่โฟลเดอร์ที่สั่ง build (Root Directory ของ Vercel)
// ใช้ได้ทั้ง Root Directory = ./ (รากของ repo) และ = apps/web
const out = path.resolve(process.env.INIT_CWD || process.cwd(), ".vercel/output");
const fn = path.join(out, "functions/api.func");

await rm(out, { recursive: true, force: true });
await mkdir(fn, { recursive: true });
await cp(path.join(root, "dist"), path.join(out, "static"), { recursive: true });

await build({
  entryPoints: [path.join(root, "server/vercel.ts")],
  outfile: path.join(fn, "index.mjs"),
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  // PGlite ใช้เฉพาะตอนรันในเครื่อง ไม่ต้องรวมไปบน Vercel
  external: ["@electric-sql/pglite"],
  banner: { js: "import { createRequire } from 'module'; const require = createRequire(import.meta.url);" },
  logLevel: "info",
});

await writeFile(
  path.join(fn, ".vc-config.json"),
  JSON.stringify(
    // syd1 = ซิดนีย์ ที่เดียวกับฐานข้อมูล Supabase (ap-southeast-2) · ลดเวลาไป-กลับต่อ query
    { runtime: "nodejs22.x", handler: "index.mjs", launcherType: "Nodejs", shouldAddHelpers: false, maxDuration: 60, regions: [process.env.FUNCTION_REGION || "syd1"] },
    null,
    2,
  ),
);
await writeFile(path.join(fn, "package.json"), JSON.stringify({ type: "module" }));

await writeFile(
  path.join(out, "config.json"),
  JSON.stringify(
    {
      version: 3,
      routes: [
        { src: "^/api/(.*)$", dest: "/api?__p=$1" },
        // ไฟล์ที่บอกว่า "มีเวอร์ชันใหม่" ห้ามแคช → มือถือเห็นอัปเดตทันที
        { src: "^/(sw\\.js|registerSW\\.js|workbox-.*\\.js|index\\.html|manifest\\.webmanifest|whats-new\\.json)?$", headers: { "cache-control": "no-cache, no-store, must-revalidate" }, continue: true },
        { src: "^/assets/(.*)$", headers: { "cache-control": "public, max-age=31536000, immutable" }, continue: true },
        { handle: "filesystem" },
        { src: "^/(?!api/).*", dest: "/index.html", headers: { "cache-control": "no-cache, no-store, must-revalidate" } },
      ],
      crons: [{ path: "/api/cron/keepalive", schedule: "0 20 * * *" }],
    },
    null,
    2,
  ),
);
console.log("✓ .vercel/output ready");
