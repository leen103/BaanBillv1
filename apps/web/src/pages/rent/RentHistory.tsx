import { useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { baht, HOUSES, monthLabel, rentRateFor, thaiDate, type HouseId, type RentBill, type RentHouseBill } from "@baanbill/core";
import { api, copyText } from "../../api";
import { Icon } from "../../components/Icon";
import { ErrorBox, Loading, useAsync, useToast } from "../../components/ui";
import { useSession } from "../../session";
import { OwnerHistory } from "../owner/OwnerHistory";
import { TenantHistory } from "../tenant/Tenant";
import { SlipBox } from "./RentBillPage";

const thaiNow = () => new Date(Date.now() + 7 * 3600_000);
const today = () => thaiNow().toISOString().slice(0, 10);
const nowMonth = () => `${thaiNow().getUTCFullYear() + 543}-${String(thaiNow().getUTCMonth() + 1).padStart(2, "0")}`;
const MS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const short = (d: string | null | undefined) => (d ? thaiDate(d).replace(/ \d{2}$/, "") : "—");
const isLate = (h: RentHouseBill, b: RentBill) => !!h.received?.date && h.received.date > b.dueDate;
const amtOf = (h?: RentHouseBill) => (h ? (h.status === "paid" ? h.received!.amount : h.net) : null);
const ded = (h: RentHouseBill) => (h.deductUtilities && h.deduct?.ready ? (h.deduct.electric ?? 0) + (h.deduct.water ?? 0) : 0);

/** หน้า "ประวัติ" = แท็บ ค่าเช่า | น้ำไฟ (ไม่เพิ่มเมนู) */
export function HistoryPage() {
  const { me } = useSession();
  const owner = me?.role === "owner";
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "utility" ? "utility" : "rent";
  const seg = (
    <div className="seg hist-seg" role="tablist" aria-label="ประวัติของ">
      <button role="tab" aria-selected={tab === "rent"} className={tab === "rent" ? "on" : ""} onClick={() => setParams({})}>ค่าเช่า</button>
      <button role="tab" aria-selected={tab === "utility"} className={tab === "utility" ? "on" : ""} onClick={() => setParams({ tab: "utility" })}>น้ำไฟ</button>
    </div>
  );
  return (
    <div className="page wide">
      <div className="row between hist-head">
        <div>
          <div className="small muted">{owner ? "เจ้าของ · 2 หลัง" : `บ้าน ${HOUSES.map((h) => h.id).join(" · ")}`}</div>
          <h1 className="h1">{owner ? "ประวัติ" : "ประวัติของฉัน"}</h1>
        </div>
        <div className="only-desk">{seg}</div>
      </div>
      <div className="only-mobile">{seg}</div>
      {tab === "rent" ? <RentHistory owner={owner} /> : owner ? <OwnerHistory embedded /> : <TenantHistory embedded />}
    </div>
  );
}

function YearStepper({ year, years, onChange }: { year: number; years: number[]; onChange: (y: number) => void }) {
  const list = years.includes(year) ? years : [...years, year].sort();
  const i = list.indexOf(year);
  return (
    <div className="month-stepper year-stepper">
      <button className="ms-btn" disabled={i <= 0} onClick={() => onChange(list[i - 1])} aria-label="ปีก่อน"><Icon name="chevronLeft" /></button>
      <label className="ms-label">
        <Icon name="calendar" size={18} /><span>ปี {year}</span><Icon name="chevronDown" size={16} />
        <select value={year} onChange={(e) => onChange(Number(e.target.value))} aria-label="เลือกปี">
          {[...list].reverse().map((y) => <option key={y} value={y}>ปี {y}</option>)}
        </select>
      </label>
      <button className="ms-btn" disabled={i >= list.length - 1} onClick={() => onChange(list[i + 1])} aria-label="ปีถัดไป"><Icon name="chevronRight" /></button>
    </div>
  );
}

function RentHistory({ owner }: { owner: boolean }) {
  const [year, setYear] = useState(() => thaiNow().getUTCFullYear() + 543);
  const data = useAsync(() => api.rentHistory(year), [year]);
  const rates = useAsync(() => api.rentRates(), []);
  if (data.loading && !data.data) return <Loading />;
  if (data.error) return <ErrorBox error={data.error} />;
  const d = data.data!;
  return (
    <>
      <YearStepper year={year} years={d.years} onChange={setYear} />
      {!d.months.length ? (
        <div className="card alt small">ยังไม่มีบิลค่าเช่าปี {year}</div>
      ) : owner ? <OwnerRent year={year} bills={d.months} /> : <TenantRent year={year} bills={d.months} rates={rates.data ?? []} />}
    </>
  );
}

// ---------- เจ้าของ (Q / Q💻) ----------
function OwnerRent({ year, bills }: { year: number; bills: RentBill[] }) {
  const toast = useToast();
  const nav = useNavigate();
  const [only, setOnly] = useState<HouseId | "all">("all");
  const t = today();
  const view = useMemo(() => bills.map((b) => ({ b, hs: b.houses.filter((h) => h.rent != null && (only === "all" || h.house === only)) })), [bills, only]);
  // นับเฉพาะเดือนที่ครบกำหนดแล้ว หรือได้รับเงินแล้ว
  const counted = view.filter(({ b, hs }) => b.dueDate <= t || hs.some((h) => h.status !== "unpaid"));
  const all = counted.flatMap(({ b, hs }) => hs.map((h) => ({ b, h })));
  const contract = all.reduce((a, { h }) => a + (h.rent ?? 0), 0);
  const dE = all.reduce((a, { h }) => a + (h.deductUtilities && h.deduct?.ready ? h.deduct.electric ?? 0 : 0), 0);
  const dW = all.reduce((a, { h }) => a + (h.deductUtilities && h.deduct?.ready ? h.deduct.water ?? 0 : 0), 0);
  const received = all.reduce((a, { h }) => a + (h.received?.amount ?? 0), 0);
  const pending = all.filter(({ h }) => h.status === "pending").reduce((a, { h }) => a + (h.net ?? 0), 0);
  const owed = all.filter(({ h }) => h.status !== "paid").reduce((a, { h }) => a + (h.net ?? h.rent ?? 0), 0);
  const paidList = all.filter(({ h }) => h.status === "paid");
  const onTime = paidList.filter(({ b, h }) => !isLate(h, b)).length;
  const due = all.reduce((a, { h }) => a + (h.status === "paid" ? h.received!.amount : h.net ?? h.rent ?? 0), 0);
  const range = counted.length ? `${MS[Number(counted[0].b.month.slice(5)) - 1]}–${MS[Number(counted[counted.length - 1].b.month.slice(5)) - 1]}` : "";

  const status = (b: RentBill, hs: RentHouseBill[]): [string, string] => {
    const paid = hs.filter((h) => h.status === "paid");
    const pend = hs.filter((h) => h.status === "pending").length;
    const late = paid.filter((h) => isLate(h, b)).length;
    if (paid.length === hs.length) return [late ? `ครบ · ช้า ${late}` : "ครบ", late ? "late" : "ok"];
    if (pend) return [`รอตรวจ ${pend} หลัง`, "warn"];
    if (b.dueDate < t) return [`ค้าง ${hs.length - paid.length} หลัง`, "error"];
    return ["ยังไม่ถึงรอบ", "info"];
  };
  const rows = [...view].reverse();
  const csvRows = view.map(({ b, hs }) => {
    const h147 = hs.find((h) => h.house === "26/147");
    const h148 = hs.find((h) => h.house === "26/148");
    return [monthLabel(b.month), h147?.rent ?? "", h147?.deduct?.electric != null && h147.deductUtilities ? -h147.deduct.electric : "", h147?.deduct?.water != null && h147.deductUtilities ? -h147.deduct.water : "",
      h147?.net ?? "", h148?.net ?? "", hs.reduce((a, h) => a + (h.net ?? 0), 0) || "", h147?.received?.date ?? "", h148?.received?.date ?? "", hs.reduce((a, h) => a + (h.received?.amount ?? 0), 0), status(b, hs)[0]];
  });
  const downloadCsv = () => {
    const head = ["เดือน", "ค่าเช่า 26/147", "หักไฟ", "หักน้ำ", "ยอด 26/147", "26/148", "รวม", "ได้รับ 26/147", "ได้รับ 26/148", "ได้รับจริง", "สถานะ"];
    const csv = "\uFEFF" + [head, ...csvRows].map((l) => l.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = `ค่าเช่า-${year}${only === "all" ? "" : `-${only.replace("/", "-")}`}.csv`;
    a.click();
  };
  const copySummary = async () => {
    const txt = [`สรุปรายรับค่าเช่า ปี ${year}${range ? ` (${range})` : ""}${only === "all" ? "" : ` · บ้าน ${only}`}`,
      `ค่าเช่าตามสัญญา ${baht(contract)}`, `หักค่าไฟส่วนเจ้าของ -${baht(dE)}`, `หักค่าน้ำส่วนเจ้าของ -${baht(dW)}`, `ได้รับเงินจริง ${baht(received)}`, `รอยืนยัน / ค้าง ${baht(owed)}`].join("\n");
    if (await copyText(txt)) toast("คัดลอกสรุปแล้ว");
  };
  const max = Math.max(1, ...view.map(({ hs }) => hs.reduce((a, h) => a + (h.net ?? h.rent ?? 0), 0)));
  const byMonth = new Map(view.map((v) => [Number(v.b.month.slice(5)), v]));

  return (
    <>
      <div className="grid-2 hist-top">
        <div className="card dark lg stack hero" style={{ gap: 12 }}>
          <span className="blob" style={{ width: 160, height: 160, background: "var(--tertiary)", right: -50, top: -70, left: "auto" }} />
          <span className="small" style={{ opacity: 0.8 }}>รับค่าเช่าแล้ว ปี {year}{range ? ` · ${range}` : ""}</span>
          <span className="hero-amt"><b className="num">{baht(received)}</b> <small>/ {baht(due)}</small></span>
          <div className="bars" aria-label="รายรับรายเดือน">
            {MS.map((m, i) => {
              const v = byMonth.get(i + 1);
              const paid = v ? v.hs.reduce((a, h) => a + (h.received?.amount ?? 0), 0) : 0;
              const pend = v ? v.hs.filter((h) => h.status === "pending").reduce((a, h) => a + (h.net ?? 0), 0) : 0;
              const open = v && v.b.dueDate < t ? v.hs.filter((h) => h.status === "unpaid").reduce((a, h) => a + (h.net ?? h.rent ?? 0), 0) : 0;
              return (
                <div key={m} className="bar-col" title={`${m} ${baht(paid)}`}>
                  <div className="bar-stack">
                    {open > 0 && <span style={{ height: `${(open / max) * 100}%`, background: "var(--error)" }} />}
                    {pend > 0 && <span style={{ height: `${(pend / max) * 100}%`, background: "var(--tertiary)" }} />}
                    {paid > 0 && <span style={{ height: `${(paid / max) * 100}%`, background: "var(--success)" }} />}
                    {!paid && !pend && !open && <span className="bar-empty" />}
                  </div>
                  <span className="bar-lbl">{m.replace(/\./g, "")}</span>
                </div>
              );
            })}
          </div>
          <div className="legend dark-legend"><span><i style={{ background: "var(--success)" }} />ได้รับแล้ว</span><span><i style={{ background: "var(--tertiary)" }} />สลิปรอตรวจ</span><span><i style={{ background: "var(--error)" }} />ค้าง</span></div>
          <div className="cols-3">
            <div className="mini-stat"><span>หักน้ำไฟรวม</span><b style={{ color: "var(--primary)" }}>-{baht(dE + dW)}</b></div>
            <div className="mini-stat"><span>รอตรวจ</span><b style={{ color: "var(--tertiary)" }}>{baht(pending)}</b></div>
            <div className="mini-stat"><span>ตรงเวลา</span><b>{onTime}/{paidList.length} ครั้ง</b></div>
          </div>
        </div>
        <div className="card lg stack">
          <div><h2 className="h2" style={{ margin: 0 }}>สรุปรายรับทั้งปี</h2><div className="xs muted">ไว้ใช้ตอนยื่นภาษี · นับเดือนที่ครบกำหนดแล้ว</div></div>
          <div className="sum-rows">
            <span>ค่าเช่าตามสัญญา{only === "all" ? " (26/147 + 26/148)" : ` (${only})`}</span><b className="num">{baht(contract)}</b>
            <span>หักค่าไฟส่วนเจ้าของ</span><b className="num neg">-{baht(dE)}</b>
            <span>หักค่าน้ำส่วนเจ้าของ</span><b className="num neg">-{baht(dW)}</b>
            <hr />
            <b>ได้รับเงินจริงแล้ว</b><b className="num big" style={{ color: "var(--success)" }}>{baht(received)}</b>
            <span>รอยืนยัน / ค้าง</span><b className="num" style={{ color: owed ? "#a16207" : undefined }}>{baht(owed)}</b>
          </div>
          <div className="cols-2" style={{ marginTop: "auto" }}>
            <button className="btn" onClick={downloadCsv}><Icon name="arrowDown" size={16} /> ดาวน์โหลด CSV</button>
            <button className="btn" onClick={copySummary}><Icon name="copy" size={16} /> คัดลอกสรุป</button>
          </div>
        </div>
      </div>

      <div className="card lg stack">
        <div className="row between wrap">
          <div><h2 className="h2" style={{ margin: 0 }}>รายเดือน</h2><div className="xs muted only-desk">กดแถวเพื่อเปิดใบแจ้งค่าเช่าเดือนนั้น · ยอดหักมาจากบิลน้ำไฟเดือนก่อน</div></div>
          <div className="row" style={{ gap: 6 }}>
            {(["all", "26/147", "26/148"] as const).map((k) => <button key={k} className={`chip ${only === k ? "on" : ""}`} onClick={() => setOnly(k)}>{k === "all" ? "ทุกหลัง" : k}</button>)}
            <button className="chip only-desk" onClick={downloadCsv}><Icon name="arrowDown" size={14} /> CSV</button>
          </div>
        </div>
        {/* มือถือ: รายการ */}
        <div className="only-mobile stack month-list">
          {rows.map(({ b, hs }) => {
            const [label, tone] = status(b, hs);
            const rec = hs.reduce((a, h) => a + (h.received?.amount ?? 0), 0);
            const tot = hs.every((h) => amtOf(h) != null) ? hs.reduce((a, h) => a + (amtOf(h) ?? 0), 0) : null;
            const dd = hs.reduce((a, h) => a + ded(h), 0);
            const noBill = hs.some((h) => h.deductUtilities && !h.deduct?.ready);
            return (
              <Link key={b.month} to={`/rent?month=${b.month}`} className="month-row">
                <div className="row">
                  <div className="grow">
                    <b>{monthLabel(b.month)}</b>
                    <div className="xs muted">{tone === "ok" || tone === "late" ? "" : tot != null ? `/ ${baht(tot)} · ` : "รอบิลน้ำไฟ · "}{dd ? `หักน้ำไฟ -${baht(dd)}` : noBill ? "ไม่มีบิลน้ำไฟในแอป" : "ไม่มีหัก"}</div>
                  </div>
                  <b className="num" style={{ color: rec ? undefined : "var(--muted)" }}>{rec ? baht(rec) : "—"}</b>
                  <Icon name="chevronRight" size={18} color="var(--muted)" />
                </div>
                <div className="row wrap" style={{ gap: 6 }}>
                  {hs.map((h) => <HouseChip key={h.house} h={h} b={b} />)}
                  <span className={`tag ${tone}`}>{label}</span>
                </div>
              </Link>
            );
          })}
        </div>
        {/* คอม / ไอแพดแนวนอน: ตาราง */}
        <div className="only-desk table-wrap">
          <table className="rent-table">
            <thead><tr><th>เดือน</th><th>ค่าเช่า 26/147</th><th>หักไฟ</th><th>หักน้ำ</th><th>ยอด 26/147</th><th>26/148</th><th>รวม</th><th>ได้รับ 147 / 148</th><th>สถานะ</th></tr></thead>
            <tbody>
              {rows.map(({ b, hs }) => {
                const a = hs.find((h) => h.house === "26/147");
                const c = hs.find((h) => h.house === "26/148");
                const [label, tone] = status(b, hs);
                const tot = hs.every((h) => amtOf(h) != null) ? hs.reduce((x, h) => x + (amtOf(h) ?? 0), 0) : null;
                const dt = (h?: RentHouseBill) => (!h ? "—" : h.status === "paid" ? short(h.received?.date) : h.status === "pending" ? "รอตรวจ" : "—");
                return (
                  <tr key={b.month} onClick={() => nav(`/rent?month=${b.month}`)}>
                    <td><b>{monthLabel(b.month)}</b></td>
                    <td className={a ? "" : "muted"}>{a ? baht(a.rent) : "—"}</td>
                    <td className="neg">{a?.deductUtilities ? (a.deduct?.electric != null ? `-${baht(a.deduct.electric)}` : "รอบิล") : "—"}</td>
                    <td className="neg">{a?.deductUtilities ? (a.deduct?.water != null ? `-${baht(a.deduct.water)}` : "รอบิล") : "—"}</td>
                    <td>{amtOf(a) != null ? baht(amtOf(a)) : "—"}</td>
                    <td>{amtOf(c) != null ? baht(amtOf(c)) : "—"}</td>
                    <td>{tot != null ? baht(tot) : "—"}</td>
                    <td className={[a, c].some((h) => h && isLate(h, b)) ? "neg" : "muted"}>{dt(a)} / {dt(c)}</td>
                    <td><span className={`tag ${tone}`}>{tone === "ok" && <Icon name="check" size={12} />}{label}</span></td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <td>รวม{range ? ` ${range}` : ""}</td>
                <td>{baht(all.filter(({ h }) => h.house === "26/147").reduce((x, { h }) => x + (h.rent ?? 0), 0))}</td>
                <td className="neg">-{baht(dE)}</td>
                <td className="neg">-{baht(dW)}</td>
                <td>{baht(all.filter(({ h }) => h.house === "26/147").reduce((x, { h }) => x + (amtOf(h) ?? 0), 0))}</td>
                <td>{baht(all.filter(({ h }) => h.house === "26/148").reduce((x, { h }) => x + (amtOf(h) ?? 0), 0))}</td>
                <td>{baht(due)}</td>
                <td style={{ color: "var(--success)" }}>ได้รับ {baht(received)}</td>
                <td>{owed > 0 ? <span className="tag warn">ค้าง {baht(owed)}</span> : <span className="tag ok"><Icon name="check" size={12} />ครบ</span>}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </>
  );
}

function HouseChip({ h, b }: { h: RentHouseBill; b: RentBill }) {
  const late = isLate(h, b);
  const [cls, txt] =
    h.status === "paid" ? [late ? "late" : "ok", `${short(h.received?.date)}${late ? ` · ช้า ${Math.round((Date.parse(h.received!.date!) - Date.parse(b.dueDate)) / 86400_000)} วัน` : ""}`]
      : h.status === "pending" ? ["warn", "สลิปรอตรวจ"]
        : h.net == null ? ["info", "รอบิล"]
          : b.dueDate < today() ? ["error", "ค้าง"] : ["info", "ยังไม่โอน"];
  return <span className={`tag ${cls}`}>{(cls === "ok" || cls === "late") && <Icon name="check" size={12} />}{h.house} · {txt}</span>;
}

// ---------- ลูกบ้าน (R / R💻) ----------
function TenantRent({ year, bills, rates }: { year: number; bills: RentBill[]; rates: Parameters<typeof rentRateFor>[0] }) {
  const t = today();
  const nav = useNavigate();
  const all = bills.flatMap((b) => b.houses.filter((h) => h.rent != null).map((h) => ({ b, h })));
  const paid = all.filter(({ h }) => h.status === "paid");
  const paidSum = paid.reduce((a, { h }) => a + (h.received?.amount ?? 0), 0);
  const dE = paid.reduce((a, { h }) => a + (h.deductUtilities && h.deduct?.ready ? h.deduct.electric ?? 0 : 0), 0);
  const dW = paid.reduce((a, { h }) => a + (h.deductUtilities && h.deduct?.ready ? h.deduct.water ?? 0 : 0), 0);
  const byMonth = new Map(bills.map((b) => [Number(b.month.slice(5)), b]));
  const cur = nowMonth();
  const rows = [...bills].reverse();
  const firstOpen = rows.find((b) => b.houses.some((h) => h.rent != null && h.status !== "paid") && (b.dueDate <= t || b.houses.some((h) => h.status === "pending")));
  const [open, setOpen] = useState<string | null>(firstOpen?.month ?? null);
  const stateOf = (b: RentBill) => {
    const hs = b.houses.filter((h) => h.rent != null);
    const p = hs.filter((h) => h.status === "paid").length;
    if (p === hs.length) return "ok";
    if (p || hs.some((h) => h.status === "pending")) return "half";
    return b.dueDate < t ? "late" : "";
  };
  const label = (b: RentBill): [string, string] => {
    const s = stateOf(b);
    const pend = b.houses.filter((h) => h.status === "pending").length;
    if (s === "ok") return ["จ่ายครบ", "ok"];
    if (pend) return [`รอตรวจ ${pend} หลัง`, "warn"];
    if (s === "half") return [`จ่ายแล้ว ${b.houses.filter((h) => h.status === "paid").length} จาก ${b.houses.length}`, "warn"];
    if (s === "late") return ["เลยกำหนด", "error"];
    return ["ยังไม่ถึงรอบ", "info"];
  };

  return (
    <>
      <div className="grid-2 hist-top">
        <div className="card dark lg stack hero" style={{ gap: 12 }}>
          <span className="blob" style={{ width: 160, height: 160, background: "var(--secondary)", right: -50, top: -70, left: "auto" }} />
          <span className="small" style={{ opacity: 0.8 }}>จ่ายค่าเช่าแล้ว ปี {year}</span>
          <span className="hero-amt"><b className="num">{baht(paidSum)}</b> <small>บาท</small></span>
          {dE + dW > 0 && <span className="dark-chip"><Icon name="check" size={14} color="var(--primary)" /> ได้หักส่วนน้ำไฟของเจ้าของไปแล้วรวม {baht(dE + dW)}</span>}
          <div className="dots12" aria-label="สถานะ 12 เดือน">
            {MS.map((m, i) => {
              const b = byMonth.get(i + 1);
              const s = b ? stateOf(b) : "";
              const isNow = `${year}-${String(i + 1).padStart(2, "0")}` === cur;
              return (
                <span key={m} className="dot12">
                  <i className={`${s} ${isNow ? "now" : ""}`}>{s === "ok" && <Icon name="check" size={12} strokeWidth={3} />}</i>
                  <span className="xs">{m.replace(".", "").replace(".", "")}</span>
                </span>
              );
            })}
          </div>
          <div className="legend dark-legend"><span><i style={{ background: "var(--success)" }} />จ่ายครบ</span><span><i style={{ background: "var(--tertiary)" }} />จ่ายบางหลัง / รอตรวจ</span><span><i style={{ background: "var(--primary)" }} />เดือนนี้</span></div>
        </div>
        <div className="card lg stack only-desk-flex">
          <div><h2 className="h2" style={{ margin: 0 }}>ส่วนน้ำไฟที่หักให้แล้ว</h2><div className="xs muted">คุณจ่ายบิล PEA / กปภ. เต็มบิล แล้วหักส่วนของเจ้าของออกจากค่าเช่าบ้าน 26/147</div></div>
          <div className="sum-rows">
            <span className="row" style={{ gap: 6 }}><Icon name="zap" size={14} color="var(--primary)" />ค่าไฟส่วนเจ้าของ</span><b className="num">{baht(dE)}</b>
            <span className="row" style={{ gap: 6 }}><Icon name="droplet" size={14} color="var(--primary)" />ค่าน้ำส่วนเจ้าของ</span><b className="num">{baht(dW)}</b>
            <hr />
            <b>รวมที่หักให้ปีนี้</b><b className="num big" style={{ color: "var(--primary)" }}>{baht(dE + dW)}</b>
          </div>
          <div className="card alt cols-2" style={{ marginTop: "auto" }}>
            {HOUSES.map((h) => <div key={h.id}><div className="xs muted">ค่าเช่าตอนนี้ · {h.id}</div><b>{baht(rentRateFor(rates, h.id, cur)?.amount ?? null, 0)} / เดือน</b></div>)}
          </div>
        </div>
      </div>

      <div className="only-mobile stack">
        <h2 className="h2" style={{ margin: 0 }}>รายเดือน</h2>
        {rows.map((b) => {
          const [lab, tone] = label(b);
          const hs = b.houses.filter((h) => h.rent != null);
          const sum = hs.reduce((a, h) => a + (h.received?.amount ?? h.net ?? 0), 0);
          const isOpen = open === b.month;
          if (!isOpen)
            return (
              <button key={b.month} className="card row month-row-t" onClick={() => setOpen(b.month)}>
                <span className={`chk-c ${tone}`}>{tone === "ok" ? <Icon name="check" size={16} /> : tone === "error" ? <Icon name="clock" size={16} /> : <Icon name="receipt" size={16} />}</span>
                <span className="grow" style={{ textAlign: "left" }}>
                  <b>{monthLabel(b.month)}</b>
                  <div className="xs muted">{tone === "ok" ? `จ่ายครบ · ${hs.map((h) => short(h.received?.date)).filter((x, i, a) => a.indexOf(x) === i).join(" / ")}` : lab}</div>
                </span>
                <b className="num">{sum ? baht(sum) : "—"}</b>
                <Icon name="chevronRight" size={18} color="var(--muted)" />
              </button>
            );
          return (
            <div key={b.month} className="card stack month-open">
              <button className="row" onClick={() => setOpen(null)} style={{ background: "none", border: 0, padding: 0, textAlign: "left" }}>
                <span className="grow"><b>{monthLabel(b.month)}</b><div className="xs muted">ครบกำหนด {thaiDate(b.dueDate)}</div></span>
                <span className={`tag ${tone}`}>{lab}</span>
                <Icon name="chevronDown" size={18} color="var(--muted)" />
              </button>
              {hs.map((h, i) => (
                <div key={h.house} className="stack" style={{ gap: 8 }}>
                  {i > 0 && <hr className="dash" />}
                  <div className="row top">
                    <div className="grow">
                      <b>บ้าน {h.house}</b>
                      <div className="xs muted">
                        {h.status === "paid" ? `ได้รับแล้ว ${short(h.received?.date)} · ` : ""}
                        {h.deductUtilities && h.deduct?.ready ? `ค่าเช่า ${baht(h.rent, 0)} · หักไฟ -${baht(h.deduct.electric)} · หักน้ำ -${baht(h.deduct.water)} (บิล ${monthLabel(h.deduct.month)})` : "ค่าเช่าเต็ม"}
                      </div>
                    </div>
                    <b className="num">{baht(h.received?.amount ?? h.net ?? h.rent)}</b>
                  </div>
                  {h.slip && <SlipBox slip={h.slip} owner={false} />}
                </div>
              ))}
              <Link className="btn block" to={`/rent?month=${b.month}`}><Icon name="receipt" size={16} /> เปิดใบแจ้งค่าเช่า {monthLabel(b.month)}</Link>
            </div>
          );
        })}
        <div className="card alt xs row"><Icon name="info" size={14} /> เห็นเฉพาะยอดที่คุณจ่ายกับสลิปของคุณ</div>
      </div>

      <div className="card lg stack only-desk">
        <div><h2 className="h2" style={{ margin: 0 }}>ค่าเช่าที่จ่ายรายเดือน · ปี {year}</h2><div className="xs muted">กดแถวเพื่อเปิดใบแจ้งค่าเช่าเดือนนั้น</div></div>
        <div className="table-wrap">
          <table className="rent-table">
            <thead><tr><th>เดือน</th><th>26/147</th><th>26/148</th><th>หักน้ำไฟให้แล้ว</th><th>รวมที่จ่าย</th><th>วันที่โอน 147 / 148</th><th>สถานะ</th></tr></thead>
            <tbody>
              {rows.map((b) => {
                const a = b.houses.find((h) => h.house === "26/147" && h.rent != null);
                const c = b.houses.find((h) => h.house === "26/148" && h.rent != null);
                const [lab, tone] = label(b);
                const amt = (h?: RentHouseBill) => (!h ? "—" : h.received ? baht(h.received.amount) : h.net != null ? baht(h.net) : "รอบิล");
                const dt = (h?: RentHouseBill) => (!h ? "—" : h.status === "paid" ? short(h.received?.date) : h.status === "pending" ? "รอตรวจ" : "—");
                const tot = [a, c].reduce((x, h) => x + (h?.received?.amount ?? h?.net ?? 0), 0);
                return (
                  <tr key={b.month} onClick={() => nav(`/rent?month=${b.month}`)}>
                    <td><b>{monthLabel(b.month)}</b></td>
                    <td>{amt(a)}</td>
                    <td>{amt(c)}</td>
                    <td className="neg">{a?.deductUtilities && a.deduct?.ready ? baht((a.deduct.electric ?? 0) + (a.deduct.water ?? 0)) : "—"}</td>
                    <td>{tot ? baht(tot) : "—"}</td>
                    <td className="muted">{dt(a)} / {dt(c)}</td>
                    <td><span className={`tag ${tone}`}>{tone === "ok" && <Icon name="check" size={12} />}{lab}</span></td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <td>รวมที่จ่ายแล้ว</td>
                <td>{baht(paid.filter(({ h }) => h.house === "26/147").reduce((x, { h }) => x + (h.received?.amount ?? 0), 0))}</td>
                <td>{baht(paid.filter(({ h }) => h.house === "26/148").reduce((x, { h }) => x + (h.received?.amount ?? 0), 0))}</td>
                <td className="neg">{baht(dE + dW)}</td>
                <td style={{ color: "var(--success)" }}>{baht(paidSum)}</td>
                <td />
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
        <div className="card alt xs row"><Icon name="info" size={14} /> เห็นเฉพาะยอดที่คุณจ่ายกับสลิปของคุณ · ไม่มีสรุปภาษีของเจ้าของ</div>
      </div>
    </>
  );
}
