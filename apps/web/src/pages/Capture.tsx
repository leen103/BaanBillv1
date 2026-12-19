import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { monthLabel, r3, thaiDate, units, type Reading, type Utility } from "@baanbill/core";
import { api, compressImage, fileDate, todayISO } from "../api";
import { Icon } from "../components/Icon";
import { BackButton, BigButton, ErrorBox, IconBox, Loading, Odometer, Pill, useAsync, useToast } from "../components/ui";
import { useSession } from "../session";

const META: Record<Utility, { label: string; unit: string; decimals: number; color: string; soft: string; icon: "zap" | "droplet" }> = {
  electric: { label: "ไฟย่อย", unit: "kWh", decimals: 1, color: "var(--primary)", soft: "var(--primary-soft)", icon: "zap" },
  water: { label: "น้ำย่อย", unit: "ลบ.ม.", decimals: 3, color: "var(--secondary)", soft: "var(--secondary-soft)", icon: "droplet" },
};

interface Draft {
  reading: Reading;
  previewUrl: string | null;
  value: string;
  readDate: string;
}

/** หน้า 2 + 3 + 4 + 12 · ถ่าย/อัปโหลดมิเตอร์ย่อย → AI อ่านเลข → ยืนยัน */
export function CapturePage() {
  const { me } = useSession();
  const nav = useNavigate();
  const toast = useToast();
  const rounds = useAsync(() => api.openRounds(), []);
  const [utility, setUtility] = useState<Utility>("electric");
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const camRef = useRef<HTMLInputElement>(null);
  const upRef = useRef<HTMLInputElement>(null);
  const isTenant = me?.role === "tenant";

  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    setError(null);
    const out: Draft[] = [];
    for (const [i, file] of [...files].entries()) {
      setBusy(`กำลังอ่านเลขจากรูป ${i + 1}/${files.length}…`);
      try {
        const blob = await compressImage(file);
        const form = new FormData();
        form.set("utility", utility);
        form.set("month", rounds.data?.[utility].month ?? "");
        form.set("readDate", fileDate(file));
        form.set("photo", new File([blob], "meter.jpg", { type: blob.type || file.type }));
        const reading = await api.uploadReading(form);
        out.push({ reading, previewUrl: URL.createObjectURL(blob), value: reading.aiValue != null ? String(reading.aiValue) : "", readDate: reading.readDate ?? todayISO() });
      } catch (e) {
        setError(e);
      }
    }
    setBusy(null);
    setDrafts(out);
  };

  if (rounds.loading) return <Loading />;
  const round = rounds.data?.[utility];

  if (drafts.length) {
    return (
      <ConfirmReading
        draft={drafts[0]}
        prev={round?.prevSub ?? null}
        isTenant={isTenant}
        onChange={(d) => setDrafts([d, ...drafts.slice(1)])}
        onRetake={() => setDrafts(drafts.slice(1))}
        onDone={(status) => {
          toast(status === "approved" ? "บันทึกเลขแล้ว" : "ส่งให้เจ้าของตรวจแล้ว");
          const rest = drafts.slice(1);
          setDrafts(rest);
          if (!rest.length) nav(status === "approved" ? `/bills` : "/");
        }}
      />
    );
  }

  return (
    <div className="page">
      <div className="row">
        <BackButton />
        <span className="role-chip" style={{ background: "var(--surface-alt)" }}><Icon name="user" size={14} /> ใครถ่ายก็ได้</span>
        <span className="grow" />
        {round && <Pill tone="info">รอบบิล {monthLabel(round.month)}</Pill>}
      </div>
      <h1 className="h1" style={{ fontSize: 30 }}>ถ่ายมิเตอร์ย่อย</h1>

      <div className="card dark stack">
        <span className="small" style={{ opacity: 0.8 }}>คิดแบบนี้ทุกเดือน</span>
        <div className="cols-3" style={{ alignItems: "stretch" }}>
          {[
            ["receipt", "มิเตอร์หลัก", "จากบิล", "var(--dark-2)", "#fff"],
            ["camera", "มิเตอร์ย่อย", "ถ่ายเอง = เจ้าของ", "var(--tertiary)", "var(--ink)"],
            ["home", "ลูกบ้าน", "หลัก − ย่อย", "var(--primary)", "#fff"],
          ].map(([ic, l, s, bg, fg]) => (
            <div key={l} style={{ background: bg, color: fg, borderRadius: 16, padding: "10px 8px", textAlign: "center" }} className="stack">
              <span style={{ margin: "0 auto" }}><Icon name={ic as "home"} size={18} /></span>
              <b className="small">{l}</b>
              <span className="xs">{s}</span>
            </div>
          ))}
        </div>
      </div>

      <h2 className="h3">เลือกมิเตอร์ย่อยที่จะถ่าย</h2>
      <div className="cols-2">
        {(["electric", "water"] as Utility[]).map((u) => {
          const m = META[u];
          const r = rounds.data?.[u];
          const sel = utility === u;
          return (
            <button key={u} className="card stack" onClick={() => setUtility(u)} aria-pressed={sel}
              style={{ textAlign: "left", background: m.soft, border: `${sel ? 2.5 : 1}px solid ${sel ? m.color : "transparent"}`, gap: 4 }}>
              <div className="row between">
                <IconBox name={m.icon} bg={m.color} color="#fff" />
                {sel && <Icon name="check" color={m.color} />}
              </div>
              <span className="h2">{m.label}</span>
              <span className="small">ครั้งก่อน <b className="num">{units(r?.prevSub ?? null)}</b></span>
              <span className="xs muted">{thaiDate(r?.prevSubDate)}</span>
            </button>
          );
        })}
      </div>

      <Link to="/bill-upload" className="card alt row" style={{ textDecoration: "none", color: "inherit" }}>
        <Icon name="receipt" size={22} />
        <div className="stack grow" style={{ gap: 2 }}>
          <span className="small" style={{ fontWeight: 600 }}>มิเตอร์หลัก · ได้จากบิล → อัปโหลดรูปบิล</span>
          <span className="xs muted">บิล PEA (อ่านราววันที่ 22) · บิล กปภ. (อ่านราววันที่ 1) · AI อ่านค่าให้</span>
        </div>
        <Icon name="chevronRight" />
      </Link>

      {isTenant && (
        <div className="card soft-tertiary row top small">
          <Icon name="alert" size={18} />
          รูปที่ลูกบ้านถ่ายจะส่งให้เจ้าของตรวจก่อนคำนวณบิล
        </div>
      )}
      <ErrorBox error={error} />
      {busy ? (
        <div className="card row"><div className="spinner" /> {busy}</div>
      ) : (
        <>
          <BigButton label={`ถ่าย${META[utility].label}`} sub="ถ่ายตรง ๆ ให้เห็นเลขทั้งแถว รวมลูกล้อสีแดง" icon="camera" onClick={() => camRef.current?.click()} />
          <BigButton label="อัปโหลดรูปจากเครื่อง" sub="เลือกได้หลายรูป · JPG PNG HEIC" tone="light" icon="image" onClick={() => upRef.current?.click()} />
        </>
      )}
      <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => upload(e.target.files)} />
      <input ref={upRef} type="file" accept="image/*" multiple hidden onChange={(e) => upload(e.target.files)} />
    </div>
  );
}

