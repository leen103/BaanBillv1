import type { Hono, MiddlewareHandler } from "hono";
import { baht, currentMonth, monthLabel, nextMonth, prevMonth, thaiDate } from "@baanbill/core";
import type { SessionUser } from "./auth";
import type { Db } from "./db";
import { ensureRentSchema, rentBill } from "./rent";

type AppEnv = { Variables: { user: SessionUser; db: Db } };

/** 1 รายการในกล่องแจ้งเตือน (คำนวณจากข้อมูลจริงทุกครั้ง ไม่ต้องเก็บแยก) */
export interface Notice {
  id: string;
  /** ต้องจัดการ = มีปุ่มให้ทำต่อ · ล่าสุด = แจ้งให้รู้ */
  group: "action" | "info";
  tone: "ok" | "warn" | "error" | "info" | "primary";
  icon: "receipt" | "alert" | "clock" | "image" | "camera" | "zap" | "droplet" | "user" | "check" | "trendUp" | "banknote";
  title: string;
  body: string;
  at: string;
  to: string;
  action?: string;
}

const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : String(v ?? new Date().toISOString()));
const thaiNow = () => new Date(Date.now() + 7 * 3600_000);
const todayISO = () => thaiNow().toISOString().slice(0, 10);
const dayDiff = (a: string, b: string) => Math.round((Date.parse(a) - Date.parse(b)) / 86400_000);
/** เวลาแสดงผลของรายการที่เกิดจากวันครบกำหนด = 09:00 น. เวลาไทยของวันนั้น */
const at9 = (d: string) => `${d}T02:00:00.000Z`;
const uName = (u: string) => (u === "electric" ? "ค่าไฟ" : "ค่าน้ำ");

