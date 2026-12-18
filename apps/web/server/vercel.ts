/** จุดเข้า Vercel Function (Node.js) — ถูก bundle เป็น .vercel/output/functions/api.func/index.mjs */
import type { IncomingMessage, ServerResponse } from "node:http";
import { getRequestListener } from "@hono/node-server";
import app from "./app";

const listener = getRequestListener(app.fetch);

/** routes ใน config.json ส่งทุก /api/* มาที่ฟังก์ชันเดียวพร้อม ?__p=<path> — คืน path เดิมให้ Hono */
export default function handler(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? "/", "http://localhost");
  const p = url.searchParams.get("__p");
  if (p != null) {
    url.searchParams.delete("__p");
    url.pathname = `/api/${p}`.replace(/\/+$/, "") || "/api";
    req.url = url.pathname + (url.search || "");
  }
  return listener(req, res);
}
