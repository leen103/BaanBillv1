import { useMemo, useState } from "react";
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
  if (p.status === "partial") return <Pill tone="warn">ได้รับ {baht(p.amountReceived)} · ค้าง {baht(r2(p.amountDue - (p.amountReceived ?? 0)))}</Pill>;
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
        <Link className={`btn ${isT ? "success" : ""}`} to={`/bills?month=${m.month}&tab=${who}`}>
          {isT ? <><Icon name="check" size={16} /> ยืนยันรับเงิน</> : "ดูรายละเอียด"}
        </Link>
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
      {isT && m.payment && m.payment.status !== "unpaid" && (
        <button className="btn ghost" onClick={async () => { await api.undoPayment(m.month); months.reload(); toast("ยกเลิกการยืนยันแล้ว"); }}>
          ยกเลิกการยืนยันรับเงิน
        </button>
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

      <CopySheet open={copyOpen} onClose={() => setCopyOpen(false)} m={m} initial={tab} />
      <PaymentSheet open={payOpen} onClose={() => setPayOpen(false)} m={m} onDone={() => { setPayOpen(false); months.reload(); toast("ยืนยันรับเงินแล้ว · ประวัติลูกบ้านขึ้นว่าจ่ายแล้ว"); }} />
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
  const text = kind === "tenant" ? tenantMessage(opts) : kind === "owner" ? ownerMessage(opts) : baht(m.tenantTotal).replace(/,/g, "");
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
      <div className="preview-box">{text}</div>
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

/** หน้า 17 · ยืนยันรับเงิน */
function PaymentSheet({ open, onClose, m, onDone }: { open: boolean; onClose: () => void; m: OwnerMonth; onDone: () => void }) {
  const [amount, setAmount] = useState(String(m.tenantTotal ?? ""));
  const [date, setDate] = useState(todayISO());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const due = m.tenantTotal ?? 0;
  const a = Number(amount);
  return (
    <Sheet open={open} onClose={onClose} label="ยืนยันรับเงิน">
      <div className="row">
        <span style={{ width: 44, height: 44, borderRadius: 22, background: "var(--success-soft)", display: "grid", placeItems: "center" }}><Icon name="check" color="var(--success)" /></span>
        <div className="grow">
          <div className="h2">ยืนยันว่าได้รับเงินแล้ว</div>
          <div className="small muted">ลูกบ้าน · รอบ {monthLabel(m.month)}</div>
        </div>
      </div>
      <div className="card alt">
        <div className="small muted">ยอดที่ต้องได้รับ</div>
        <div className="num" style={{ fontSize: 30, fontWeight: 700 }}>{baht(due)} บาท</div>
      </div>
      <div className="field">
        <label htmlFor="pay-amount">ยอดที่ได้รับจริง</label>
        <input id="pay-amount" className="input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
        {Number.isFinite(a) && a > 0 && a + 0.005 < due && <span className="hint">โอนไม่ครบ · ค้างอีก {baht(r2(due - a))} บาท</span>}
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
        label="ยืนยันรับเงินแล้ว"
        sub='ประวัติลูกบ้านจะขึ้นว่า "จ่ายแล้ว"'
        tone="success"
        icon="check"
        disabled={busy || !(a >= 0)}
        onClick={async () => {
          setBusy(true);
          try {
            await api.confirmPayment(m.month, a, date);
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