/** หน้า 4 · อ่านได้แบบนี้ ถูกไหม? */
function ConfirmReading(props: { draft: Draft; prev: number | null; isTenant: boolean; onChange: (d: Draft) => void; onRetake: () => void; onDone: (status: string) => void }) {
  const { draft, prev } = props;
  const m = META[draft.reading.utility];
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const value = draft.value.trim() === "" ? null : Number(draft.value);
  const used = value != null && prev != null ? (draft.reading.utility === "electric" ? Math.round(value - prev) : r3(value - prev)) : null;
  const decreasing = value != null && prev != null && value < prev;
  return (
    <div className="page">
      <div className="row">
        <button className="icon-btn" onClick={props.onRetake} aria-label="ถ่ายใหม่"><Icon name="chevronLeft" /></button>
        <span className="muted grow">ถ่ายใหม่</span>
        <Pill tone="info">ขั้น 2/2</Pill>
      </div>
      <h1 className="h1" style={{ fontSize: 30 }}>อ่านได้แบบนี้<br />ถูกไหม?</h1>
      <div className="card alt row">
        {draft.previewUrl ? <img src={draft.previewUrl} alt="รูปมิเตอร์" className="photo-thumb" /> : <span className="photo-thumb"><Icon name="image" /></span>}
        <div className="stack grow" style={{ gap: 6 }}>
          <span className="xs" style={{ color: m.color, fontWeight: 600 }}>{m.label} · {thaiDate(draft.readDate)}</span>
          <Odometer value={value} decimals={m.decimals} small />
          <span className="xs muted">{draft.reading.aiNote ?? (draft.reading.aiValue != null ? `AI ความมั่นใจ: ${draft.reading.aiConfidence ?? "–"}` : "")}</span>
        </div>
      </div>
      <div className="field">
        <label htmlFor="value">เลขมิเตอร์ ({m.unit}) — แก้ได้ถ้า AI อ่านผิด</label>
        <input id="value" className="input" inputMode="decimal" value={draft.value} onChange={(e) => props.onChange({ ...draft, value: e.target.value })} />
      </div>
      <div className="field">
        <label htmlFor="readDate">วันที่ถ่าย</label>
        <input id="readDate" className="input" type="date" value={draft.readDate} onChange={(e) => props.onChange({ ...draft, readDate: e.target.value })} />
      </div>
      <div className="card dark stack">
        <div className="cols-3">
          {[
            [units(value), "ครั้งนี้", "#fff"],
            [units(prev), "ครั้งก่อน", "#fff"],
            [units(used), "ใช้ไป", "var(--primary)"],
          ].map(([v, l, c]) => (
            <div key={l} className="stack" style={{ gap: 0 }}>
              <span className="num h2" style={{ color: c }}>{v}</span>
              <span className="xs" style={{ opacity: 0.75 }}>{l}</span>
            </div>
          ))}
        </div>
        {decreasing && <span className="small" style={{ color: "var(--tertiary)" }}>เลขน้อยกว่าครั้งก่อน ตรวจอีกครั้ง</span>}
      </div>
      {draft.reading.aiConfidence === "low" && (
        <div className="card soft-tertiary row top small"><Icon name="alert" size={18} /> AI ไม่ค่อยมั่นใจ ตรวจตัวเลขกับรูปอีกครั้ง</div>
      )}
      <ErrorBox error={error} />
      <BigButton
        label={props.isTenant ? "ส่งให้เจ้าของตรวจ" : "ยืนยันเลขนี้"}
        sub={props.isTenant ? "เจ้าของอนุมัติแล้วจึงคำนวณบิล" : "บันทึกลงรอบบิล"}
        disabled={busy || value == null || !Number.isFinite(value) || decreasing}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            const r = await api.confirmReading(draft.reading.id, value!, draft.readDate);
            props.onDone(r.status);
          } catch (e) {
            setError(e);
          } finally {
            setBusy(false);
          }
        }}
      />
      <BigButton label="ถ่ายใหม่" tone="light" icon="camera" onClick={props.onRetake} />
    </div>
  );
}
