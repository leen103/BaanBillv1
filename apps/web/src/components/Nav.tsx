import { NavLink, useNavigate } from "react-router-dom";
import { Icon, Logo, type IconName } from "./Icon";

const TABS: { to: string; label: string; icon: IconName; end?: boolean }[] = [
  { to: "/", label: "หน้าหลัก", icon: "home", end: true },
  { to: "/history", label: "ประวัติ", icon: "clock" },
  { to: "/bills", label: "บิล", icon: "receipt" },
  { to: "/settings", label: "ตั้งค่า", icon: "settings" },
];

/** เมนูลอยด้านล่าง (มือถือ) + แถบเมนูซ้าย (iPad / จอใหญ่) — ปุ่มกล้องสีดำตรงกลาง */
export function Nav({ role }: { role: "owner" | "tenant" }) {
  const nav = useNavigate();
  const tabs = TABS.map((t) => (t.to === "/bills" && role === "tenant" ? { ...t, label: "บิลของฉัน" } : t));
  const cam = (
    <button className="cam-btn" onClick={() => nav("/capture")} aria-label="ถ่ายบิล / มิเตอร์">
      <Icon name="camera" size={22} />
    </button>
  );
  const link = (t: (typeof tabs)[number]) => (
    <NavLink key={t.to} to={t.to} end={t.end} className={({ isActive }) => `tab ${isActive ? "active" : ""}`}>
      <Icon name={t.icon} size={22} />
      {t.label}
    </NavLink>
  );
  return (
    <>
      <nav className={`bottom-nav ${role}`} aria-label="เมนูหลัก">
        {link(tabs[0])}
        {link(tabs[1])}
        <button className="cam-tab" onClick={() => nav("/capture")} aria-label="ถ่ายบิล / มิเตอร์">
          <span className="cam-btn"><Icon name="camera" size={22} /></span>
          <span className="cam-label">บิล/มิเตอร์</span>
        </button>
        {link(tabs[2])}
        {link(tabs[3])}
      </nav>
      <aside className={`side-rail ${role}`} aria-label="เมนูหลัก">
        <Logo size={52} />
        <div style={{ height: 12 }} />
        {cam}
        <span className="xs" style={{ fontWeight: 600, marginBottom: 12 }}>บิล / มิเตอร์</span>
        {link(tabs[0])}
        {link(tabs[1])}
        {link(tabs[2])}
        <div className="rail-bottom">{link(tabs[3])}</div>
      </aside>
    </>
  );
}
