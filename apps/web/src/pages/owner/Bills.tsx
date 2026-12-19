import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { baht, monthLabel, ownerMessage, r2, tenantMessage, thaiDate, type OwnerMonth } from "@baanbill/core";
import { api, copyText, todayISO } from "../../api";
import { splitToSection } from "../../components/BillCards";
import { BillPhotoButton } from "../../components/BillPhoto";
import { Icon } from "../../components/Icon";
import { BigButton, Blob, ErrorBox, Loading, Pill, RoleChip, Sheet, Toggle, useAsync, useToast } from "../../components/ui";
import { latestMonth, okSplit } from "./OwnerHome";

function paymentPill(m: OwnerMonth) {
  const p = m.payment;
  if (!p) return <Pill tone="info">รอข้อมูล</Pill>;
  if (p.status === "paid") return <Pill tone="ok">ได้รับแล้ว {thaiDate(p.receivedDate)}</Pill>;
  if (p.status === "partial") {
    const pend = (["electric", "water"] as const).filter((u) => p.parts[u] && p.parts[u]!.status !== "paid").map((u) => (u === "electric" ? "ค่าไฟ" : "ค่าน้ำ"));
    return <Pill tone="warn">ได้รับบางส่วน · ค้าง{pend.join(" + ")} {baht(r2(p.amountDue - (p.amountReceived ?? 0)))}</Pill>;
  }
  return <Pill tone="info">รอรับเงิน</Pill>;
}

/** การ์ดสั้นบนหน้าหลัก (iPad คอลัมน์ขวา) */
export function BillQuickCard({ m, who }: { m: OwnerMonth; who: "owner" | "tenant" }) {
  const toast = useToast();
  const e = okSplit(m.electric.split);
  const w = okSplit(m.water.split);
  const total = who === "tenant" ? m.tenantTotal : m.ownerTotal;
  const isT = who === "tenant";
  return (
    <div className={`card stack ${isT ? "dark" : ""}`} style={{ gap: 6 }}>
      <div className="row">
        <span className="grow small" style={{ fontWeight: 600, color: isT ? "var(--primary)" : "var(--muted)" }}>{isT ? "บิลลูกบ้าน" : "บิลเจ้าของ"}</span>
        {isT ? paymentPill(m) : <Pill tone="ok">ส่วนของเรา</Pill>}
      </div>
      <span className="num" style={{ fontSize: 30, fontWeight: 700, color: isT ? "var(--primary)" : undefined }}>{baht(total)}</span>
      <span className="xs" style={{ opacity: 0.8 }}>
        ไฟ {baht(isT ? e?.tenant.total : e?.owner.total)} · น้ำ {baht(isT ? w?.tenant.total : w?.owner.total)}
      </span>
      <div className="cols-2">
        <button className={`btn ${isT ? "on-dark2" : ""}`} onClick={async () => (await copyText(baht(total).replace(/,/g, ""))) && toast(`คัดลอก ${baht(total)} แล้ว`)}>
          <Icon name="copy" size={16} /> คัดลอกยอด
        </button>
        {isT && m.payment?.status === "paid" ? (
          // รับครบแล้ว → ไม่ให้กดยืนยันซ้ำ · กดเพื่อไปแก้/ยกเลิกได้ถ้ากดผิด
          <Link className="btn on-dark2" to={`/bills?month=${m.month}&tab=${who}`} aria-label="รับเงินแล้ว แก้ไขได้">
            <Icon name="pencil" size={16} /> แก้ไขการรับเงิน
          </Link>
        ) : (
          <Link className={`btn ${isT ? "success" : ""}`} to={`/bills?month=${m.month}&tab=${who}`}>
            {isT ? <><Icon name="check" size={16} /> {m.payment?.status === "partial" ? "ยืนยันส่วนที่เหลือ" : "ยืนยันรับเงิน"}</> : "ดูรายละเอียด"}
          </Link>
        )}
      </div>
    </div>
  );
}

