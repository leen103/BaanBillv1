/**
 * ป๊อปอัป "มีเวอร์ชันใหม่" — ทำงานนอก React เพื่อให้แสดงได้แม้หน้าแอปค้าง
 * รายการของใหม่อ่านจาก /whats-new.json (ไม่แคช) — แก้ไฟล์นั้นทุกครั้งที่ปล่อยเวอร์ชันใหม่
 */
interface WhatsNew { version?: string; title?: string; items?: string[] }

let shown = false;

export async function showUpdatePrompt(apply: () => void) {
  if (shown || document.getElementById("update-modal")) return;
  shown = true;
  let info: WhatsNew = {};
  try {
    const r = await fetch(`/whats-new.json?t=${Date.now()}`, { cache: "no-store" });
    if (r.ok) info = await r.json();
  } catch {
    /* ไม่มีเน็ต / ไม่มีไฟล์ → แสดงแบบไม่มีรายการ */
  }
  const wrap = document.createElement("div");
  wrap.id = "update-modal";
  wrap.setAttribute("role", "dialog");
  wrap.setAttribute("aria-modal", "true");
  wrap.setAttribute("aria-labelledby", "update-title");
  const card = document.createElement("div");
  card.className = "um-card";

  const art = document.createElement("div");
  art.className = "um-art";
  art.innerHTML = `<svg width="72" height="72" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z"/><path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z"/><path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0"/><path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5"/></svg>`;

  const h = document.createElement("h2");
  h.id = "update-title";
  h.textContent = info.title || "มีเวอร์ชันใหม่!";
  card.append(art, h);

  if (info.items?.length) {
    const ol = document.createElement("ol");
    for (const t of info.items.slice(0, 8)) {
      const li = document.createElement("li");
      li.textContent = t; // textContent: กันโค้ดแปลก ๆ ในไฟล์
      ol.append(li);
    }
    card.append(ol);
  } else {
    const p = document.createElement("p");
    p.textContent = "มีการปรับปรุงแอป กดอัปเดตเพื่อใช้เวอร์ชันล่าสุด";
    card.append(p);
  }

  const btn = document.createElement("button");
  btn.className = "um-btn";
  btn.textContent = "อัปเดตเลย";
  btn.onclick = () => {
    btn.disabled = true;
    btn.textContent = "กำลังอัปเดต…";
    apply();
    // กันกรณีโหลดใหม่ไม่ทำงาน (บาง iPhone)
    setTimeout(() => location.reload(), 2500);
  };
  const later = document.createElement("button");
  later.className = "um-later";
  later.textContent = "ไว้ทีหลัง";
  later.onclick = () => {
    wrap.remove();
    // ถามใหม่อีกครั้งใน 10 นาที
    setTimeout(() => (shown = false), 10 * 60 * 1000);
  };
  card.append(btn, later);
  if (info.version) {
    const v = document.createElement("span");
    v.className = "um-ver";
    v.textContent = `เวอร์ชัน ${info.version}`;
    card.append(v);
  }
  wrap.append(card);
  document.body.append(wrap);
  btn.focus();
}
