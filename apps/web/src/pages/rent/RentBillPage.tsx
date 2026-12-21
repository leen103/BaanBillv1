import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { baht, monthLabel, rentMessage, thaiDate, type RentBill, type RentHouseBill, type RentSlip } from "@baanbill/core";
import { api, copyText, todayISO, type RentQr } from "../../api";
import { Icon } from "../../components/Icon";
import { Check, MonthStepper, QrSheet, RentPill, Stamp } from "../../components/Rent";
import { ErrorBox, Loading, Sheet, useAsync, useToast } from "../../components/ui";
import { useSession } from "../../session";

const short = (m: string) => monthLabel(m).split(" ")[0];

/** บิลค่าเช่า = ใบแจ้งหนี้ใบเดียวต่อเดือน (26/147 หักส่วนน้ำไฟของเจ้าของ · 26/148 เต็ม) */
export function RentBillPage() {
  const { me } = useSession();
  const owner = me?.role === "owner";
  const toast = useToast();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const month = params.get("month") ?? undefined;
  const [tick, setTick] = useState(0);
  const bill = useAsync(() => api.rent(month), [month, tick]);
  const b = bill.data;
  const reload = () => setTick((t) => t + 1);

  // ลูกบ้าน: ติ๊กหลังที่จะโอน (ค่าเริ่มต้น = ทุกหลังที่ยังไม่จ่ายและคิดยอดได้)
  const payable = useMemo(() => b?.houses.filter((h) => h.status === "unpaid" && h.net != null).map((h) => h.house) ?? [], [b]);
  const [sel, setSel] = useState<string[]>([]);
  useEffect(() => setSel(payable), [payable]);
  const selTotal = b ? b.houses.filter((h) => sel.includes(h.house)).reduce((a, h) => a + (h.net ?? 0), 0) : 0;

  const [qr, setQr] = useState<RentQr | null>(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [undo, setUndo] = useState(false);
  const [confirming, setConfirming] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);

  if (bill.loading && !b) return <Loading />;
  if (bill.error) return <ErrorBox error={bill.error} />;
  if (!b) return null;

  const openQr = async () => {
    setErr(null);
    try {
      setQr(await api.rentQr(b.month, sel));
      setQrOpen(true);
    } catch (e) {
      setErr(e);
    }
  };
  const confirm = (houses: string[]) => setConfirming(houses);
  const slipTo = `/rent/slip?month=${b.month}&houses=${encodeURIComponent(sel.join(","))}`;
  const paidAll = b.houses.every((h) => h.status === "paid");
  const unpaidLeft = b.houses.filter((h) => h.status !== "paid");
  const leftTotal = unpaidLeft.reduce<number | null>((a, h) => (a == null || h.net == null ? null : a + h.net), 0);

  return (
    <div className="page">
      <div className="row between">
        <div>
          <div className="small muted">{owner ? "บิล · เจ้าของ" : "บิลของฉัน"}</div>
          <h1 className="h1">บิลค่าเช่า</h1>
        </div>
        {owner && <Link className="btn" to="/rent/rates"><Icon name="pencil" size={16} /> แก้ค่าเช่า <Icon name="lock" size={14} /></Link>}
      </div>
      <MonthStepper month={b.month} months={b.months} onChange={(m) => setParams({ month: m })} />

      {b.paid > 0 && !paidAll && (
        <div className="stack" style={{ gap: 6 }}>
          <div className="small">จ่ายแล้ว <b className="num" style={{ color: "var(--success)", fontSize: 20 }}>{baht(b.paid)}</b> <span className="muted">/ {baht(b.total)}</span></div>
          <div className="progress"><span style={{ width: `${b.total ? Math.min(100, (b.paid / b.total) * 100) : 0}%` }} /></div>
        </div>
      )}

      <section className="receipt" aria-label={`ใบแจ้งค่าเช่า ${monthLabel(b.month, true)}`}>
        <div className="row between top">
          <div>
            <div className="xs muted" style={{ letterSpacing: 1, fontWeight: 600 }}>BAANBILL · ใบแจ้งค่าเช่า</div>
            <div className="h2">{monthLabel(b.month, true)}</div>
          </div>
          <RentPill b={b} />
        </div>
        <div className="xs muted">ครบกำหนด {thaiDate(b.dueDate)}{!owner && payable.length > 1 ? " · ติ๊กหลังที่จะโอนครั้งนี้" : ""}</div>
        <hr className="dash" />
        {b.houses.map((h, i) => (
          <div key={h.house}>
            {i > 0 && <hr className="dash" />}
            <HouseRow h={h} owner={owner} picked={sel.includes(h.house)} canPick={!owner && h.status === "unpaid" && h.net != null && payable.length > 1}
              onPick={(v) => setSel((s) => (v ? [...s, h.house] : s.filter((x) => x !== h.house)))}
              firstOfSlip={!h.slip || b.houses.findIndex((x) => x.slip?.id === h.slip!.id) === i}
              onConfirm={() => confirm(h.status === "pending" && h.slip ? b.houses.filter((x) => x.status === "pending" && x.slip?.id === h.slip!.id).map((x) => x.house) : [h.house])} onReject={async (id) => { await api.rejectSlip(id); toast("ตีกลับสลิปแล้ว"); reload(); }} busy={busy} />
          </div>
        ))}
        <hr className="dash" />
        <div className="row between">
          <b>{owner ? (paidAll ? "ได้รับแล้ว" : "ยังไม่ยืนยัน") : paidAll ? "ชำระครบแล้ว" : b.paid > 0 ? "ยังไม่ยืนยัน" : "รวมที่จะโอน"}</b>
          <span className={`num total ${paidAll ? "paid" : ""}`}>{baht(owner ? (paidAll ? b.paid : leftTotal) : paidAll ? b.paid : b.paid > 0 ? leftTotal : selTotal)} <small>บาท</small></span>
        </div>
      </section>

      <ErrorBox error={err} />
      {!owner && !paidAll && sel.length > 0 && (
        <div className="stack">
          {b.promptpay.ready ? (
            <button className="btn primary block big" onClick={openQr}><Icon name="upload" size={18} /> จ่ายด้วย QR พร้อมเพย์ · {baht(selTotal)}</button>
          ) : (
            <div className="card alt small row"><Icon name="info" size={18} /> เจ้าของยังไม่ได้ตั้งค่าพร้อมเพย์ · โอนตามบัญชีเดิมแล้วแนบสลิปได้</div>
          )}
          <Link className="btn block big" to={slipTo}><Icon name="receipt" size={18} /> โอนแล้ว · แนบสลิป</Link>
        </div>
      )}
      {!owner && b.houses.some((h) => h.status === "pending") && (
        <div className="card alt small row"><Icon name="info" size={18} /> ส่งสลิปแล้ว รอเจ้าของตรวจ · ยืนยันแล้วจะขึ้นตรา "ชำระแล้ว"</div>
      )}
      {!owner && b.houses.some((h) => h.deductUtilities && h.net == null && h.rent != null) && (
        <div className="card soft-tertiary small row"><Icon name="clock" size={18} /> บ้าน 26/147 รอบิลน้ำไฟ {monthLabel(b.houses[0].deduct?.month ?? b.month)} ก่อน จึงจะคิดยอดได้</div>
      )}
      {!owner && <div className="xs muted row" style={{ justifyContent: "center" }}><Icon name="info" size={14} /> ยอดหักมาจากบิลน้ำไฟ · ดูได้ที่หน้าหลัก</div>}

      {owner && (
        <div className="stack">
          {unpaidLeft.length > 1 && unpaidLeft.every((h) => h.status === "unpaid") && (
            <button className="btn success block" disabled={busy} onClick={() => confirm(unpaidLeft.map((h) => h.house))}>
              <Icon name="check" size={18} /> ยืนยันรับเงินทั้งหมด (เช็คในแอปธนาคารแล้ว)
            </button>
          )}
          {b.paid > 0 && <button className="link-danger" onClick={() => setUndo(true)}>กดยืนยันผิด? ยกเลิกการยืนยัน</button>}
          <button className="btn block" onClick={async () => (await copyText(rentMessage(b))) && toast("คัดลอกข้อความแล้ว · วางใน LINE ได้เลย")}>
            <Icon name="receipt" size={18} /> คัดลอกข้อความแจ้งลูกบ้าน (LINE)
          </button>
        </div>
      )}

      <QrSheet open={qrOpen} onClose={() => setQrOpen(false)} qr={qr} caption={`ค่าเช่า ${monthLabel(b.month)} · ${sel.join(" + ")}`}
        chips={<div className="row wrap">{b.houses.filter((h) => sel.includes(h.house)).map((h) => <span key={h.house} className="pill ok">{h.house} · {baht(h.net)}</span>)}</div>}
        footer={<button className="btn dark block big" onClick={() => nav(slipTo)}>โอนแล้ว · แนบสลิปเลย</button>} />
      {confirming && <ConfirmRent b={b} houses={confirming} onClose={() => setConfirming(null)} onDone={(m) => { setConfirming(null); toast(m); reload(); }} />}
      <UndoRent open={undo} b={b} onClose={() => setUndo(false)} onDone={() => { setUndo(false); reload(); }} />
    </div>
  );
}

