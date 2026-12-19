import { registerSW } from "virtual:pwa-register";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// มีเวอร์ชันใหม่บน Vercel → ขึ้นแถบแจ้ง "กำลังอัปเดต…" แล้วโหลดใหม่ให้เอง
// เช็คทุก 1 นาที + ทุกครั้งที่กลับมาเปิดแอป (สำคัญบน iPhone ที่แอปค้างอยู่เบื้องหลัง)
function showUpdating() {
  if (document.getElementById("update-banner")) return;
  const el = document.createElement("div");
  el.id = "update-banner";
  el.setAttribute("role", "status");
  el.textContent = "มีเวอร์ชันใหม่ · กำลังอัปเดต…";
  document.body.appendChild(el);
}
const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    showUpdating();
    setTimeout(() => updateSW(true), 1200);
  },
  onRegisteredSW(_url, reg) {
    if (!reg) return;
    const check = () => {
      if (navigator.onLine !== false) reg.update().catch(() => {});
    };
    setInterval(check, 60 * 1000);
    document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && check());
    window.addEventListener("focus", check);
    window.addEventListener("pageshow", check);
  },
});