/** หน้า 10/11 · บิลเจ้าของ / บิลลูกบ้าน + หน้า 13 คัดลอกข้อความ + หน้า 17 ยืนยันรับเงิน */
export function OwnerBills() {
  const [params, setParams] = useSearchParams();
  const toast = useToast();
  const months = useAsync(() => api.ownerMonths(), []);
  const list = months.data ?? [];
  const m = useMemo(() => list.find((x) => x.month === params.get("month")) ?? latestMonth(list), [list, params]);
  const tab = (params.get("tab") as "tenant" | "owner") || "tenant";
  const [copyOpen, setCopyOpen] = useState(params.get("share") === "1");
  const [payOpen, setPayOpen] = useState(false);
  const [undoOpen, setUndoOpen] = useState(false);

  if (months.loading) return <Loading />;
  if (months.error) return <ErrorBox error={months.error} />;
  if (!m) return <div className="empty">ยังไม่มีบิล</div>;
  const e = okSplit(m.electric.split);
  const w = okSplit(m.water.split);
  const isT = tab === "tenant";
  const total = isT ? m.tenantTotal : m.ownerTotal;
  const setP = (k: string, v: string) => {
    const p = new URLSearchParams(params);
    p.set(k, v);
    p.delete("share");
    setParams(p, { replace: true });
  };

  return (
    <div className="page">
      <div className="row">
        <RoleChip role="owner" />
        <span className="grow" />
        {isT ? paymentPill(m) : <Pill tone="ok">บันทึกแล้ว</Pill>}
      </div>
      <div className="chips">
        {list.slice(-4).map((x) => (
          <button key={x.month} className={`chip ${x.month === m.month ? "on" : ""}`} onClick={() => setP("month", x.month)}>
            {monthLabel(x.month)}
          </button>
        ))}
      </div>
      <div className="seg" role="tablist">
        <button className={isT ? "on" : ""} onClick={() => setP("tab", "tenant")}>บิลลูกบ้าน</button>
        <button className={!isT ? "on" : ""} onClick={() => setP("tab", "owner")}>บิลเจ้าของ</button>
      </div>
      <div>
        <div className="muted small">{isT ? "ยอดที่ลูกบ้านต้องโอน" : "ส่วนที่เราจ่ายเอง"}</div>
        <h1 className="h1" style={{ fontSize: 28 }}>รอบบิล {monthLabel(m.month, true)}</h1>
      </div>
      <div className="card dark lg stack" style={{ gap: 2 }}>
        <Blob size={120} color={isT ? "var(--primary)" : "var(--tertiary)"} x="80%" y={-40} />
        <span className="small" style={{ opacity: 0.8 }}>
          {isT ? `รวมทั้งสิ้น${m.electric.period?.dueDate ? " · โอนภายใน " + thaiDate(m.electric.period.dueDate) : ""}` : "รวมทั้งสิ้น (ไม่ต้องโอน)"}
        </span>
        <span className="num" style={{ fontSize: 38, fontWeight: 700, color: isT ? "var(--primary)" : undefined }}>
          {baht(total)} <span className="small">บาท</span>
        </span>
      </div>
      {e && splitToSection(e, tab, m.electric.period?.ft ?? null)}
      {w && splitToSection(w, tab, null)}
      {!e && <EditHint label="ค่าไฟ" reason={m.electric.split && !m.electric.split.ok ? m.electric.split.reason : "ยังไม่มีบิล"} to={`/bill/electric/${m.month}`} />}
      {!w && <EditHint label="ค่าน้ำ" reason={m.water.split && !m.water.split.ok ? m.water.split.reason : "ยังไม่มีบิล"} to={`/bill/water/${m.month}`} />}
      <div className="cols-2">
        <button className="btn dark" onClick={async () => (await copyText(baht(total).replace(/,/g, ""))) && toast(`คัดลอก ${baht(total)} แล้ว`)}>
          <Icon name="copy" size={18} /> คัดลอกยอด
        </button>
        <button className="btn" onClick={() => setCopyOpen(true)}>
          <Icon name="copy" size={18} /> คัดลอกข้อความ
        </button>
      </div>
      {isT && m.payment && m.payment.status !== "paid" && (
        <BigButton label="ยืนยันว่าได้รับเงินแล้ว" sub="เช็คยอดใน LINE / แอปธนาคารก่อนกด" tone="success" icon="check" onClick={() => setPayOpen(true)} />
      )}
      {(m.bills?.electric || m.bills?.water) && (
        <div className="cols-2">
          <BillPhotoButton billId={m.bills?.electric} label="รูปบิลค่าไฟ" />
          <BillPhotoButton billId={m.bills?.water} label="รูปบิลค่าน้ำ" />
        </div>
      )}
      <Link className="btn" to={`/bill-upload?month=${m.month}`}><Icon name="camera" size={16} /> อัปโหลดรูปบิล</Link>
      <div className="cols-2">
        <Link className="btn" to={`/bill/electric/${m.month}`}><Icon name="pencil" size={16} /> แก้บิลค่าไฟ</Link>
        <Link className="btn" to={`/bill/water/${m.month}`}><Icon name="pencil" size={16} /> แก้บิลค่าน้ำ</Link>
      </div>
      {isT && m.payment && m.payment.status !== "unpaid" && (
        <div className="stack" style={{ alignItems: "center", gap: 6, marginTop: 8 }}>
          <span className="xs muted">กดยืนยันรับเงินผิด? ยกเลิกแล้วยืนยันใหม่ได้</span>
          <button className="btn danger" onClick={() => setUndoOpen(true)}><Icon name="x" size={16} /> ยกเลิกการยืนยันรับเงิน</button>
        </div>
      )}

      <UndoSheet key={`undo-${m.month}-${undoOpen}`} open={undoOpen} onClose={() => setUndoOpen(false)} m={m}
        onDone={(n) => { setUndoOpen(false); months.reload(); toast(`ยกเลิกการยืนยัน${n}แล้ว`); }} />
      <CopySheet open={copyOpen} onClose={() => setCopyOpen(false)} m={m} initial={tab} />
      <PaymentSheet key={`${m.month}-${payOpen}`} open={payOpen} onClose={() => setPayOpen(false)} m={m} onDone={() => { setPayOpen(false); months.reload(); toast("ยืนยันรับเงินแล้ว · ประวัติลูกบ้านขึ้นว่าจ่ายแล้ว"); }} />
    </div>
  );
}