function HouseRow({ h, owner, picked, canPick, onPick, onConfirm, onReject, busy, firstOfSlip }: {
  h: RentHouseBill; owner: boolean; firstOfSlip: boolean; picked: boolean; canPick: boolean; onPick: (v: boolean) => void; onConfirm: () => void; onReject: (slipId: string) => void; busy: boolean;
}) {
  const sub =
    h.status === "paid" ? (h.deductUtilities ? "หักน้ำไฟส่วนเจ้าของแล้ว" : "ค่าเช่าเต็ม")
      : h.status === "pending" ? (owner ? "สลิปรอตรวจ" : "สลิปส่งแล้ว · รอตรวจ")
        : h.rent == null ? "ยังไม่ได้ตั้งค่าเช่า"
          : h.deductUtilities ? (h.net == null ? "รอบิลน้ำไฟ" : "หักน้ำไฟส่วนเจ้าของแล้ว") : "ค่าเช่าเต็ม · ไม่มีหัก";
  return (
    <div className="house stack" style={{ gap: 8, position: "relative" }}>
      {h.status === "paid" ? (
        // จ่ายแล้ว: ตราปั๊มอยู่กลางแถว ไม่ทับตัวเลข · ทั้งแถวซีดลง
        <div className="house-paid">
          <div>
            <div className="h3">บ้าน {h.house}</div>
            <div className="xs muted">{sub}</div>
          </div>
          <Stamp date={h.received?.date ?? null} />
          <span className="num h2">{baht(h.received?.amount ?? h.net ?? h.rent)}</span>
        </div>
      ) : (
        <div className="row">
          {canPick && <Check on={picked} onChange={onPick} label={`โอนบ้าน ${h.house}`} />}
          <div className="grow">
            <div className="h3">บ้าน {h.house}</div>
            <div className="xs muted">{sub}</div>
          </div>
          <span className="num h2">{baht(h.net ?? h.rent)}</span>
        </div>
      )}
      {h.deductUtilities && h.status !== "paid" && h.rent != null && (
        <div className="stack small" style={{ gap: 6 }}>
          <div className="row between"><span className="muted">ค่าเช่า</span><span className="num">{baht(h.rent)}</span></div>
          <div className="row between"><span className="row muted" style={{ gap: 6 }}><Icon name="zap" size={14} color="var(--primary)" />ค่าไฟส่วนเจ้าของ · บิล {short(h.deduct!.month)}</span><span className="num neg">{h.deduct?.electric != null ? `-${baht(h.deduct.electric)}` : "รอบิล"}</span></div>
          <div className="row between"><span className="row muted" style={{ gap: 6 }}><Icon name="droplet" size={14} color="var(--primary)" />ค่าน้ำส่วนเจ้าของ · บิล {short(h.deduct!.month)}</span><span className="num neg">{h.deduct?.water != null ? `-${baht(h.deduct.water)}` : "รอบิล"}</span></div>
        </div>
      )}
      {h.slip && h.status === "pending" && !firstOfSlip && <div className="xs muted row"><Icon name="receipt" size={14} /> สลิปเดียวกับบ้าน {h.slip.houses[0]}</div>}
      {h.slip && h.status === "pending" && firstOfSlip && <SlipBox slip={h.slip} owner={owner} />}
      {owner && h.net != null && h.status === "pending" && firstOfSlip && (
        <div className="cols-2">
          <button className="btn success" disabled={busy} onClick={onConfirm}><Icon name="check" size={18} /> {h.slip && h.slip.houses.length > 1 ? `ยืนยันรับเงิน ${h.slip.houses.length} หลัง` : "ยืนยันรับเงินบ้านนี้"}</button>
          <button className="btn" disabled={busy} onClick={() => h.slip && onReject(h.slip.id)}>ตีกลับสลิป</button>
        </div>
      )}
      {owner && h.status === "unpaid" && (h.net != null || h.rent != null) && (
        <button className="btn ghost small-btn" disabled={busy} onClick={onConfirm}><Icon name="check" size={16} /> ยืนยันรับเงินบ้านนี้ (ไม่มีสลิป / ย้อนหลัง)</button>
      )}
    </div>
  );
}

