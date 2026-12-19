import { registerSW } from "virtual:pwa-register";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles.css";
import { showUpdatePrompt } from "./updatePrompt";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// มีเวอร์ชันใหม่บน Vercel → ป๊อปอัป "อัปเดตใหม่" ให้กดอัปเดต
// เช็คทุก 1 นาที + ทุกครั้งที่กลับมาเปิดแอป (สำคัญบน iPhone ที่แอปค้างอยู่เบื้องหลัง)
const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    void showUpdatePrompt(() => void updateSW(true));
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