function EditHint({ label, reason, to }: { label: string; reason: string; to: string }) {
  return (
    <Link to={to} className="card soft-tertiary row" style={{ textDecoration: "none", color: "inherit" }}>
      <Icon name="alert" />
      <span className="grow small"><b>{label}:</b> {reason}</span>
      <Icon name="chevronRight" />
    </Link>
  );
}

/** หน้า 13 · คัดลอกข้อความ */
function CopySheet({ open, onClose, m, initial }: { open: boolean; onClose: () => void; m: OwnerMonth; initial: "tenant" | "owner" }) {
  const toast = useToast();
  const [kind, setKind] = useState<"tenant" | "owner" | "amount">(initial);
  const [details, setDetails] = useState(true);
  const [link, setLink] = useState(true);
  const e = okSplit(m.electric.split);
  const w = okSplit(m.water.split);
  const opts = { month: m.month, electric: e, water: w, details, link: link ? `${location.origin}/` : null, dueDate: m.electric.period?.dueDate ?? null };
  const generated = kind === "tenant" ? tenantMessage(opts) : kind === "owner" ? ownerMessage(opts) : baht(m.tenantTotal).replace(/,/g, "");
  // แก้ข้อความเองได้ · เปลี่ยนตัวเลือก = สร้างข้อความใหม่
  const [text, setText] = useState(generated);
  useEffect(() => setText(generated), [generated]);
  const edited = text !== generated;
  return (
    <Sheet open={open} onClose={onClose} label="คัดลอกข้อความ">
      <div className="row">
        <h2 className="h2 grow">คัดลอกข้อความ</h2>
        <button className="icon-btn" onClick={onClose} aria-label="ปิด"><Icon name="x" /></button>
      </div>
      <div className="chips">
        {([["tenant", "ถึงลูกบ้าน"], ["owner", "จดเอง (เจ้าของ)"], ["amount", "ยอดอย่างเดียว"]] as const).map(([k, l]) => (
          <button key={k} className={`chip ${kind === k ? "on" : ""}`} onClick={() => setKind(k)}>{l}</button>
        ))}
      </div>
      <textarea className="preview-box" aria-label="ข้อความที่จะคัดลอก (แก้ได้)" value={text} onChange={(ev) => setText(ev.target.value)}
        rows={Math.min(14, text.split("\n").length + 2)} style={{ width: "100%", resize: "vertical", font: "inherit", border: "1.5px dashed var(--line)" }} />
      <div className="row xs muted">
        <Icon name="pencil" size={14} /> <span className="grow">แตะที่ข้อความเพื่อแก้หรือพิมพ์เพิ่มได้</span>
        {edited && <button className="btn ghost" style={{ minHeight: 32, padding: "0 12px" }} onClick={() => setText(generated)}>คืนค่าเดิม</button>}
      </div>
      {kind === "tenant" && (
        <>
          <div className="row"><span className="grow">แนบวิธีคิดทุกบรรทัด</span><Toggle on={details} onChange={setDetails} label="แนบวิธีคิด" /></div>
          <div className="row"><span className="grow">แนบลิงก์เว็บแอป</span><Toggle on={link} onChange={setLink} label="แนบลิงก์" /></div>
        </>
      )}
      <BigButton label="คัดลอก" sub="วางใน LINE หรือโน้ตได้ทันที" onClick={async () => { if (await copyText(text)) { toast("คัดลอกแล้ว วางได้เลย"); onClose(); } }} />
    </Sheet>
  );
}