export function SlipBox({ slip, owner }: { slip: RentSlip; owner: boolean }) {
  const [src, setSrc] = useState<string | null>(null);
  const [big, setBig] = useState(false);
  useEffect(() => {
    let url: string | null = null;
    api.slipPhotoBlobUrl(slip.id).then((u) => setSrc((url = u)), () => setSrc(null));
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [slip.id]);
  const bad = slip.checks.filter((c) => c.ok === false);
  return (
    <div className="card row slip-box">
      <button className="photo-mini" onClick={() => src && setBig(true)} aria-label="ดูรูปสลิป">
        {src ? <img src={src} alt="" /> : <Icon name="image" />}
      </button>
      <div className="grow stack" style={{ gap: 2 }}>
        <b className="small">สลิป {baht(slip.amount)} · {thaiDate(slip.transferDate)}{slip.transferTime ? ` ${slip.transferTime}` : ""}</b>
        {owner ? (
          bad.length ? bad.map((c) => <span key={c.key} className="xs" style={{ color: "var(--error)" }}>✕ {c.label}: {c.detail}</span>)
            : <span className="xs" style={{ color: "var(--success)" }}><Icon name="check" size={12} /> {slip.checks.every((c) => c.ok) ? "ยอดตรง · ผู้รับตรง" : "AI อ่านไม่ครบ · เช็คในรูป"}</span>
        ) : slip.status === "approved"
          ? <span className="xs" style={{ color: "var(--success)" }}><Icon name="check" size={12} /> เจ้าของยืนยันแล้ว</span>
          : <span className="xs" style={{ color: "var(--secondary)" }}>รอเจ้าของตรวจ</span>}
      </div>
      <Sheet open={big} onClose={() => setBig(false)} label="รูปสลิป">
        {src && <img src={src} alt="รูปสลิป" style={{ width: "100%", borderRadius: 12 }} />}
        <button className="btn block" onClick={() => setBig(false)}>ปิด</button>
      </Sheet>
    </div>
  );
}

/** เจ้าของยืนยันรับเงิน · แก้ยอดและวันที่ได้ (บันทึกย้อนหลัง / เดือนที่ไม่มีบิลน้ำไฟในแอป) */
function ConfirmRent({ b, houses, onClose, onDone }: { b: RentBill; houses: string[]; onClose: () => void; onDone: (msg: string) => void }) {
  const list = b.houses.filter((h) => houses.includes(h.house));
  const slipDate = list.find((h) => h.slip?.transferDate)?.slip?.transferDate ?? null;
  const today = todayISO();
  const [date, setDate] = useState(slipDate ?? (b.dueDate < today ? b.dueDate : today));
  const [amt, setAmt] = useState<Record<string, string>>(() => Object.fromEntries(list.map((h) => [h.house, h.net != null ? h.net.toFixed(2) : ""])));
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const nums = Object.fromEntries(Object.entries(amt).map(([k, v]) => [k, Number(v.replace(/,/g, ""))]));
  // กรอก 0 ได้ (เดือนที่ไม่เก็บ / หักกลบหมด) แต่ห้ามเว้นว่าง
  const valid = list.every((h) => amt[h.house].trim() !== "" && Number.isFinite(nums[h.house]) && nums[h.house] >= 0) && /^\d{4}-\d{2}-\d{2}$/.test(date);
  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      await api.confirmRent(b.month, houses, date, nums);
      onDone(`ยืนยันรับเงิน ${houses.join(" + ")} แล้ว`);
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet open onClose={onClose} label="ยืนยันรับเงินค่าเช่า">
      <h2 className="h2">ยืนยันรับเงิน · {monthLabel(b.month, true)}</h2>
      <p className="small muted">เช็คในแอปธนาคารว่าเงินเข้าแล้ว · แก้ยอดได้ถ้าได้รับไม่ตรง หรือบันทึกย้อนหลัง</p>
      {list.map((h) => (
        <div key={h.house} className="field">
          <label htmlFor={`amt-${h.house}`}>บ้าน {h.house} · ยอดที่ได้รับ (บาท)</label>
          <input id={`amt-${h.house}`} className="input num" inputMode="decimal" value={amt[h.house]} placeholder={h.net == null ? "ไม่มีบิลน้ำไฟในแอป · ใส่ยอดเอง" : ""}
            onChange={(e) => setAmt((a) => ({ ...a, [h.house]: e.target.value }))} />
          {h.net != null && Math.abs((nums[h.house] ?? 0) - h.net) >= 0.01 && <span className="xs" style={{ color: "var(--primary)" }}>ไม่ตรงกับบิล ({baht(h.net)})</span>}
          {h.net == null && h.rent != null && <span className="xs muted">ค่าเช่า {baht(h.rent)}{h.deductUtilities ? " ก่อนหักน้ำไฟ" : ""}</span>}
        </div>
      ))}
      <div className="field">
        <label htmlFor="rent-date">วันที่ได้รับเงิน</label>
        <input id="rent-date" type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} />
      </div>
      <ErrorBox error={err} />
      <button className="btn success block big" disabled={!valid || busy} onClick={save}><Icon name="check" size={18} /> ยืนยันรับเงิน</button>
      <button className="btn block" onClick={onClose}>ยกเลิก</button>
    </Sheet>
  );
}

