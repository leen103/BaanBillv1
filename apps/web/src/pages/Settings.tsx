import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { DEFAULT_TARIFFS, type Tariffs } from "@baanbill/core";
import { api } from "../api";
import { signOut } from "../supabase";
import { Icon } from "../components/Icon";
import { BigButton, ErrorBox, Loading, Pill, RoleChip, useAsync, useToast } from "../components/ui";
import { useSession } from "../session";
import { PromptPaySettings } from "./rent/PromptPaySettings";

/** หน้า 14 · อัตราและค่าคงที่ + จัดการลูกบ้าน + บัญชี */
export function SettingsPage() {
  const { me, reload } = useSession();
  const nav = useNavigate();
  const isOwner = me?.role === "owner";
  const logout = async () => {
    await signOut();
    reload();
    nav("/login");
  };
  return (
    <div className="page">
      <RoleChip role={isOwner ? "owner" : "tenant"} />
      <h1 className="h1">ตั้งค่า</h1>
      <div className="card row">
        <Icon name="user" />
        <div className="grow">
          <div className="h3">{me?.email}</div>
          <div className="xs muted">เข้าสู่ระบบด้วย Google · บทบาท {isOwner ? "เจ้าของบ้าน" : "ลูกบ้าน"}</div>
        </div>
      </div>
      {isOwner && <PromptPaySettings />}
      {isOwner && <Users />}
      <Rates editable={isOwner} />
      <div className="cols-2">
        <button className="btn" onClick={() => nav("/role")}>เปลี่ยนบทบาท</button>
        <button className="btn dark" onClick={logout}><Icon name="logout" size={18} /> ออกจากระบบ</button>
      </div>
    </div>
  );
}

function Users() {
  const users = useAsync(() => api.users(), []);
  const toast = useToast();
  if (users.loading) return <Loading />;
  const tenants = (users.data ?? []).filter((u) => u.role === "tenant");
  return (
    <div className="stack">
      <h2 className="h2">ลูกบ้าน</h2>
      {tenants.length === 0 && <div className="card alt small muted">ยังไม่มีลูกบ้าน · ส่งลิงก์เว็บแอปให้ลูกบ้านล็อกอินด้วย Google แล้วเลือก "ลูกบ้าน"</div>}
      {tenants.map((u) => (
        <div className="card row" key={u.id}>
          <Icon name="home" color="var(--secondary)" />
          <div className="grow">
            <div className="small" style={{ fontWeight: 600 }}>{u.email}</div>
            {u.status === "active" ? <Pill tone="ok">อนุมัติแล้ว</Pill> : <Pill tone="warn">รออนุมัติ</Pill>}
          </div>
          {u.status === "pending" ? (
            <button className="btn success" onClick={async () => { await api.setUserStatus(u.id, "active"); toast("อนุมัติลูกบ้านแล้ว"); users.reload(); }}>อนุมัติ</button>
          ) : (
            <button className="btn" onClick={async () => { await api.revokeUser(u.id); toast("ถอนสิทธิ์แล้ว"); users.reload(); }}>ถอนสิทธิ์</button>
          )}
        </div>
      ))}
    </div>
  );
}

function Rates({ editable }: { editable: boolean }) {
  const s = useAsync(() => api.settings(), []);
  const toast = useToast();
  const [t, setT] = useState<Tariffs>(DEFAULT_TARIFFS);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => { if (s.data) setT(s.data.tariffs); }, [s.data]);
  if (s.loading) return <Loading />;
  const tierRow = (label: string, i: number, kind: "electric" | "water") => (
    <div className="row small" key={`${kind}${i}`}>
      <span className="grow muted">{label}</span>
      {editable ? (
        <input className="input" style={{ width: 110, minHeight: 40, fontSize: 15 }} inputMode="decimal" value={t[kind].tiers[i].rate}
          onChange={(e) => { const tiers = t[kind].tiers.map((x, j) => (j === i ? { ...x, rate: Number(e.target.value) } : x)); setT({ ...t, [kind]: { ...t[kind], tiers } }); }} />
      ) : (
        <b className="num">{t[kind].tiers[i].rate.toFixed(4)}</b>
      )}
    </div>
  );
  let start = 1;
  const labels = (kind: "electric" | "water") => {
    start = 1;
    return t[kind].tiers.map((x) => { const l = x.size == null ? `ตั้งแต่ ${start} ขึ้นไป` : `${start}–${start + x.size - 1}`; if (x.size) start += x.size; return l; });
  };
  return (
    <div className="stack">
      <h2 className="h2">อัตราและค่าคงที่</h2>
      <div className="card alt stack" style={{ gap: 6 }}>
        <div className="row"><b className="grow">PEA ประเภท 1.2 · ขั้นบันได (บาท/หน่วย)</b><Pill tone="ok">ตรงบิลจริง</Pill></div>
        {labels("electric").map((l, i) => tierRow(`หน่วยที่ ${l}`, i, "electric"))}
        <span className="xs muted">คิดจากหน่วยรวมมิเตอร์หลักครั้งเดียว แล้วแบ่งตามสัดส่วนหน่วย</span>
      </div>
      <div className="card alt stack" style={{ gap: 6 }}>
        <div className="row"><b className="grow">กปภ. ภูเก็ต ประเภท 2 (บาท/ลบ.ม.)</b></div>
        {labels("water").map((l, i) => tierRow(`${l} ลบ.ม.`, i, "water"))}
        <span className="xs muted">เกิน 80 ลบ.ม. ใช้อัตราประเภท 3 ตั้งแต่ ลบ.ม. ที่ 81</span>
      </div>
      {[
        ["ค่าบริการไฟ (บาท/เดือน)", t.electric.service, (v: number) => setT({ ...t, electric: { ...t.electric, service: v } }), "หาร 2"],
        ["ค่าบริการน้ำ (บาท/เดือน)", t.water.service, (v: number) => setT({ ...t, water: { ...t.water, service: v } }), "หาร 2"],
        ["ค่าน้ำขั้นต่ำ (บาท/เดือน)", t.water.minimum, (v: number) => setT({ ...t, water: { ...t.water, minimum: v } }), "ทั้งบิล"],
        ["VAT", t.vat, (v: number) => setT({ ...t, vat: v }), "ของยอดแต่ละคน"],
      ].map(([l, v, set, note]) => (
        <div className="card row" key={l as string}>
          <div className="grow">
            <div className="xs muted">{l as string}</div>
            {editable ? (
              <input className="input" style={{ minHeight: 40, fontSize: 16 }} inputMode="decimal" value={v as number} onChange={(e) => (set as (x: number) => void)(Number(e.target.value))} />
            ) : (
              <b className="num">{String(v)}</b>
            )}
          </div>
          <Pill tone="ok">{note as string}</Pill>
        </div>
      ))}
      <div className="card soft-tertiary row top small"><Icon name="alert" size={18} /> ค่า Ft เปลี่ยนทุก 4 เดือน กรอกในบิลแต่ละรอบ (ม.ค. / พ.ค. / ก.ย.)</div>
      <ErrorBox error={error} />
      {editable && (
        <BigButton label="บันทึกอัตรา" sub="ใช้กับการคำนวณทุกรอบ" onClick={async () => { try { await api.saveSettings(t); toast("บันทึกอัตราแล้ว"); } catch (e) { setError(e); } }} />
      )}
    </div>
  );
}