/** ยกเลิกการยืนยันรับเงิน · ติ๊กเลือกค่าไฟ / ค่าน้ำ */
function UndoSheet({ open, onClose, m, onDone }: { open: boolean; onClose: () => void; m: OwnerMonth; onDone: (names: string) => void }) {
  const parts = m.payment?.parts ?? { electric: null, water: null };
  const items = (["electric", "water"] as const)
    .filter((u) => parts[u] && parts[u]!.status !== "unpaid")
    .map((u) => ({ u, p: parts[u]!, label: u === "electric" ? "ค่าไฟ" : "ค่าน้ำ", icon: u === "electric" ? ("zap" as const) : ("droplet" as const) }));
  const [checked, setChecked] = useState<Record<string, boolean>>(() => (items.length === 1 ? { [items[0].u]: true } : {}));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const picked = items.filter((x) => checked[x.u]);
  return (
    <Sheet open={open} onClose={onClose} label="ยกเลิกการยืนยันรับเงิน">
      <div className="row">
        <span style={{ width: 44, height: 44, borderRadius: 22, background: "#fee2e2", display: "grid", placeItems: "center" }}><Icon name="x" color="var(--error)" /></span>
        <div className="grow">
          <div className="h2">ยกเลิกการยืนยันรับเงิน</div>
          <div className="small muted">รอบ {monthLabel(m.month)} · ติ๊กรายการที่กดยืนยันผิด</div>
        </div>
      </div>
      <div className="stack" style={{ gap: 10 }}>
        {items.map(({ u, p, label, icon }) => {
          const on = !!checked[u];
          return (
            <label key={u} className="card row" style={{ cursor: "pointer", border: `1.5px solid ${on ? "var(--error)" : "var(--line)"}` }}>
              <input type="checkbox" checked={on} onChange={(e) => setChecked({ ...checked, [u]: e.target.checked })} style={{ width: 22, height: 22, accentColor: "var(--error)" }} />
              <Icon name={icon} size={18} color={u === "electric" ? "var(--primary)" : "var(--secondary)"} />
              <b className="grow">{label}</b>
              <span className="small muted">ได้รับ {baht(p.received ?? 0)} · {thaiDate(p.receivedDate)}</span>
            </label>
          );
        })}
      </div>
      <ErrorBox error={error} />
      <button className="btn danger block" style={{ minHeight: 52 }} disabled={busy || !picked.length}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            for (const x of picked) await api.undoPayment(m.month, x.u);
            onDone(picked.map((x) => x.label).join(" + "));
          } catch (e) {
            setError(e);
          } finally {
            setBusy(false);
          }
        }}>
        {picked.length ? `ยกเลิกการยืนยัน ${picked.map((x) => x.label).join(" + ")}` : "ติ๊กรายการที่จะยกเลิก"}
      </button>
      <button className="btn ghost block" onClick={onClose}>ไม่ยกเลิก</button>
    </Sheet>
  );
}