function UndoRent({ open, b, onClose, onDone }: { open: boolean; b: RentBill; onClose: () => void; onDone: () => void }) {
  const paid = b.houses.filter((h) => h.status === "paid").map((h) => h.house);
  const [pick, setPick] = useState<string[]>([]);
  useEffect(() => setPick(open ? paid : []), [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const toast = useToast();
  return (
    <Sheet open={open} onClose={onClose} label="ยกเลิกการยืนยัน">
      <h2 className="h2">ยกเลิกการยืนยันรับเงิน</h2>
      <p className="small muted">เลือกหลังที่กดยืนยันผิด · สลิปจะกลับไปเป็น "รอตรวจ"</p>
      {paid.map((h) => (
        <label key={h} className="card row">
          <Check on={pick.includes(h)} onChange={(v) => setPick((s) => (v ? [...s, h] : s.filter((x) => x !== h)))} label={`บ้าน ${h}`} />
          <span className="grow">บ้าน {h}</span>
          <span className="num">{baht(b.houses.find((x) => x.house === h)?.received?.amount)}</span>
        </label>
      ))}
      <button className="btn danger block" disabled={!pick.length} onClick={async () => { await api.undoRent(b.month, pick); toast("ยกเลิกการยืนยันแล้ว"); onDone(); }}>ยกเลิกการยืนยัน</button>
      <button className="btn block" onClick={onClose}>ไม่ใช่</button>
    </Sheet>
  );
}
