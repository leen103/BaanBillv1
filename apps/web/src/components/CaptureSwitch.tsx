import { Link } from "react-router-dom";
import { Icon } from "./Icon";

type Mode = "meter" | "bill";
const OPTIONS: { mode: Mode; to: string; icon: "camera" | "receipt"; title: string; sub: string; example: string }[] = [
  { mode: "meter", to: "/capture", icon: "camera", title: "มิเตอร์ย่อย", sub: "ถ่ายเลขบนมิเตอร์ในบ้าน", example: "ตัวเลขบนหน้าปัด" },
  { mode: "bill", to: "/bill-upload", icon: "receipt", title: "บิลค่าไฟ / ค่าน้ำ", sub: "ถ่ายใบแจ้งหนี้ PEA / กปภ.", example: "กระดาษบิลหรือภาพหน้าจอแอป" },
];

/** ตัวเลือกใหญ่ด้านบน: จะถ่าย "มิเตอร์ย่อย" หรือ "บิล" — ใช้ร่วมกันทั้งสองหน้า */
export function CaptureSwitch({ mode, query = "" }: { mode: Mode; query?: string }) {
  return (
    <div className="stack" style={{ gap: 10 }}>
      <h1 className="h1" style={{ fontSize: 30, margin: 0 }}>วันนี้จะถ่ายอะไร?</h1>
      <div className="capture-switch" role="tablist" aria-label="เลือกสิ่งที่จะถ่าย">
        {OPTIONS.map((o) => {
          const on = o.mode === mode;
          return (
            <Link key={o.mode} to={o.to + query} role="tab" aria-selected={on} className={`cs-card ${on ? "on" : ""}`}>
              <span className="cs-icon"><Icon name={o.icon} size={26} /></span>
              <span className="cs-title">{o.title}</span>
              <span className="cs-sub">{o.sub}</span>
              <span className="cs-ex">{o.example}</span>
              {on && <span className="cs-check"><Icon name="check" size={14} /></span>}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
