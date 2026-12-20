import { useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { baht, monthLabel, thaiDate, type RentSlip } from "@baanbill/core";
import { api, compressImage } from "../../api";
import { Icon, type IconName } from "../../components/Icon";
import { BackButton, BigButton, ErrorBox, useToast } from "../../components/ui";

const ICON: Record<string, IconName> = { amount: "shield", receiver: "user", date: "calendar" };

/** แนบสลิป → AI เช็คยอด / ผู้รับ / วันที่ → ส่งให้เจ้าของยืนยัน (ไม่มี API ธนาคาร เจ้าของยังเป็นคนกดยืนยัน) */
export function SlipPage() {
  const [params] = useSearchParams();
  const month = params.get("month") ?? "";
  const houses = (params.get("houses") ?? "").split(",").filter(Boolean);
  const nav = useNavigate();
  const toast = useToast();
  const pick = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [res, setRes] = useState<{ slip: RentSlip; expected: number; preview: string } | null>(null);

  const upload = async (files: FileList | null) => {
    const f = files?.[0];
    if (!f) return;
    setErr(null);
    setBusy("AI กำลังอ่านสลิป…");
    try {
      if (res) await api.deleteSlip(res.slip.id).catch(() => undefined);
      const blob = await compressImage(f, 1600);
      const fd = new FormData();
      fd.set("houses", houses.join(","));
      fd.set("photo", new File([blob], "slip.jpg", { type: blob.type || f.type }));
      const r = await api.uploadSlip(month, fd);
      setRes({ ...r, preview: URL.createObjectURL(blob) });
    } catch (e) {
      setRes(null);
      setErr(e);
    } finally {
      setBusy(null);
      if (pick.current) pick.current.value = "";
    }
  };
  const submit = async () => {
    if (!res) return;
    setBusy("กำลังส่ง…");
    try {
      await api.submitSlip(res.slip.id);
      toast("ส่งสลิปให้เจ้าของแล้ว");
      nav(`/rent?month=${month}`, { replace: true });
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(null);
    }
  };

  const bad = res?.slip.checks.some((c) => c.ok === false);
  return (
    <div className="page">
      <div className="row">
        <BackButton to={`/rent?month=${month}`} />
        <span className="small muted">บิลค่าเช่า {monthLabel(month)}</span>
      </div>
      <h1 className="h1">{!res ? "แนบสลิปโอนเงิน" : bad ? "สลิปนี้มีจุดที่ต้องเช็ค" : "ตรวจสลิปแล้ว"}</h1>
      <ErrorBox error={err} />
      {!res && (
        <>
          <div className="card alt small row"><Icon name="home" size={18} /> สลิปนี้ = {houses.join(" + ") || "–"}</div>
          {busy ? <div className="card row"><div className="spinner" /> {busy}</div> : (
            <BigButton label="เลือกรูปสลิปจากอัลบั้ม" sub="ภาพสลิปจากแอปธนาคาร (e-slip)" icon="image" onClick={() => pick.current?.click()} />
          )}
        </>
      )}
      {res && (
        <>
          <div className="card alt row top" style={{ gap: 14 }}>
            <img src={res.preview} alt="รูปสลิป" className="slip-thumb" />
            <div className="stack" style={{ gap: 4 }}>
              <span className="xs" style={{ color: "var(--secondary)", fontWeight: 600 }}>✦ AI อ่านจากสลิป</span>
              <span className="num" style={{ fontSize: 26, fontWeight: 700 }}>{res.slip.amount != null ? `${baht(res.slip.amount)} บาท` : "อ่านยอดไม่ออก"}</span>
              <span className="small muted">{thaiDate(res.slip.transferDate)}{res.slip.transferTime ? ` · ${res.slip.transferTime} น.` : ""}</span>
            </div>
          </div>
          <div className="card stack checks">
            {res.slip.checks.map((c) => (
              <div key={c.key} className="row">
                <span className={`chk ${c.ok === true ? "ok" : c.ok === false ? "bad" : "unk"}`}><Icon name={c.ok === false ? "x" : c.ok === true ? "check" : "info"} size={16} strokeWidth={3} /></span>
                <div className="grow">
                  <div className="xs muted">{c.label}</div>
                  <b className="small" style={{ color: c.ok === false ? "var(--error)" : undefined }}>{c.detail}</b>
                </div>
                <Icon name={ICON[c.key] ?? "info"} size={18} color="var(--muted)" />
              </div>
            ))}
          </div>
          <div className="card alt xs row"><Icon name="home" size={16} />
            {bad ? "ยังส่งได้ · เจ้าของจะเห็นคำเตือนนี้ก่อนกดยืนยัน" : `ระบบเลือกหลังให้ตามยอด · สลิปนี้ = ${res.slip.houses.join(" + ")}`}
          </div>
          {busy ? <div className="card row"><div className="spinner" /> {busy}</div> : (
            <>
              <button className="btn primary block big" onClick={submit}><Icon name="upload" size={18} /> {bad ? "ส่งพร้อมคำเตือนให้เจ้าของ" : "ส่งสลิปให้เจ้าของยืนยัน"}</button>
              <button className="btn block big" onClick={() => pick.current?.click()}>เลือกสลิปใหม่</button>
            </>
          )}
        </>
      )}
      <input ref={pick} type="file" accept="image/*" hidden onChange={(e) => upload(e.target.files)} />
    </div>
  );
}
