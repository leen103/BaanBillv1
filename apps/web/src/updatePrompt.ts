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
  // โลโก้แอป (บ้าน + บิล) กลางการ์ด · ไอคอนไฟ / น้ำ / ค่าเช่า ลอยรอบ ๆ ให้เข้าธีม BaanBill
  const chip = (cls: string, path: string) =>
    `<span class="um-chip ${cls}"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${path}</svg></span>`;
  art.innerHTML =
    `<span class="um-logo"><svg width="64" height="64" viewBox="0 0 512 512" aria-hidden="true"><path d="M 256 80 L 448 236 L 388 236 L 388 400 L 355 436 L 322 400 L 289 436 L 256 400 L 223 436 L 190 400 L 157 436 L 124 400 L 124 236 L 64 236 Z" fill="#EA580C" stroke="#EA580C" stroke-width="14" stroke-linejoin="round"/><rect x="190" y="272" width="132" height="26" rx="13" fill="#fff"/><rect x="190" y="322" width="88" height="26" rx="13" fill="#fff"/></svg></span>` +
    chip("c1", '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>') +
    chip("c2", '<path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z"/>') +
    chip("c3", '<path d="M20 6 9 17l-5-5"/>');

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