/** หน้า 17 · ยืนยันรับเงิน */
function PaymentSheet({ open, onClose, m, onDone }: { open: boolean; onClose: () => void; m: OwnerMonth; onDone: () => void }) {
  const parts = m.payment?.parts ?? { electric: null, water: null };
  const items = (["electric", "water"] as const)
    .map((u) => ({ u, p: parts[u], label: u === "electric" ? "ค่าไฟ" : "ค่าน้ำ", icon: u === "electric" ? ("zap" as const) : ("droplet" as const) }))
    .filter((x) => x.p != null);
  const unpaid = items.filter((x) => x.p!.status !== "paid");
  const [checked, setChecked] = useState<Record<string, boolean>>(() => Object.fromEntries(unpaid.map((x) => [x.u, true])));
  const [amounts, setAmounts] = useState<Record<string, string>>(() => Object.fromEntries(unpaid.map((x) => [x.u, String(r2(x.p!.due - (x.p!.received ?? 0)))])));
  const [date, setDate] = useState(todayISO());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const picked = unpaid.filter((x) => checked[x.u]);
  const sum = r2(picked.reduce((a, x) => a + (Number(amounts[x.u]) || 0), 0));
  const valid = picked.length > 0 && picked.every((x) => Number(amounts[x.u]) >= 0);
  return (
    <Sheet open={open} onClose={onClose} label="ยืนยันรับเงิน">
      <div className="row">
        <span style={{ width: 44, height: 44, borderRadius: 22, background: "var(--success-soft)", display: "grid", placeItems: "center" }}><Icon name="check" color="var(--success)" /></span>
        <div className="grow">
          <div className="h2">ยืนยันว่าได้รับเงินแล้ว</div>
          <div className="small muted">ลูกบ้าน · รอบ {monthLabel(m.month)} · ติ๊กเฉพาะรายการที่โอนมาแล้ว</div>
        </div>
      </div>
      <div className="stack" style={{ gap: 10 }}>
        {items.map(({ u, p, label, icon }) => {
          const done = p!.status === "paid";
          const on = !done && !!checked[u];
          const a = Number(amounts[u]);
          const left = r2(p!.due - (p!.received ?? 0));
          return (
            <div key={u} className={`card ${on ? "" : "alt"} stack`} style={{ gap: 8, border: `1.5px solid ${on ? "var(--success)" : "var(--line)"}` }}>
              <label className="row" style={{ cursor: done ? "default" : "pointer" }}>
                <input type="checkbox" checked={done || on} disabled={done} onChange={(e) => setChecked({ ...checked, [u]: e.target.checked })}
                  style={{ width: 22, height: 22, accentColor: "var(--success)" }} />
                <Icon name={icon} size={18} color={u === "electric" ? "var(--primary)" : "var(--secondary)"} />
                <b className="grow">{label}</b>
                {done ? <Pill tone="ok">ได้รับแล้ว {thaiDate(p!.receivedDate)}</Pill> : <span className="num">{baht(left)} บาท</span>}
              </label>
              {on && (
                <div className="field">
                  <label htmlFor={`pay-${u}`}>ยอดที่ได้รับจริง ({label})</label>
                  <input id={`pay-${u}`} className="input" inputMode="decimal" value={amounts[u] ?? ""} onChange={(e) => setAmounts({ ...amounts, [u]: e.target.value })} />
                  {Number.isFinite(a) && a > 0 && a + 0.005 < left && <span className="hint">โอนไม่ครบ · ค้างอีก {baht(r2(left - a))} บาท</span>}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="card alt row">
        <span className="grow small muted">รวมที่ยืนยันครั้งนี้</span>
        <span className="num h2">{baht(sum)} บาท</span>
      </div>
      <div className="field">
        <label htmlFor="pay-date">วันที่ได้รับ</label>
        <input id="pay-date" className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </div>
      <div className="card soft-tertiary row top small">
        <Icon name="alert" size={18} />
        เช็คชื่อผู้โอนและยอดใน LINE หรือแอปธนาคารให้ตรงก่อนกด · กดผิดยกเลิกได้
      </div>
      <ErrorBox error={error} />
      <BigButton
        label={picked.length === 2 ? "ยืนยันรับเงิน ค่าไฟ + ค่าน้ำ" : picked.length === 1 ? `ยืนยันรับเงิน${picked[0].label}` : "ติ๊กรายการที่ได้รับเงิน"}
        sub='ประวัติลูกบ้านจะขึ้นว่า "จ่ายแล้ว" เฉพาะรายการที่ติ๊ก'
        tone="success"
        icon="check"
        disabled={busy || !valid}
        onClick={async () => {
          setBusy(true);
          try {
            for (const x of picked) {
              const prev = x.p!.received ?? 0;
              await api.confirmPayment(m.month, r2(prev + Number(amounts[x.u])), date, x.u);
            }
            onDone();
          } catch (e) {
            setError(e);
          } finally {
            setBusy(false);
          }
        }}
      />
    </Sheet>
  );
}
