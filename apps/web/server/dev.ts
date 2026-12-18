/** เซิร์ฟเวอร์ API สำหรับรันในเครื่อง (npm run dev) — Vite proxy /api มาที่นี่ */
import { serve } from "@hono/node-server";
import app from "./app";

const port = Number(process.env.API_PORT ?? 8787);
serve({ fetch: app.fetch, port }, () => {
  console.log(`[api] http://localhost:${port}  ·  DB: ${process.env.DATABASE_URL ? "Supabase" : "PGlite (.pglite)"}  ·  DEV_AUTH=${process.env.DEV_AUTH ?? "false"}`);
});
