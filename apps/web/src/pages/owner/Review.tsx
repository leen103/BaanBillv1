import { useEffect, useState } from "react";
import { baht, monthLabel, r3, thaiDate, units, type Bill, type Reading } from "@baanbill/core";
import { useBillPhoto } from "../../components/BillPhoto";
import { api } from "../../api";
import { Icon } from "../../components/Icon";
import { BackButton, BigButton, ErrorBox, Loading, Odometer, Pill, useAsync, useToast } from "../../components/ui";

/** หน้า 18 · ตรวจรูปจากลูกบ้าน */
export function ReviewPage() {
  const list = useAsync(() => api.readings("pending"), []);
  const bills = useAsync(() => api.bills({ status: "pending" }), []);
  if (list.loading || bills.loading) return <Loading />;
  const n = (list.data?.length ?? 0) + (bills.data?.length ?? 0);
  return (
    <div className="page">
      <div className="row">
        <BackButton to="/" />
        <span className="grow" />
        <Pill tone="warn">รอคุณตรวจ {n}</Pill>
      </div>
      <h1 className="h1" style={{ fontSize: 30 }}>ลูกบ้านส่งรูป<br />มาให้ตรวจ</h1>
      <ErrorBox error={list.error ?? bills.error} />
      {n === 0 && <div className="empty">ไม่มีรูปที่รอตรวจ</div>}
      {bills.data?.map((b) => <BillReviewCard key={b.id} b={b} onDone={bills.reload} />)}
      {list.data?.map((r) => <ReviewCard key={r.id} r={r} onDone={list.reload} />)}
    </div>
  );
}

