import { useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { baht, monthLabel, units, type Bill, type BillFields, type Utility } from "@baanbill/core";
import { api, ApiError, compressImage } from "../api";
import { Icon } from "../components/Icon";
import { BackButton, BigButton, ErrorBox, IconBox, Pill, useToast } from "../components/ui";
import { CaptureSwitch } from "../components/CaptureSwitch";
import { useSession } from "../session";

const META: Record<Utility, { label: string; who: string; color: string; soft: string; icon: "zap" | "droplet"; unit: string }> = {
  electric: { label: "บิลค่าไฟ", who: "PEA", color: "var(--primary)", soft: "var(--primary-soft)", icon: "zap", unit: "หน่วย" },
  water: { label: "บิลค่าน้ำ", who: "กปภ.", color: "var(--secondary)", soft: "var(--secondary-soft)", icon: "droplet", unit: "ลบ.ม." },
};

type Form = Record<keyof BillFields | "month", string>;
const str = (v: number | string | null | undefined) => (v == null ? "" : String(v));
const toForm = (b: Bill): Form => ({
  month: b.month, mainPrev: str(b.mainPrev), mainCur: str(b.mainCur), mainReadDate: str(b.mainReadDate),
  ft: str(b.ft), billTotal: str(b.billTotal), dueDate: str(b.dueDate),
});
const num = (v: string) => (v.trim() === "" ? null : Number(v.replace(/,/g, "")));
export const formToFields = (f: Form): BillFields & { month: string } => ({
  month: f.month, mainPrev: num(f.mainPrev), mainCur: num(f.mainCur), mainReadDate: f.mainReadDate || null,
  ft: num(f.ft), billTotal: num(f.billTotal), dueDate: f.dueDate || null,
});

/** ถ่าย / อัปโหลดรูปบิล PEA หรือ กปภ. → AI อ่านค่า → ตรวจ → บันทึก (ลูกบ้าน: ส่งให้เจ้าของตรวจ) */
export function BillUploadPage() {
  const { me } = useSession();
  const nav = useNavigate();
  const toast = useToast();
  const [params] = useSearchParams();
  const isTenant = me?.role === "tenant";
  const [utility, setUtility] = useState<Utility>(params.get("u") === "water" ? "water" : "electric");
  const [bill, setBill] = useState<Bill | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  // AI บอกว่ารูปไม่ตรงกับแท็บที่เลือก → เก็บรูปไว้ให้กดอ่านใหม่ได้ทันที
  const [wrong, setWrong] = useState<{ kind: Utility | "other"; msg: string; blob: Blob; type: string } | null>(null);
  const camRef = useRef<HTMLInputElement>(null);
  const upRef = useRef<HTMLInputElement>(null);
  const m = META[bill?.utility ?? utility];

  const send = async (blob: Blob, type: string, u: Utility, force = false) => {
    setError(null);
    setWrong(null);
    setBusy("กำลังอ่านค่าจากบิล…");
    try {
      const fd = new FormData();
      fd.set("utility", u);
      if (force) fd.set("force", "1");
      if (params.get("month")) fd.set("month", params.get("month")!);
      fd.set("photo", new File([blob], "bill.jpg", { type: blob.type || type }));
      const b = await api.uploadBill(fd);
      setBill(b);
      setForm(toForm(b));
      setPreview(URL.createObjectURL(blob));
    } catch (e) {
      const k = e instanceof ApiError ? e.data?.wrongKind : null;
      if (k === "electric" || k === "water" || k === "other") setWrong({ kind: k, msg: (e as ApiError).message, blob, type });
      else setError(e);
    } finally {
      setBusy(null);
    }
  };

  const upload = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setBusy("กำลังอ่านค่าจากบิล…");
    try {
      const blob = await compressImage(file, 1800);
      await send(blob, file.type, utility);
    } catch (e) {
      setError(e);
      setBusy(null);
    }
  };

  const manual = async () => {
    setError(null);
    setBusy("กำลังเปิดหน้ากรอกบิล…");
    try {
      const fd = new FormData();
      fd.set("utility", utility);
      if (params.get("month")) fd.set("month", params.get("month")!);
      const b = await api.uploadBill(fd);
      setBill(b);
      setForm(toForm(b));
      setPreview(null);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(null);
    }
  };

  if (bill && form) {
    const f = formToFields(form);
    const used = f.mainPrev != null && f.mainCur != null ? f.mainCur - f.mainPrev : null;
    const bad = used != null && used < 0;
    const field = (k: keyof Form, label: string, opts: { type?: string; hint?: string; locked?: boolean } = {}) => (
      <div className="field">
        <label htmlFor={`b-${k}`}>{label}{opts.locked && " 🔒"}</label>
        <input id={`b-${k}`} className="input" type={opts.type ?? "text"} inputMode={opts.type ? undefined : "decimal"} value={form[k]}
          readOnly={opts.locked} aria-readonly={opts.locked} style={opts.locked ? { background: "var(--surface-alt)", color: "var(--muted)" } : undefined}
          onChange={(e) => !opts.locked && setForm({ ...form, [k]: e.target.value })} />
        {opts.hint && <span className="xs muted">{opts.hint}</span>}
      </div>
    );
    return (
      <div className="page">
        <div className="row">
          <button className="icon-btn" onClick={() => { setBill(null); setForm(null); }} aria-label="ถ่ายใหม่"><Icon name="chevronLeft" /></button>
          <span className="muted grow">ถ่ายใหม่</span>
          <Pill tone="info">ขั้น 2/2</Pill>
        </div>
        <h1 className="h1" style={{ fontSize: 30 }}>{preview ? <>อ่านบิลได้แบบนี้<br />ถูกไหม?</> : <>กรอก{m.label}<br />เอง</>}</h1>
        <div className="card alt row top">
          {preview ? <a href={preview} target="_blank" rel="noreferrer"><img src={preview} alt="รูปบิล" className="photo-thumb" style={{ width: 96, height: 128, objectFit: "cover" }} /></a> : <span className="photo-thumb"><Icon name="receipt" /></span>}
          <div className="stack grow" style={{ gap: 4 }}>
            <span className="xs" style={{ color: m.color, fontWeight: 600 }}>{m.label} {m.who}</span>
            <span className="h3">รอบบิล {monthLabel(form.month, true)}</span>
            <span className="xs muted">{!preview ? "กรอกเอง · ไม่มีรูป — ดูตัวเลขจากบิลกระดาษหรือแอป" : bill.ai?.note ?? (bill.ai?.confidence ? `AI ความมั่นใจ: ${bill.ai.confidence}` : "")}</span>
          </div>
        </div>
        {bill.ai?.confidence === "low" && <div className="card soft-tertiary row top small"><Icon name="alert" size={18} /> AI ไม่ค่อยมั่นใจ ตรวจตัวเลขกับรูปบิลอีกครั้ง</div>}
        <div className="card stack">
          {field("month", "รอบบิล (พ.ศ. ปี-เดือน เช่น 2569-12)")}
          <div className="h3">มิเตอร์หลัก</div>
          <div className="cols-2">
            {field("mainPrev", "เลขครั้งก่อน", {
              locked: !!bill.prevLocked,
              hint: bill.prevLocked ? "ล็อกตามเดือนก่อน · แก้ได้เฉพาะเจ้าของ" : bill.prevFromLast != null ? `จากเดือนก่อน ${units(bill.prevFromLast)} · เจ้าของแก้ได้` : undefined,
            })}
            {field("mainCur", "เลขครั้งนี้ (บนบิล)", { hint: used != null ? `ใช้ไป ${units(used)} ${m.unit}` : undefined })}
          </div>
          {field("mainReadDate", "วันที่อ่านมิเตอร์", { type: "date" })}
        </div>
        <div className="card stack">
          <div className="h3">ยอดบิล</div>
          {bill.utility === "electric" && field("ft", "ค่า Ft (บาท/หน่วย)", { hint: "เช่น 0.1623" })}
          <div className="cols-2">
            {field("billTotal", "รวมเงินที่ต้องชำระ", { hint: f.billTotal != null ? `${baht(f.billTotal)} บาท` : undefined })}
            {field("dueDate", "กำหนดชำระ", { type: "date" })}
          </div>
        </div>
        {bill.duplicate && form.month === bill.month && <div className="card soft-tertiary row top small"><Icon name="alert" size={18} /> {bill.duplicate} · ถ้า AI อ่านรอบบิลผิด แก้ช่อง “รอบบิล” ได้</div>}
        {bill.prevFromLast != null && bill.aiPrev != null && Math.abs(bill.aiPrev - bill.prevFromLast) > 0.01 && (
          <div className="card soft-tertiary row top small"><Icon name="alert" size={18} /> บนบิลเลขครั้งก่อนคือ {units(bill.aiPrev)} แต่ในระบบเดือนก่อนจบที่ {units(bill.prevFromLast)} — {bill.prevLocked ? `ระบบใช้ ${units(bill.prevFromLast)} ถ้าไม่ถูก ให้เจ้าของแก้` : "เจ้าของตรวจให้ตรงกับบิล"}</div>
        )}
        {(f.mainCur == null || f.billTotal == null) && <div className="xs muted">ต้องกรอกอย่างน้อย <b>เลขครั้งนี้</b> และ <b>รวมเงินที่ต้องชำระ</b></div>}
        {bad && <div className="card soft-tertiary row top small"><Icon name="alert" size={18} /> เลขครั้งนี้น้อยกว่าครั้งก่อน ตรวจอีกครั้ง</div>}
        {isTenant && <div className="card soft-tertiary row top small"><Icon name="alert" size={18} /> เจ้าของจะตรวจก่อนนำไปคำนวณบิล</div>}
        <ErrorBox error={error} />
        <BigButton
          label={isTenant ? "ส่งบิลให้เจ้าของตรวจ" : "บันทึกลงรอบบิล"}
          sub={isTenant ? "เจ้าของอนุมัติแล้วจึงคำนวณ" : "ระบบคิด หลัก − ย่อย ให้อัตโนมัติ"}
          disabled={!!busy || bad || (!!bill.duplicate && form.month === bill.month) || f.mainCur == null || f.billTotal == null || !/^\d{4}-(0[1-9]|1[0-2])$/.test(form.month) || Object.values(f).some((v) => typeof v === "number" && !Number.isFinite(v))}
          onClick={async () => {
            setBusy("กำลังบันทึก…");
            setError(null);
            try {
              const r = await api.confirmBill(bill.id, f);
              toast(r.status === "approved" ? "บันทึกบิลแล้ว" : "ส่งให้เจ้าของตรวจแล้ว");
              nav(r.status === "approved" ? `/bills?month=${r.month}` : "/");
            } catch (e) {
              setError(e);
            } finally {
              setBusy(null);
            }
          }}
        />
        <BigButton label={preview ? "ถ่ายใหม่" : "ยกเลิก"} tone="light" icon={preview ? "camera" : "x"} onClick={() => { setBill(null); setForm(null); }} />
      </div>
    );
  }

  return (
    <div className="page">
      <div className="row">
        <BackButton />
        <span className="role-chip" style={{ background: "var(--surface-alt)" }}><Icon name="user" size={14} /> ใครก็ถ่ายได้</span>
        <span className="grow" />
        {params.get("month") && <Pill tone="info">รอบบิล {monthLabel(params.get("month")!)}</Pill>}
      </div>
      <CaptureSwitch mode="bill" />
      <div className="card soft-primary row top small">
        <Icon name="receipt" size={20} />
        <span>ถ่ายบิลแล้ว AI จะอ่าน <b>เลขมิเตอร์หลัก</b>, <b>ยอดเงิน</b> และ <b>วันครบกำหนด</b> ให้ จากนั้นระบบคิด <b>หลัก − ย่อย</b> = ส่วนของลูกบ้าน</span>
      </div>
      <h2 className="h3">บิลอะไร?</h2>
      <div className="cols-2">
        {(["electric", "water"] as Utility[]).map((u) => {
          const x = META[u];
          const sel = utility === u;
          return (
            <button key={u} className="card stack" onClick={() => { setUtility(u); setWrong(null); }} aria-pressed={sel}
              style={{ textAlign: "left", background: x.soft, border: `${sel ? 2.5 : 1}px solid ${sel ? x.color : "transparent"}`, gap: 4 }}>
              <div className="row between">
                <IconBox name={x.icon} bg={x.color} color="#fff" />
                {sel && <Icon name="check" color={x.color} />}
              </div>
              <span className="h2">{x.label}</span>
              <span className="small">{x.who}</span>
            </button>
          );
        })}
      </div>
      {isTenant && <div className="card soft-tertiary row top small"><Icon name="alert" size={18} /> บิลที่ลูกบ้านส่งจะให้เจ้าของตรวจก่อนคำนวณ</div>}
      <ErrorBox error={error} />
      {wrong && !busy && (
        <div className="card soft-tertiary stack" role="alert">
          <div className="row top"><Icon name="alert" size={20} /> <b>{wrong.msg}</b></div>
          {wrong.kind !== "other" && (
            <BigButton label={`อ่านเป็น${META[wrong.kind].label}`} sub={`สลับไปแท็บ${META[wrong.kind].label}แล้วอ่านรูปเดิม`} icon={META[wrong.kind].icon}
              onClick={() => { const k = wrong.kind as Utility; setUtility(k); send(wrong.blob, wrong.type, k); }} />
          )}
          <BigButton label={`ยืนยันว่าเป็น${META[utility].label}`} sub="AI ดูผิด — อ่านต่อเป็นบิลที่เลือกไว้" tone="light" icon="check"
            onClick={() => send(wrong.blob, wrong.type, utility, true)} />
          <BigButton label="ถ่ายใหม่" tone="light" icon="camera" onClick={() => { setWrong(null); camRef.current?.click(); }} />
        </div>
      )}
      {busy ? (
        <div className="card row"><div className="spinner" /> {busy}</div>
      ) : (
        <>
          <BigButton label={`ถ่าย${META[utility].label}`} sub="วางบิลบนพื้นเรียบ ถ่ายให้เห็นทั้งใบ ไม่เบลอ" icon="camera" onClick={() => camRef.current?.click()} />
          <BigButton label="อัปโหลดรูปจากเครื่อง" sub="รูปบิล หรือภาพหน้าจอจากแอป PEA / กปภ." tone="light" icon="image" onClick={() => upRef.current?.click()} />
          <BigButton label="กรอกบิลเอง (ไม่มีรูป)" sub="พิมพ์เลขมิเตอร์หลักบนบิล + ยอดเงินเอง" tone="light" icon="pencil" onClick={manual} />
        </>
      )}
      <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => upload(e.target.files)} />
      <input ref={upRef} type="file" accept="image/*" hidden onChange={(e) => upload(e.target.files)} />
    </div>
  );
}