export async function notices(db: Db, user: SessionUser): Promise<Notice[]> {
  await ensureRentSchema(db);
  const owner = user.role === "owner";
  const out: Notice[] = [];
  const today = todayISO();
  const cur = currentMonth(thaiNow());
  // รอบค่าเช่าที่เกี่ยวข้อง: เดือนก่อน (ค้างอยู่ไหม) · เดือนนี้ · เดือนหน้า (บิลพร้อมยัง)
  const months = [prevMonth(cur), cur, nextMonth(cur)];
  const bills = await Promise.all(months.map((m) => rentBill(db, m)));

  for (const b of bills) {
    const unpaid = b.houses.filter((h) => h.status === "unpaid" && h.rent != null);
    if (!unpaid.length) continue;
    const late = dayDiff(today, b.dueDate);
    const ready = unpaid.filter((h) => h.net != null);
    const amount = ready.reduce((a, h) => a + (h.net ?? 0), 0);
    if (late > 0) {
      out.push({
        id: `late-${b.month}-${unpaid.map((h) => h.house).join("+")}`,
        group: "action",
        tone: "error",
        icon: "clock",
        title: `เลยกำหนดค่าเช่า ${monthLabel(b.month)} ${late} วัน`,
        body: `${unpaid.map((h) => h.house).join(" + ")} ยัง${owner ? "ไม่ได้รับ" : "ไม่ได้จ่าย"}${ready.length ? ` · ${baht(amount)}` : ""}${owner ? " · ถ้ารับแล้วนอกแอป กดยืนยันย้อนหลังได้" : ""}`,
        at: at9(b.dueDate),
        to: `/rent?month=${b.month}`,
        action: owner ? "ยืนยัน / แจ้งลูกบ้าน" : "จ่ายค่าเช่า",
      });
    } else if (late >= -16) {
      // ยังไม่ถึงกำหนด: บิลพร้อม (ลูกบ้าน) หรือ ยังคิดยอดไม่ได้เพราะบิลน้ำไฟยังไม่มา (ทั้งสองฝ่าย)
      const blocked = unpaid.filter((h) => h.net == null && h.deduct);
      if (blocked.length) {
        const d = blocked[0].deduct!;
        const missing = [d.electric == null ? "electric" : null, d.water == null ? "water" : null].filter(Boolean) as string[];
        out.push({
          id: `wait-bill-${b.month}-${missing.join("+")}`,
          group: owner ? "action" : "info",
          tone: "warn",
          icon: missing[0] === "water" ? "droplet" : "zap",
          title: `บิล${missing.map(uName).join(" / ")} ${monthLabel(d.month)} ยังไม่มา`,
          body: `ค่าเช่า ${blocked.map((h) => h.house).join(" + ")} รอบ ${monthLabel(b.month)} ยังคิดยอดไม่ได้${owner ? " · ถ่ายหรือกรอกบิลได้เลย" : " · ได้บิลแล้วส่งรูปให้เจ้าของได้"}`,
          at: at9(`${Number(d.month.slice(0, 4)) - 543}-${d.month.slice(5)}-20`),
          to: "/bill-upload",
          action: "ส่งรูปบิล",
        });
      }
      if (!owner && ready.length) {
        out.push({
          id: `ready-${b.month}-${ready.map((h) => h.house).join("+")}`,
          group: "action",
          tone: "primary",
          icon: "receipt",
          title: `บิลค่าเช่า ${monthLabel(b.month)} พร้อมแล้ว`,
          body: `${baht(amount)} บาท · ครบกำหนด ${thaiDate(b.dueDate)}`,
          at: at9(b.dueDate) > new Date().toISOString() ? new Date(Date.parse(at9(b.dueDate)) - 10 * 86400_000).toISOString() : at9(b.dueDate),
          to: `/rent?month=${b.month}`,
          action: b.promptpay.ready ? "จ่ายด้วย QR" : "ดูบิล",
        });
      }
    }
  }

  // ป้ายขึ้นค่าเช่า (เจ้าของเลือก "แจ้งลูกบ้านล่วงหน้า")
  for (const u of bills[1].upcoming) {
    out.push({
      id: `rate-${u.house}-${u.fromMonth}-${u.amount}`,
      group: "info",
      tone: "warn",
      icon: "trendUp",
      title: `ค่าเช่า ${u.house} จะปรับเป็น ${baht(u.amount, 0)}`,
      body: `เริ่มบิล ${monthLabel(u.fromMonth)}${u.previous != null ? ` · จากเดิม ${baht(u.previous, 0)}` : ""}`,
      at: at9(`${Number(u.fromMonth.slice(0, 4)) - 543}-${u.fromMonth.slice(5)}-01`) < new Date().toISOString() ? new Date().toISOString() : new Date(Date.now() - 86400_000).toISOString(),
      to: owner ? "/rent/rates" : "/rent",
    });
  }

  if (owner) {
    const slips = await db.q(
      "select id, month, houses, amount, checks, created_at from rent_slips where status = 'pending' order by created_at desc limit 20",
    );
    for (const s of slips) {
      const checks = (typeof s.checks === "string" ? JSON.parse(s.checks) : s.checks) as { ok: boolean | null; label: string; detail: string }[] | null;
      const bad = (checks ?? []).filter((c) => c.ok === false);
      const houses = String(s.houses).replace(",", " + ");
      out.push({
        id: `slip-${s.id}`,
        group: "action",
        tone: bad.length ? "error" : "ok",
        icon: bad.length ? "alert" : "receipt",
        title: bad.length ? `สลิปมีคำเตือน · ${houses}` : `ลูกบ้านส่งสลิปค่าเช่า ${houses}`,
        body: `${s.amount != null ? baht(Number(s.amount)) : "AI อ่านยอดไม่ออก"} · ${bad.length ? bad.map((c) => c.detail).join(" · ") : `ค่าเช่า ${monthLabel(String(s.month))}`}`,
        at: iso(s.created_at),
        to: `/rent?month=${s.month}`,
        action: bad.length ? "ตรวจสลิป" : "ยืนยันรับเงิน",
      });
    }
    const reads = await db.q("select id, utility, month, value, created_at from readings where status = 'pending' order by created_at desc limit 20");
    for (const r of reads) {
      out.push({
        id: `reading-${r.id}`,
        group: "action",
        tone: "info",
        icon: "camera",
        title: `ลูกบ้านส่งเลขมิเตอร์ย่อย${uName(String(r.utility)).replace("ค่า", "")} ${monthLabel(String(r.month))}`,
        body: r.value != null ? `อ่านได้ ${r.value} · รอเจ้าของอนุมัติ` : "รอเจ้าของตรวจ",
        at: iso(r.created_at),
        to: "/review",
        action: "ตรวจ",
      });
    }
    const bl = await db.q("select id, utility, month, bill_total, created_at from bills where status = 'pending' order by created_at desc limit 20");
    for (const r of bl) {
      out.push({
        id: `bill-${r.id}`,
        group: "action",
        tone: "primary",
        icon: "image",
        title: `ลูกบ้านส่งรูปบิล${uName(String(r.utility))} ${monthLabel(String(r.month))}`,
        body: `${r.bill_total != null ? `AI อ่านได้ ${baht(Number(r.bill_total))} · ` : ""}รอเจ้าของอนุมัติ`,
        at: iso(r.created_at),
        to: "/review",
        action: "ตรวจบิล",
      });
    }
    const users = await db.q("select id, email, created_at from users where status = 'pending' order by created_at desc limit 10");
    for (const u of users) {
      out.push({ id: `user-${u.id}`, group: "action", tone: "info", icon: "user", title: "มีผู้ขอเข้าใช้เป็นลูกบ้าน", body: `${u.email} · รออนุมัติ`, at: iso(u.created_at), to: "/settings", action: "อนุมัติ" });
    }
  } else {
    const rejected = await db.q(
      "select id, month, houses, amount, created_at from rent_slips where status = 'rejected' and uploaded_by = $1 and created_at > now() - interval '45 days' order by created_at desc limit 5",
      [user.id],
    );
    for (const s of rejected) {
      const b = bills.find((x) => x.month === s.month) ?? (await rentBill(db, String(s.month)));
      const still = String(s.houses).split(",").some((h) => b.houses.find((x) => x.house === h)?.status === "unpaid");
      if (!still) continue;
      out.push({
        id: `rejected-${s.id}`,
        group: "action",
        tone: "error",
        icon: "alert",
        title: `เจ้าของขอสลิปใหม่ · ${String(s.houses).replace(",", " + ")}`,
        body: `สลิป${s.amount != null ? ` ${baht(Number(s.amount))}` : ""} ค่าเช่า ${monthLabel(String(s.month))} ถูกตีกลับ · เช็คยอดกับชื่อผู้รับแล้วแนบใหม่`,
        at: iso(s.created_at),
        to: `/rent?month=${s.month}`,
        action: "แนบสลิปใหม่",
      });
    }
    const pending = await db.q("select id, month, houses, amount, created_at from rent_slips where status = 'pending' and uploaded_by = $1 order by created_at desc limit 5", [user.id]);
    for (const s of pending) {
      out.push({ id: `pending-${s.id}`, group: "info", tone: "info", icon: "clock", title: `ส่งสลิปแล้ว · รอเจ้าของตรวจ`, body: [String(s.houses).replace(",", " + "), s.amount != null ? baht(Number(s.amount)) : null, `ค่าเช่า ${monthLabel(String(s.month))}`].filter(Boolean).join(" · "), at: iso(s.created_at), to: `/rent?month=${s.month}` });
    }
    const retake = await db.q("select id, utility, month, review_note, reviewed_at from readings where status = 'retake' and taken_by = $1 limit 5", [user.id]);
    for (const r of retake) {
      out.push({ id: `retake-${r.id}`, group: "action", tone: "error", icon: "camera", title: "เจ้าของขอให้ถ่ายมิเตอร์ใหม่", body: `${uName(String(r.utility))} ${monthLabel(String(r.month))}${r.review_note ? ` · ${r.review_note}` : ""}`, at: iso(r.reviewed_at), to: "/capture", action: "ถ่ายใหม่" });
    }
  }

  // ยืนยันรับเงินแล้ว (ทั้งสองฝ่ายเห็น · 30 วันล่าสุด)
  const paid = await db.q("select month, house, amount, received_date, confirmed_at from rent_payments where confirmed_at > now() - interval '30 days' order by confirmed_at desc limit 10");
  for (const p of paid) {
    out.push({
      id: `paid-${p.month}-${p.house}-${iso(p.confirmed_at)}`,
      group: "info",
      tone: "ok",
      icon: "check",
      title: owner ? `บันทึกรับเงิน ${p.house} แล้ว` : `เจ้าของยืนยันรับเงิน ${p.house} แล้ว`,
      body: `ค่าเช่า ${monthLabel(String(p.month))} · ${baht(Number(p.amount))}${p.received_date ? ` · ได้รับ ${thaiDate(p.received_date instanceof Date ? p.received_date.toISOString().slice(0, 10) : String(p.received_date).slice(0, 10))}` : ""}`,
      at: iso(p.confirmed_at),
      to: `/rent?month=${p.month}`,
    });
  }

  return out.sort((a, b) => (a.group === b.group ? b.at.localeCompare(a.at) : a.group === "action" ? -1 : 1)).slice(0, 40);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function registerNotify(app: Hono<AppEnv, any, any>, { requireActive }: { requireActive: MiddlewareHandler<AppEnv> }) {
  app.get("/notifications", requireActive, async (c) => c.json(await notices(c.get("db"), c.get("user"))));
}