function ReviewCard({ r, onDone }: { r: Reading; onDone: () => void }) {
  const toast = useToast();
  const [edit, setEdit] = useState(false);
  const [val, setVal] = useState(String(r.value ?? ""));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  useEffect(() => {
    if (!r.hasPhoto) return;
    let url: string | null = null;
    api.photoBlobUrl(r.id).then((u) => { url = u; setPhoto(u); }).catch(() => setPhoto(null));
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [r.id, r.hasPhoto]);
  const isE = r.utility === "electric";
  const used = r.value != null && r.prevValue != null ? (isE ? Math.round(r.value - r.prevValue) : r3(r.value - r.prevValue)) : null;
  const checks: [boolean, string][] = [
    [r.value != null && r.prevValue != null && r.value >= r.prevValue, `เลขไม่น้อยกว่าครั้งก่อน (${units(r.prevValue)})`],
    [r.aiValue == null || r.value === r.aiValue, r.aiValue == null ? "ไม่มีผลอ่านจาก AI" : `AI อ่านได้ ${units(r.aiValue)} ${r.value === r.aiValue ? "ตรงกับที่กรอก" : "ไม่ตรงกับที่กรอก"}`],
    [r.hasPhoto, r.hasPhoto ? "มีรูปเป็นหลักฐาน" : "ไม่มีรูป"],
  ];
  const act = async (action: "approve" | "edit" | "retake") => {
    setBusy(true);
    setError(null);
    try {
      await api.reviewReading(r.id, action, action === "edit" ? Number(val) : undefined);
      toast(action === "retake" ? "ขอให้ลูกบ้านถ่ายใหม่แล้ว" : "อนุมัติแล้ว · ใช้คำนวณบิล");
      onDone();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="stack">
      <div className="card alt row top">
        {r.hasPhoto && photo ? (
          <a href={photo} target="_blank" rel="noreferrer">
            <img src={photo} alt="รูปมิเตอร์จากลูกบ้าน" className="photo-thumb" style={{ width: 110, height: 110 }} />
          </a>
        ) : (
          <span className="photo-thumb"><Icon name="image" /></span>
        )}
        <div className="stack grow" style={{ gap: 6 }}>
          <span className="xs" style={{ fontWeight: 600, color: isE ? "var(--primary)" : "var(--secondary)" }}>{isE ? "ไฟย่อย" : "น้ำย่อย"} · รอบ {monthLabel(r.month)}</span>
          <Odometer value={r.value} decimals={isE ? 1 : 3} small />
          <span className="xs muted"><Icon name="home" size={12} /> ถ่ายโดยลูกบ้าน · {thaiDate(r.readDate)}</span>
          <span className="small">ใช้ไป <b className="num">{units(used)}</b> {isE ? "หน่วย" : "ลบ.ม."}</span>
        </div>
      </div>
      <div className="card stack" style={{ gap: 8 }}>
        <span className="small muted" style={{ fontWeight: 600 }}>ระบบตรวจให้อัตโนมัติ</span>
        {checks.map(([ok, t]) => (
          <div key={t} className="row small">
            <span style={{ width: 20, height: 20, borderRadius: 10, background: ok ? "var(--success-soft)" : "var(--error-soft)", display: "grid", placeItems: "center" }}>
              <Icon name={ok ? "check" : "x"} size={12} color={ok ? "var(--success)" : "var(--error)"} />
            </span>
            {t}
          </div>
        ))}
      </div>
      {edit && (
        <div className="field">
          <label htmlFor={`v-${r.id}`}>เลขที่ถูกต้อง</label>
          <input id={`v-${r.id}`} className="input" inputMode="decimal" value={val} onChange={(e) => setVal(e.target.value)} />
        </div>
      )}
      <ErrorBox error={error} />
      {edit ? (
        <BigButton label="บันทึกเลขที่แก้ แล้วอนุมัติ" onClick={() => act("edit")} disabled={busy || !Number.isFinite(Number(val))} />
      ) : (
        <BigButton label="อนุมัติเลขนี้" sub="ใช้คำนวณบิลรอบนี้" onClick={() => act("approve")} disabled={busy} />
      )}
      <div className="cols-2">
        <button className="btn" onClick={() => setEdit(!edit)} disabled={busy}>{edit ? "ยกเลิกแก้" : "แก้เลขเอง"}</button>
        <button className="btn" onClick={() => act("retake")} disabled={busy}>ขอให้ถ่ายใหม่</button>
      </div>
      <div className="divider" />
    </div>
  );
}

function BillReviewCard({ b, onDone }: { b: Bill; onDone: () => void }) {
  const toast = useToast();
  const photo = useBillPhoto(b.hasPhoto ? b.id : null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const isE = b.utility === "electric";
  const used = b.mainPrev != null && b.mainCur != null ? r3(b.mainCur - b.mainPrev) : null;
  const act = async (action: "approve" | "reject") => {
    setBusy(true);
    setError(null);
    try {
      await api.reviewBill(b.id, { action });
      toast(action === "approve" ? "อนุมัติบิลแล้ว · ใส่ลงรอบบิลแล้ว" : "ปฏิเสธรูปบิลแล้ว");
      onDone();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  const rows: [string, string][] = [
    ["มิเตอร์หลัก", `${units(b.mainPrev)} → ${units(b.mainCur)} (ใช้ ${units(used)} ${isE ? "หน่วย" : "ลบ.ม."})`],
    ["วันที่อ่าน", thaiDate(b.mainReadDate)],
    ...(isE ? ([["ค่า Ft", b.ft != null ? `${b.ft} บาท/หน่วย` : "–"]] as [string, string][]) : []),
    ["ยอดบิล", b.billTotal != null ? `${baht(b.billTotal)} บาท` : "–"],
    ["กำหนดชำระ", thaiDate(b.dueDate)],
  ];
  return (
    <div className="stack">
      <div className="card alt row top">
        {photo ? (
          <a href={photo} target="_blank" rel="noreferrer"><img src={photo} alt="รูปบิลจากลูกบ้าน" className="photo-thumb" style={{ width: 96, height: 128, objectFit: "cover" }} /></a>
        ) : (
          <span className="photo-thumb"><Icon name="receipt" /></span>
        )}
        <div className="stack grow" style={{ gap: 4 }}>
          <span className="xs" style={{ fontWeight: 600, color: isE ? "var(--primary)" : "var(--secondary)" }}>{isE ? "บิลค่าไฟ PEA" : "บิลค่าน้ำ กปภ."} · รอบ {monthLabel(b.month)}</span>
          {rows.map(([k, v]) => (
            <div key={k} className="row between small"><span className="muted">{k}</span><b className="num">{v}</b></div>
          ))}
          <span className="xs muted"><Icon name="home" size={12} /> ส่งโดยลูกบ้าน</span>
        </div>
      </div>
      {used != null && used < 0 && <div className="card soft-tertiary small">เลขครั้งนี้น้อยกว่าครั้งก่อน ตรวจกับรูปบิลก่อน</div>}
      <ErrorBox error={error} />
      <BigButton label="อนุมัติบิลนี้" sub="ใส่เลขมิเตอร์หลักและยอดลงรอบบิล" onClick={() => act("approve")} disabled={busy} />
      <div className="cols-2">
        <a className="btn" href={`/bill/${b.utility}/${b.month}`}>เปิดหน้ากรอกบิล</a>
        <button className="btn" onClick={() => act("reject")} disabled={busy}>ไม่ใช้รูปนี้</button>
      </div>
      <div className="divider" />
    </div>
  );
}
