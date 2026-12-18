import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api";
import { devEmail as devStore, signInWithGoogle, signOut } from "../supabase";
import { Icon, Logo } from "../components/Icon";
import { BigButton, Blob, ErrorBox, useAsync } from "../components/ui";
import { useSession } from "../session";

/** หน้า 9 · เข้าสู่ระบบด้วย Google */
export function LoginPage() {
  const { reload } = useSession();
  const cfg = useAsync(() => api.config(), []);
  const [devEmail, setDevEmail] = useState("owner@test.dev");
  const [err, setErr] = useState<unknown>(null);
  return (
    <main className="main">
      <div className="page" style={{ paddingTop: 12 }}>
        <div className="row">
          <Logo size={48} />
          <span className="h3">สมุดค่าน้ำค่าไฟ</span>
        </div>
        <h1 className="h1">แบ่งค่าน้ำค่าไฟ<br />ตรงบิลทุกสตางค์</h1>
        <p className="muted" style={{ margin: 0 }}>
          ถ่ายมิเตอร์ย่อย ระบบคิดส่วนของลูกบ้านให้ ทั้งสองฝ่ายดูยอดย้อนหลังของตัวเองได้
        </p>
        <div className="card dark lg stack">
          <Blob size={110} color="var(--primary)" x="78%" y={-50} />
          {[
            ["receipt", "มิเตอร์หลัก (จากบิล)", "1,266", "var(--on-dark)"],
            ["camera", "− มิเตอร์ย่อย (ถ่ายเอง)", "300", "var(--tertiary)"],
            ["home", "= ลูกบ้าน", "966", "var(--primary)"],
          ].map(([icon, l, v, c]) => (
            <div className="row" key={l}>
              <Icon name={icon as "home"} size={18} color={c} />
              <span className="grow small">{l}</span>
              <span className="num h2" style={{ color: c }}>{v}</span>
            </div>
          ))}
        </div>
        <ErrorBox error={err} />
        <button className="btn block" onClick={() => signInWithGoogle().catch(setErr)} style={{ minHeight: 60, border: "1.5px solid var(--ink)", background: "var(--surface)", fontSize: 17 }}>
          <span className="num" style={{ width: 32, height: 32, borderRadius: 16, background: "var(--surface-alt)", display: "grid", placeItems: "center" }}>G</span>
          เข้าสู่ระบบด้วย Google
        </button>
        <div className="row top small muted">
          <Icon name="check" size={16} color="var(--success)" />
          ใช้แค่อีเมลยืนยันว่าเป็นคุณ ไม่เก็บรูปหรือข้อมูลโปรไฟล์
        </div>
        {cfg.data?.dev && (
          <div className="card alt stack">
            <span className="small" style={{ fontWeight: 600 }}>ล็อกอินทดสอบ (DEV_AUTH)</span>
            <input className="input" value={devEmail} onChange={(e) => setDevEmail(e.target.value)} aria-label="อีเมลทดสอบ" />
            <button className="btn dark" onClick={() => { devStore.set(devEmail); reload(); }}>เข้าด้วยอีเมลนี้</button>
          </div>
        )}
      </div>
    </main>
  );
}

/** หน้า 15 · เลือกบทบาท */
export function RolePage() {
  const { me, reload } = useSession();
  const nav = useNavigate();
  const [role, setRole] = useState<"owner" | "tenant">(me?.canBeOwner ? "owner" : "tenant");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const choose = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.setRole(role);
      reload();
      nav("/");
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  const roles = [
    { key: "owner" as const, title: "เจ้าของบ้าน", icon: "user" as const, color: "var(--primary)", soft: "var(--primary-soft)",
      items: ["ถ่ายมิเตอร์ย่อย + กรอกบิล", "ดูยอดของเจ้าของย้อนหลัง", "ตรวจรูปจากลูกบ้าน · ยืนยันรับเงิน"],
      note: me?.canBeOwner ? "อีเมลนี้ตั้งเป็นเจ้าของไว้แล้ว" : "ใช้ได้เฉพาะอีเมลที่ตั้งเป็นเจ้าของ" },
    { key: "tenant" as const, title: "ลูกบ้าน", icon: "home" as const, color: "var(--secondary)", soft: "var(--secondary-soft)",
      items: ["ดูยอดที่ต้องโอนแต่ละเดือน", "ถ่ายมิเตอร์ย่อยแทนเจ้าของได้", "ดูสถานะว่าเจ้าของได้รับเงินแล้ว"],
      note: "เจ้าของกดอนุมัติครั้งแรกครั้งเดียว" },
  ];
  return (
    <main className="main">
      <div className="page">
        <Logo size={44} variant="orange" />
        <span className="pill ok" style={{ width: "fit-content" }}>เข้าสู่ระบบแล้ว · {me?.email}</span>
        <h1 className="h1">คุณคือใคร<br />ในบ้านนี้?</h1>
        {roles.map((r) => {
          const sel = role === r.key;
          const disabled = r.key === "owner" && !me?.canBeOwner;
          return (
            <button
              key={r.key}
              className="card stack"
              style={{ textAlign: "left", background: sel ? r.soft : "var(--surface)", border: `${sel ? 2.5 : 1}px solid ${sel ? r.color : "var(--line)"}`, opacity: disabled ? 0.55 : 1 }}
              onClick={() => !disabled && setRole(r.key)}
              aria-pressed={sel}
              disabled={disabled}
            >
              <div className="row">
                <span style={{ width: 44, height: 44, borderRadius: 14, background: r.color, display: "grid", placeItems: "center" }}>
                  <Icon name={r.icon} color="#fff" size={22} />
                </span>
                <span className="grow h2">{r.title}</span>
                {sel && <Icon name="check" color={r.color} />}
              </div>
              {r.items.map((i) => (
                <div className="row small" key={i}>
                  <span style={{ width: 6, height: 6, borderRadius: 3, background: r.color }} />
                  {i}
                </div>
              ))}
              <span className="xs muted">{r.note}</span>
            </button>
          );
        })}
        <ErrorBox error={error} />
        <BigButton label={`เข้าใช้งานเป็น${role === "owner" ? "เจ้าของบ้าน" : "ลูกบ้าน"}`} sub="เปลี่ยนบทบาทได้ในตั้งค่า" onClick={choose} disabled={busy} />
      </div>
    </main>
  );
}

export function PendingPage() {
  const { me, reload } = useSession();
  const nav = useNavigate();
  return (
    <main className="main">
      <div className="page" style={{ paddingTop: 40 }}>
        <Logo size={56} />
        <h1 className="h1">รอเจ้าของอนุมัติ</h1>
        <p className="muted">บัญชี {me?.email} เลือกบทบาทลูกบ้านแล้ว แจ้งเจ้าของให้กดอนุมัติในหน้าตั้งค่า แล้วกดรีเฟรช</p>
        <button className="btn dark" onClick={reload}>รีเฟรช</button>
        <button className="btn" onClick={() => nav("/role")}>เปลี่ยนบทบาท</button>
        <button className="btn ghost" onClick={async () => { await signOut(); reload(); }}>ออกจากระบบ</button>
      </div>
    </main>
  );
}
