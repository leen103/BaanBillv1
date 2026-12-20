import { useState } from "react";
import { baht, HOUSES, monthLabel, nextMonth, rentRateFor, type HouseId, type RentRate } from "@baanbill/core";
import { api } from "../../api";
import { Icon } from "../../components/Icon";
import { BackButton, ErrorBox, IconBox, Loading, Sheet, Toggle, useAsync, useToast } from "../../components/ui";

const thisMonth = () => {
  const d = new Date(Date.now() + 7 * 3600_000);
  return `${d.getUTCFullYear() + 543}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};

/** ค่าเช่าแต่ละหลัง · ตั้งค่าเช่าใหม่ล่วงหน้าได้ · บิลเดือนที่รับเงินแล้วไม่เปลี่ยน (เจ้าของเท่านั้น) */
export function RentRatesPage() {
  const toast = useToast();
  const [tick, setTick] = useState(0);
  const rates = useAsync(() => api.rentRates(), [tick]);
  const [edit, setEdit] = useState<{ house: HouseId; rate?: RentRate } | null>(null);
  if (rates.loading && !rates.data) return <Loading />;
  if (rates.error) return <ErrorBox error={rates.error} />;
  const list = rates.data ?? [];
  const now = thisMonth();

  return (
    <div className="page">
      <div className="row between">
        <div className="row"><BackButton to="/rent" /><span className="small muted">บิลค่าเช่า</span></div>
        <span className="pill warn">เจ้าของเท่านั้น</span>
      </div>
      <h1 className="h1">ค่าเช่าแต่ละหลัง</h1>
      <p className="small muted">ตั้งขึ้นค่าเช่าล่วงหน้าตามสัญญาได้ · บิลเดือนที่ผ่านมาไม่เปลี่ยน</p>
      {HOUSES.map((h) => {
        const mine = list.filter((r) => r.house === h.id).sort((a, b) => b.fromMonth.localeCompare(a.fromMonth));
        const cur = rentRateFor(list, h.id, now) ?? mine[mine.length - 1] ?? null;
        // ป้าย "ขึ้นเป็น…" เฉพาะอัตราที่เปลี่ยนจากอัตราก่อนหน้า (อัตราแรกสุดไม่ใช่การขึ้นค่าเช่า)
        const future = mine.filter((r) => r.fromMonth > now && mine.some((x) => x.fromMonth < r.fromMonth)).reverse();
        return (
          <div key={h.id} className="card lg stack">
            <div className="row">
              <IconBox name="home" bg={h.deductUtilities ? "var(--primary-soft)" : "var(--secondary-soft)"} color={h.deductUtilities ? "var(--primary)" : "var(--secondary)"} size={44} />
              <div className="grow">
                <div className="h2">บ้าน {h.id}</div>
                <div className="xs muted">{h.deductUtilities ? "หักน้ำไฟส่วนเจ้าของในค่าเช่า" : "ค่าเช่าเต็ม · ไม่มีหัก"}</div>
              </div>
            </div>
            <div className="row" style={{ alignItems: "baseline", gap: 8 }}>
              <span className="small muted">ตอนนี้</span>
              <span className="num" style={{ fontSize: 34, fontWeight: 700 }}>{cur ? baht(cur.amount, 0) : "–"}</span>
              <span className="small muted">บาท/เดือน</span>
            </div>
            {future.map((r) => (
              <div key={r.id} className="card soft-tertiary row">
                <IconBox name="trendUp" bg="#fff" color="var(--primary)" size={36} radius={18} />
                <div className="grow">
                  <b className="small">ขึ้นเป็น {baht(r.amount, 0)} ตั้งแต่ {monthLabel(r.fromMonth, true)}</b>
                  <div className="xs muted">{r.notify ? "แจ้งลูกบ้านแล้ว" : "ยังไม่แจ้งลูกบ้าน"}</div>
                </div>
                <button className="link-btn" onClick={() => setEdit({ house: h.id, rate: r })}>แก้</button>
              </div>
            ))}
            <div className="xs muted">ประวัติอัตรา</div>
            <div className="stack" style={{ gap: 8 }}>
              {mine.map((r, i) => {
                const end = i > 0 ? mine[i - 1].fromMonth : null;
                const active = r === cur;
                return (
                  <div key={r.id} className="row between small">
                    <span className="row" style={{ gap: 8 }}>
                      <i className="dot-s" style={{ background: r.fromMonth > now ? "var(--tertiary)" : active ? "var(--success)" : "var(--line)" }} />
                      <b>{monthLabel(r.fromMonth)}{end ? ` – ${monthLabel(prev(end))}` : " เป็นต้นไป"}</b>
                    </span>
                    <span className="num">{baht(r.amount)}</span>
                  </div>
                );
              })}
            </div>
            <button className="btn block" onClick={() => setEdit({ house: h.id })}><Icon name="plus" size={18} /> ตั้งค่าเช่าใหม่</button>
          </div>
        );
      })}
      <div className="card alt xs row"><Icon name="lock" size={16} /> ลูกบ้านเห็นค่าเช่าในบิล แต่แก้ไม่ได้</div>
      <RateSheet key={edit ? `${edit.house}-${edit.rate?.id ?? "new"}` : "none"} edit={edit} rates={list} onClose={() => setEdit(null)}
        onSaved={(m) => { setEdit(null); setTick((t) => t + 1); toast(m); }} />
    </div>
  );
}

const prev = (m: string) => {
  const [y, mm] = m.split("-").map(Number);
  return mm <= 1 ? `${y - 1}-12` : `${y}-${String(mm - 1).padStart(2, "0")}`;
};

function RateSheet({ edit, rates, onClose, onSaved }: { edit: { house: HouseId; rate?: RentRate } | null; rates: RentRate[]; onClose: () => void; onSaved: (msg: string) => void }) {
  const base = edit ? rentRateFor(rates, edit.house, thisMonth()) ?? rates.filter((r) => r.house === edit.house).slice(-1)[0] ?? null : null;
  const [amount, setAmount] = useState(String(edit?.rate?.amount ?? base?.amount ?? ""));
  const latest = edit ? rates.filter((r) => r.house === edit.house).map((r) => r.fromMonth).sort().pop() : undefined;
  const [from, setFrom] = useState(edit?.rate?.fromMonth ?? nextMonth([thisMonth(), latest ?? ""].sort().pop()!));
  const [notify, setNotify] = useState(edit?.rate?.notify ?? true);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  if (!edit) return null;
  const a = Number(amount.replace(/,/g, ""));
  const old = rentRateFor(rates, edit.house, prev(from))?.amount ?? null;
  const diff = Number.isFinite(a) && old != null ? a - old : null;
  const clash = !edit.rate ? rates.find((r) => r.house === edit.house && r.fromMonth === from) : undefined;
  const years = Array.from({ length: 4 }, (_, i) => Number(thisMonth().slice(0, 4)) - 1 + i);
  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      await api.saveRentRate({ house: edit.house, fromMonth: from, amount: a, notify });
      onSaved(`ตั้งค่าเช่า ${edit.house} = ${baht(a, 0)} ตั้งแต่ ${monthLabel(from)}`);
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!edit.rate) return;
    setBusy(true);
    try {
      await api.deleteRentRate(edit.rate.id);
      onSaved("ลบอัตรานี้แล้ว");
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet open onClose={onClose} label="ตั้งค่าเช่าใหม่">
      <div className="row between">
        <div><h2 className="h2">{edit.rate ? "แก้ค่าเช่า" : "ตั้งค่าเช่าใหม่"}</h2><div className="xs muted">บ้าน {edit.house}</div></div>
        <button className="icon-btn" onClick={onClose} aria-label="ปิด"><Icon name="x" /></button>
      </div>
      <div className="field">
        <label htmlFor="rent-amt">ค่าเช่าใหม่ (บาท/เดือน)</label>
        <div className="input-wrap">
          <input id="rent-amt" className="input num big-input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
          {old != null && <span className="xs muted">จากเดิม {baht(old, 0)}</span>}
        </div>
      </div>
      {old != null && (
        <div className="row wrap">
          {[["+3%", old * 1.03], ["+5%", old * 1.05], ["+1,000", old + 1000], ["+2,000", old + 2000]].map(([l, v]) => (
            <button key={String(l)} className={`chip ${Math.abs(a - Math.round(Number(v))) < 0.5 ? "on" : ""}`} onClick={() => setAmount(String(Math.round(Number(v))))}>{l}</button>
          ))}
        </div>
      )}
      <div className="field">
        <label>เริ่มใช้ตั้งแต่รอบ</label>
        <div className="cols-2">
          <select className="input" value={from.slice(5)} onChange={(e) => setFrom(`${from.slice(0, 4)}-${e.target.value}`)} aria-label="เดือน">
            {["01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12"].map((m) => <option key={m} value={m}>{monthLabel(`2570-${m}`).split(" ")[0]}</option>)}
          </select>
          <select className="input" value={from.slice(0, 4)} onChange={(e) => setFrom(`${e.target.value}-${from.slice(5)}`)} aria-label="ปี">
            {years.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>
        <span className="xs muted">ตั้งล่วงหน้าได้ เช่น รอบที่สัญญาครบปี · บิลที่ออกไปแล้วไม่เปลี่ยน</span>
        {clash && <span className="xs" style={{ color: "var(--error)" }}>มีอัตรา {monthLabel(from)} อยู่แล้ว ({baht(clash.amount, 0)}) · บันทึกแล้วจะแทนของเดิม</span>}
      </div>
      {Number.isFinite(a) && a > 0 && (
        <div className="card soft-primary stack small" style={{ gap: 6 }}>
          <b className="xs muted">บิล {monthLabel(from)} จะเป็น</b>
          <div className="row between"><span>ค่าเช่า {edit.house}</span><b className="num">{baht(a)}</b></div>
          {HOUSES.find((h) => h.id === edit.house)?.deductUtilities && <div className="row between"><span className="muted">หักน้ำไฟส่วนเจ้าของ</span><b>คิดตามบิลเดือนนั้น</b></div>}
          {diff != null && <div className="row between"><b>{diff >= 0 ? "เพิ่มขึ้นเดือนละ" : "ลดลงเดือนละ"}</b><b className="num" style={{ color: "var(--primary)" }}>{diff >= 0 ? "+" : ""}{baht(diff)}</b></div>}
        </div>
      )}
      <div className="card row">
        <Icon name="bell" size={20} />
        <div className="grow"><b className="small">แจ้งลูกบ้านล่วงหน้า</b><div className="xs muted">ขึ้นป้ายในหน้าหลักลูกบ้าน</div></div>
        <Toggle on={notify} onChange={setNotify} label="แจ้งลูกบ้านล่วงหน้า" />
      </div>
      <ErrorBox error={err} />
      <button className="btn primary block big" disabled={busy || !Number.isFinite(a) || a <= 0} onClick={save}>{edit.rate ? "บันทึก" : "บันทึกค่าเช่าใหม่"}</button>
      {edit.rate && <button className="link-danger" disabled={busy} onClick={remove}>ลบอัตรานี้</button>}
    </Sheet>
  );
}
