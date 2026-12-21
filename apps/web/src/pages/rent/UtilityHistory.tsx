import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { baht, monthLabel, nextMonth, type OwnerMonth, type RentBill, type SplitOk, type TenantMonth, type TenantUtility, type Utility } from "@baanbill/core";
import { api, copyText } from "../../api";
import { Icon } from "../../components/Icon";
import { ErrorBox, Loading, useAsync, useToast } from "../../components/ui";
import { YearStepper } from "./RentHistory";

/** 1 บิล (ไฟหรือน้ำ) ของ 1 เดือน · ตัวเลขทั้งบ้าน / ลูกบ้าน / เจ้าของ */
interface Cell { units: number | null; tUnits: number | null; oUnits: number | null; total: number | null; tTotal: number | null; oTotal: number | null; tag: string | null }
interface URow { month: string; e: Cell | null; w: Cell | null; eWhy: string | null; wWhy: string | null }
type View = "house" | "tenant" | "owner";

const MS = ["มค", "กพ", "มีค", "เมย", "พค", "มิย", "กค", "สค", "กย", "ตค", "พย", "ธค"];
const n0 = (x: number | null | undefined) => (x == null ? "—" : Math.round(x).toLocaleString("en-US"));
const unitName = (u: Utility) => (u === "electric" ? "หน่วย" : "ลบ.ม.");
const pct = (a: number | null, b: number | null) => (a == null || b == null || b === 0 ? null : Math.round(((a - b) / b) * 100));
const sumOf = (xs: (number | null | undefined)[]) => xs.reduce<number>((a, x) => a + (x ?? 0), 0);

function fromOwner(m: OwnerMonth["electric"]): [Cell | null, string | null] {
  const s = m.split as SplitOk | null;
  if (!m.period) return [null, "ยังไม่มีบิล"];
  if (!s || !s.ok) return [null, (m.split as { reason?: string } | null)?.reason ?? "ยังคิดไม่ได้"];
  const half = s.owner.units == null;
  return [{ units: s.totalUnits, tUnits: half ? s.totalUnits / 2 : s.tenant.units, oUnits: half ? s.totalUnits / 2 : s.owner.units, total: s.total, tTotal: s.tenant.total, oTotal: s.owner.total,
    tag: s.owner.special ? `ตกลง ${baht(s.owner.total, 0)}` : half ? "หารครึ่ง" : null }, null];
}
function fromTenant(u: TenantUtility): [Cell | null, string | null] {
  if (!u.share) return [null, u.reason ?? "ยังไม่มีบิล"];
  const half = u.subUnits == null;
  return [{ units: u.mainUnits, tUnits: half && u.mainUnits != null ? u.mainUnits / 2 : u.share.units, oUnits: half && u.mainUnits != null ? u.mainUnits / 2 : u.subUnits,
    total: u.billTotal ?? null, tTotal: u.share.total, oTotal: u.ownerTotal ?? null,
    tag: u.ownerSpecial ? `ตกลง ${baht(u.ownerTotal ?? null, 0)}` : half ? "หารครึ่ง" : null }, null];
}

/** แท็บ "น้ำไฟ" ในหน้าประวัติ (Figma S / T / S💻 / T💻) */
export function UtilityHistory({ owner }: { owner: boolean }) {
  const data = useAsync<(OwnerMonth | TenantMonth)[]>(() => (owner ? api.ownerMonths() : api.tenantMonths()), [owner]);
  const rows: URow[] = useMemo(() => (data.data ?? []).map((m) => {
    const [e, eWhy] = owner ? fromOwner((m as OwnerMonth).electric) : fromTenant((m as TenantMonth).electric);
    const [w, wWhy] = owner ? fromOwner((m as OwnerMonth).water) : fromTenant((m as TenantMonth).water);
    return { month: m.month, e, w, eWhy, wWhy };
  }).filter((r) => r.e || r.w || r.eWhy !== "ยังไม่มีบิล" || r.wWhy !== "ยังไม่มีบิล"), [data.data, owner]);
  const years = useMemo(() => [...new Set(rows.map((r) => Number(r.month.slice(0, 4))))].sort(), [rows]);
  const [pick, setPick] = useState<number | null>(null);
  const year = pick ?? years[years.length - 1] ?? new Date().getFullYear() + 543;
  const rentA = useAsync(() => api.rentHistory(year), [year]);
  const rentB = useAsync(() => api.rentHistory(year + 1), [year]);
  if (data.loading && !data.data) return <Loading />;
  if (data.error) return <ErrorBox error={data.error} />;
  const yr = rows.filter((r) => r.month.startsWith(`${year}-`));
  const rent = new Map<string, RentBill>([...(rentA.data?.months ?? []), ...(rentB.data?.months ?? [])].map((b) => [b.month, b]));
  return (
    <>
      <YearStepper year={year} years={years} onChange={setPick} />
      {!yr.length ? <div className="card alt small">ยังไม่มีบิลน้ำไฟปี {year}</div> : <UtilityYear owner={owner} year={year} rows={yr} rent={rent} />}
    </>
  );
}

/** ส่วนเจ้าของของบิลเดือนนี้ หักในค่าเช่าเดือนถัดไป (บ้าน 26/147) */
function deductInfo(month: string, rent: Map<string, RentBill>): { label: string; tone: "ok" | "warn" | "info"; rentMonth: string; done: boolean | null } {
  const rm = nextMonth(month);
  const h = rent.get(rm)?.houses.find((x) => x.deductUtilities);
  if (!h) {
    const b = rent.get(rm);
    if (b) return { label: "ไม่หักในค่าเช่า", tone: "info", rentMonth: rm, done: null };
    return { label: `จะหักในค่าเช่า ${monthLabel(rm)}`, tone: "warn", rentMonth: rm, done: false };
  }
  return h.status === "paid" ? { label: `หักในค่าเช่า ${monthLabel(rm)} แล้ว`, tone: "ok", rentMonth: rm, done: true } : { label: `จะหักในค่าเช่า ${monthLabel(rm)}`, tone: "warn", rentMonth: rm, done: false };
}

function UtilityYear({ owner, year, rows, rent }: { owner: boolean; year: number; rows: URow[]; rent: Map<string, RentBill> }) {
  const toast = useToast();
  const nav = useNavigate();
  const [u, setU] = useState<Utility>("electric");
  const [unit, setUnit] = useState<"units" | "baht">(owner ? "units" : "baht");
  const [view, setView] = useState<View>(owner ? "house" : "tenant");
  const cell = (r: URow, x: Utility) => (x === "electric" ? r.e : r.w);
  const valOf = (c: Cell | null, who: View, kind: "units" | "baht") =>
    !c ? null : kind === "units" ? (who === "house" ? c.units : who === "tenant" ? c.tUnits : c.oUnits) : who === "house" ? c.total : who === "tenant" ? c.tTotal : c.oTotal;

  // สรุปทั้งปี
  const eRows = rows.filter((r) => r.e);
  const wRows = rows.filter((r) => r.w);
  const eTotal = sumOf(eRows.map((r) => r.e!.total));
  const wTotal = sumOf(wRows.map((r) => r.w!.total));
  const tTotal = sumOf(rows.flatMap((r) => [r.e?.tTotal, r.w?.tTotal]));
  const oE = sumOf(rows.map((r) => r.e?.oTotal));
  const oW = sumOf(rows.map((r) => r.w?.oTotal));
  const oTotal = oE + oW;
  const ded = rows.map((r) => ({ r, d: deductInfo(r.month, rent), o: (r.e?.oTotal ?? 0) + (r.w?.oTotal ?? 0) }));
  const deducted = sumOf(ded.filter((x) => x.d.done === true).map((x) => x.o));
  const waiting = sumOf(ded.filter((x) => x.d.done === false).map((x) => x.o));
  const shareT = tTotal + oTotal ? Math.round((tTotal / (tTotal + oTotal)) * 100) : 0;

  // กราฟ + ตัวเลขเด่นของการ์ดมืด
  const who: View = owner ? "house" : "tenant";
  const series = rows.map((r) => ({ m: Number(r.month.slice(5)), c: cell(r, u) }));
  const yearVal = sumOf(series.map((s) => valOf(s.c, who, unit)));
  const withData = series.filter((s) => s.c);
  const last = withData[withData.length - 1];
  const prev = withData[withData.length - 2];
  const lastV = last ? valOf(last.c, who, unit) : null;
  const prevV = prev ? valOf(prev.c, who, unit) : null;
  const chg = pct(lastV, prevV);
  const avg = withData.length ? yearVal / withData.length : null;
  const ownerPct = (() => {
    const tu = sumOf(series.map((s) => valOf(s.c, "tenant", unit)));
    const ou = sumOf(series.map((s) => valOf(s.c, "owner", unit)));
    return tu + ou ? Math.round((ou / (tu + ou)) * 100) : null;
  })();
  const max = Math.max(1, ...series.map((s) => (owner ? (valOf(s.c, "tenant", unit) ?? 0) + (valOf(s.c, "owner", unit) ?? 0) : valOf(s.c, "tenant", unit) ?? 0)));
  const byM = new Map(series.map((s) => [s.m, s.c]));
  const fmt = (v: number | null) => (v == null ? "—" : unit === "units" ? n0(v) : baht(v));
  const range = withData.length ? `${monthLabel(rows.find((r) => cell(r, u))!.month).split(" ")[0]}–${monthLabel([...rows].reverse().find((r) => cell(r, u))!.month).split(" ")[0]}` : "";
  // ข้อสังเกตลูกบ้าน: หน่วยไฟของฉันเดือนล่าสุดเทียบเดือนก่อน
  const eMine = rows.filter((r) => r.e?.tUnits != null);
  const tip = !owner && eMine.length >= 2 ? (() => {
    const a = eMine[eMine.length - 1].e!, b = eMine[eMine.length - 2].e!;
    const du = Math.round((a.tUnits ?? 0) - (b.tUnits ?? 0));
    const db = (a.tTotal ?? 0) - (b.tTotal ?? 0);
    return { month: monthLabel(eMine[eMine.length - 1].month).split(" ")[0], du, db };
  })() : null;

  const csv = () => {
    const head = ["เดือน", "ไฟ หน่วยรวม", "ไฟ หน่วยลูกบ้าน", "ไฟ หน่วยเจ้าของ", "ค่าไฟ", "น้ำ ลบ.ม.", "ค่าน้ำ", "รวมทั้งบ้าน", "ส่วนลูกบ้าน", "ส่วนเจ้าของ", "หักในค่าเช่า"];
    const lines = rows.map((r) => [monthLabel(r.month), r.e?.units ?? "", r.e?.tUnits ?? "", r.e?.oUnits ?? "", r.e?.total ?? "", r.w?.units ?? "", r.w?.total ?? "",
      sumOf([r.e?.total, r.w?.total]), sumOf([r.e?.tTotal, r.w?.tTotal]), sumOf([r.e?.oTotal, r.w?.oTotal]), deductInfo(r.month, rent).label]);
    const text = "\uFEFF" + [head, ...lines].map((l) => l.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
    a.download = `ค่าน้ำไฟ-${year}.csv`;
    a.click();
  };
  const copy = async () => {
    const t = [`สรุปค่าน้ำไฟ ปี ${year}`, `ค่าไฟทั้งบ้าน ${baht(eTotal)} (${eRows.length} บิล)`, `ค่าน้ำทั้งบ้าน ${baht(wTotal)} (${wRows.length} บิล)`, `ส่วนลูกบ้าน ${baht(tTotal)}`, `ส่วนเจ้าของ ${baht(oTotal)} (หักแล้ว ${baht(deducted)} · รอหัก ${baht(waiting)})`].join("\n");
    if (await copyText(t)) toast("คัดลอกสรุปแล้ว");
  };
  const toggles = (
    <div className="row" style={{ gap: 8, justifyContent: "space-between", flexWrap: "wrap" }}>
      <div className="dark-seg">
        <button className={u === "electric" ? "on" : ""} onClick={() => setU("electric")}><Icon name="zap" size={13} color={u === "electric" ? "var(--c-elec)" : undefined} /> ไฟ</button>
        <button className={u === "water" ? "on" : ""} onClick={() => setU("water")}><Icon name="droplet" size={13} color={u === "water" ? "var(--c-water)" : undefined} /> น้ำ</button>
      </div>
      <div className="dark-seg">
        <button className={unit === "units" ? "on" : ""} onClick={() => setUnit("units")}>หน่วย</button>
        <button className={unit === "baht" ? "on" : ""} onClick={() => setUnit("baht")}>บาท</button>
      </div>
    </div>
  );
  const heroTitle = owner
    ? `${unit === "units" ? (u === "electric" ? "หน่วยไฟ" : "หน่วยน้ำ") : u === "electric" ? "ค่าไฟ" : "ค่าน้ำ"}ทั้งบ้าน ปี ${year}`
    : `${u === "electric" ? "ค่าไฟ" : "ค่าน้ำ"}${unit === "units" ? " (หน่วย)" : ""}ส่วนของฉัน ปี ${year}`;
  const heroUnit = unit === "units" ? (u === "electric" ? "kWh" : "ลบ.ม.") : "บาท";

  const hero = (
    <div className="card dark lg stack hero" style={{ gap: 12 }}>
      {toggles}
      <span className="small" style={{ opacity: 0.8 }}>{heroTitle}</span>
      <span className="hero-amt"><b className="num">{fmt(yearVal)}</b> <small>{heroUnit}{range ? ` · ${range}` : ""}</small></span>
      {!owner && oTotal > 0 && <span className="dark-chip"><Icon name="check" size={14} color="var(--c-owner-l)" /> ส่วนเจ้าของ {baht(oTotal)}{waiting ? ` · หักในค่าเช่าแล้ว ${baht(deducted)}` : " หักในค่าเช่าให้แล้ว"}</span>}
      <div className="bars" aria-label="กราฟรายเดือน">
        {MS.map((m, i) => {
          const c = byM.get(i + 1) ?? null;
          const t = valOf(c, "tenant", unit) ?? 0;
          const o = owner ? valOf(c, "owner", unit) ?? 0 : 0;
          const tot = owner ? valOf(c, "house", unit) : t;
          const mk = `${year}-${String(i + 1).padStart(2, "0")}`;
          const lastData = withData.length ? withData[withData.length - 1].m : 0;
          return (
            <div key={m} className="bar-col" title={c ? `${m} ${fmt(tot)}` : m}>
              <div className="bar-stack">
                {c ? (
                  <>
                    <i className={`bar-val ${i + 1 === lastData ? "" : "desk-only-val"}`}>{n0(tot)}</i>
                    {owner && o > 0 && <span style={{ height: `${(o / max) * 100}%`, background: "var(--c-owner)" }} />}
                    {t > 0 && <span style={{ height: `${(t / max) * 100}%`, background: owner ? "var(--c-tenant)" : u === "electric" ? "var(--c-elec)" : "var(--c-water)" }} />}
                    {!t && !o && <span className="bar-empty" />}
                  </>
                ) : (
                  <>{i + 1 > lastData && rows.some((r) => r.month === mk) && <i className="bar-val muted">รอบิล</i>}<span className="bar-empty" /></>
                )}
              </div>
              <span className="bar-lbl">{m}</span>
            </div>
          );
        })}
      </div>
      {owner && <div className="dark-legend"><span><i style={{ background: "var(--c-tenant)" }} />ลูกบ้าน</span><span><i style={{ background: "var(--c-owner)" }} />เจ้าของ (มิเตอร์ย่อย)</span></div>}
      <div className="cols-3">
        <div className="mini-stat"><span>เดือนล่าสุด{last ? ` · ${MS[last.m - 1]}` : ""}</span><b>{fmt(lastV)}</b></div>
        <div className="mini-stat"><span>เทียบเดือนก่อน</span><b style={{ color: chg == null ? undefined : chg <= 0 ? "var(--success)" : "var(--error)" }}>{chg == null ? "—" : chg <= 0 ? `ลดลง ${-chg}%` : `เพิ่ม ${chg}%`}</b></div>
        {owner ? <div className="mini-stat"><span>ส่วนเจ้าของ</span><b style={{ color: "var(--c-owner-l)" }}>{ownerPct == null ? "—" : `${ownerPct}%`}</b></div>
          : <div className="mini-stat"><span>เฉลี่ย / เดือน</span><b>{fmt(avg)}</b></div>}
      </div>
    </div>
  );

  const summary = owner ? (
    <div className="card lg stack">
      <div><h2 className="h2" style={{ margin: 0 }}>สรุปค่าน้ำไฟทั้งปี</h2><div className="xs muted">ตามบิล PEA / กปภ. · แบ่งตามมิเตอร์ย่อย</div></div>
      <div className="sum-rows">
        <span className="row" style={{ gap: 6 }}><Icon name="zap" size={14} color="var(--c-elec)" />ค่าไฟทั้งบ้าน ({eRows.length} บิล)</span><b className="num">{baht(eTotal)}</b>
        <span className="row" style={{ gap: 6 }}><Icon name="droplet" size={14} color="var(--c-water)" />ค่าน้ำทั้งบ้าน ({wRows.length} บิล)</span><b className="num">{baht(wTotal)}</b>
        <hr />
        <b>ส่วนลูกบ้าน (จ่ายเองเต็มบิล)</b><b className="num" style={{ color: "var(--c-tenant-t)" }}>{baht(tTotal)}</b>
        <b>ส่วนเจ้าของ (หักในค่าเช่า)</b><b className="num" style={{ color: "var(--c-owner-t)" }}>{baht(oTotal)}</b>
        <span>หักแล้ว · รอหัก</span><b className="num">{baht(deducted)} · {baht(waiting)}</b>
      </div>
      <div className="split2"><span style={{ flex: shareT || 1, background: "var(--c-tenant)" }} /><span style={{ flex: 100 - shareT || 1, background: "var(--c-owner)" }} /></div>
      <span className="xs muted">ลูกบ้าน {shareT}% · เจ้าของ {100 - shareT}%</span>
      <div className="cols-2" style={{ marginTop: "auto" }}>
        <button className="btn" onClick={csv}><Icon name="arrowDown" size={16} /> ดาวน์โหลด CSV</button>
        <button className="btn" onClick={copy}><Icon name="copy" size={16} /> คัดลอกสรุป</button>
      </div>
    </div>
  ) : (
    <div className="card lg stack only-desk-flex">
      <div><h2 className="h2" style={{ margin: 0 }}>ส่วนเจ้าของที่หักในค่าเช่า</h2><div className="xs muted">คุณจ่ายบิลเต็มให้ PEA / กปภ. แล้วหักส่วนของเจ้าของ (มิเตอร์ย่อย) ออกจากค่าเช่าบ้าน 26/147 เดือนถัดไป</div></div>
      <div className="sum-rows">
        <span className="row" style={{ gap: 6 }}><Icon name="zap" size={14} color="var(--c-elec)" />ค่าไฟส่วนเจ้าของ</span><b className="num">{baht(oE)}</b>
        <span className="row" style={{ gap: 6 }}><Icon name="droplet" size={14} color="var(--c-water)" />ค่าน้ำส่วนเจ้าของ</span><b className="num">{baht(oW)}</b>
        <hr />
        <b>รวมส่วนเจ้าของปีนี้</b><b className="num big" style={{ color: "var(--c-owner-t)" }}>{baht(oTotal)}</b>
      </div>
      <div className="cols-2" style={{ marginTop: "auto" }}>
        <div className="card alt"><div className="xs muted">หักในค่าเช่าแล้ว</div><b style={{ color: "var(--success)" }}>{baht(deducted)}</b></div>
        <div className="card alt"><div className="xs muted">รอหัก</div><b style={{ color: "#a16207" }}>{baht(waiting)}</b></div>
      </div>
    </div>
  );

  const list = [...rows].reverse();
  const lastAny = [...rows].reverse().find((r) => r.e || r.w)?.month ?? "";
  // "รอบิล" เฉพาะเดือนล่าสุดที่บิลยังไม่มา · เดือนเก่าที่ไม่มีบิล = "ไม่มีบิล"
  const waitTxt = (r: URow) => (r.month >= lastAny ? "รอบิล" : "ไม่มีบิล");
  const viewChips = owner && (
    <div className="dark-seg light">
      {(["house", "tenant", "owner"] as const).map((k) => <button key={k} className={view === k ? "on" : ""} onClick={() => setView(k)}>{k === "house" ? "ทั้งบ้าน" : k === "tenant" ? "ลูกบ้าน" : "เจ้าของ"}</button>)}
    </div>
  );
  const prevOf = (i: number, x: Utility) => list.slice(i + 1).find((r) => cell(r, x));

  return (
    <>
      <div className="grid-2 hist-top">{hero}{summary}</div>
      {tip && (
        <div className={`card row only-mobile ${tip.du <= 0 ? "soft-success" : "soft-tertiary"}`}>
          <span className="chk-c" style={{ background: "#fff" }}><Icon name="zap" size={16} color={tip.du <= 0 ? "var(--success)" : "#a16207"} /></span>
          <div className="grow"><b className="small">{tip.month} ใช้ไฟ{tip.du <= 0 ? "น้อยลง" : "มากขึ้น"} {Math.abs(tip.du)} หน่วย</b><div className="xs muted">{tip.du <= 0 ? "ประหยัดไป" : "จ่ายเพิ่ม"}ประมาณ {baht(Math.abs(tip.db), 0)} บาทจากเดือนก่อน</div></div>
        </div>
      )}

      {/* มือถือ: การ์ดรายเดือน */}
      <div className="only-mobile stack">
        <div className="row between"><h2 className="h2" style={{ margin: 0 }}>รายเดือน</h2>{viewChips}</div>
        {list.map((r, i) => {
          const d = deductInfo(r.month, rent);
          const showV: View = owner ? view : "tenant";
          const box = (x: Utility) => {
            const c = cell(r, x);
            const why = x === "electric" ? r.eWhy : r.wWhy;
            const p = prevOf(i, x);
            const ch = c && p ? pct(valOf(c, showV, "units"), valOf(cell(p, x), showV, "units")) : null;
            return (
              <div className={`ubox ${x}`}>
                <span className="row" style={{ gap: 4 }}><Icon name={x === "electric" ? "zap" : "droplet"} size={14} color={x === "electric" ? "var(--c-elec)" : "var(--c-water)"} />
                  <span className="xs">{c ? `${n0(valOf(c, showV, "units"))} ${unitName(x)}` : waitTxt(r)}</span></span>
                <b className="num">{c ? baht(valOf(c, showV, "baht")) : "—"}</b>
                <span className="xs muted">{c ? (c.tag ? `เจ้าของ: ${c.tag}` : ch != null && x === "electric" ? `${ch <= 0 ? "ลดลง" : "เพิ่ม"} ${Math.abs(ch)}% จากเดือนก่อน` : "") : why === "ยังไม่มีบิล" ? (r.month >= lastAny ? "บิลมาประมาณวันที่ 22" : "ไม่มีบิลในแอป") : why}</span>
              </div>
            );
          };
          const mine = sumOf([r.e?.tTotal, r.w?.tTotal]);
          const own = sumOf([r.e?.oTotal, r.w?.oTotal]);
          return (
            <Link key={r.month} to={`/bills?month=${r.month}`} className="card stack umonth">
              <div className="row">
                <div className="grow">
                  <b>{monthLabel(r.month)}</b>
                  {!owner && <div className="xs muted">{r.e && r.w ? `บิลเต็มที่จ่าย PEA / กปภ. ${baht(r.e.total)} + ${baht(r.w.total)}` : r.e || r.w ? `${r.e ? "บิลไฟมาแล้ว" : "บิลไฟยังไม่มา"} · ${r.w ? "ค่าน้ำมาแล้ว" : "บิลน้ำยังไม่มา"}` : "ยังไม่มีบิล"}</div>}
                </div>
                {owner ? <span className={`tag ${d.tone}`}>{d.tone === "ok" && <Icon name="check" size={12} />}{d.label}</span>
                  : <div style={{ textAlign: "right" }}><b className="num">{baht(mine)}</b><div className="xs muted">ส่วนของฉัน</div></div>}
                <Icon name="chevronRight" size={18} color="var(--muted)" />
              </div>
              <div className="cols-2">{box("electric")}{box("water")}</div>
              {!owner && own > 0 && <span className={`tag ${d.tone}`} style={{ alignSelf: "flex-start" }}>{d.tone === "ok" && <Icon name="check" size={12} />}ส่วนเจ้าของ {baht(own)} → {d.label.replace("หักในค่าเช่า", "หักใน ค่าเช่า").replace(" แล้ว", "")}</span>}
            </Link>
          );
        })}
        <div className="card alt xs row"><Icon name="info" size={14} />{owner ? " กดเดือนไหน = เปิดบิลน้ำ / ไฟเดือนนั้น · สลับ ทั้งบ้าน / ลูกบ้าน / เจ้าของ เพื่อดูตัวเลขแต่ละฝั่ง" : " ลูกบ้านจ่ายบิลเต็มให้ PEA / กปภ. เอง · ส่วนของเจ้าของ (มิเตอร์ย่อย) หักออกจากค่าเช่าเดือนถัดไป"}</div>
      </div>

      {/* คอม / ไอแพดแนวนอน: ตาราง */}
      <div className="card lg stack only-desk">
        <div className="row between wrap">
          <div><h2 className="h2" style={{ margin: 0 }}>{owner ? `ตารางน้ำไฟรายเดือน · ปี ${year}` : `ค่าน้ำไฟของฉันรายเดือน · ปี ${year}`}</h2><div className="xs muted">กดแถวเพื่อเปิดบิลเดือนนั้น · ส่วนเจ้าของหักในค่าเช่าเดือนถัดไป</div></div>
          {owner && <div className="row" style={{ gap: 8 }}>{viewChips}<button className="chip" onClick={csv}><Icon name="arrowDown" size={14} /> CSV</button></div>}
        </div>
        <div className="table-wrap">
          {owner ? (
            <table className="rent-table">
              <thead><tr><th>เดือน</th><th className="th-e">ไฟ หน่วย (ลบ. / จ.)</th><th className="th-e">ค่าไฟ</th><th className="th-w">น้ำ ลบ.ม.</th><th className="th-w">ค่าน้ำ</th><th>รวมทั้งบ้าน</th><th>ส่วนลูกบ้าน</th><th>ส่วนเจ้าของ</th><th>หักในค่าเช่า</th></tr></thead>
              <tbody>
                {list.map((r) => {
                  const d = deductInfo(r.month, rent);
                  const v = (c: Cell | null, k: "units" | "baht") => valOf(c, view, k);
                  return (
                    <tr key={r.month} onClick={() => nav(`/bills?month=${r.month}`)}>
                      <td><b>{monthLabel(r.month)}</b></td>
                      <td className={r.e ? "" : "muted"}>{r.e ? (view === "house" ? `${n0(r.e.units)} (${n0(r.e.tUnits)} / ${n0(r.e.oUnits)})` : n0(v(r.e, "units"))) : waitTxt(r)}</td>
                      <td className={r.e ? "" : "muted"}>{r.e ? baht(v(r.e, "baht")) : "—"}</td>
                      <td className={r.w ? "" : "muted"}>{r.w ? n0(v(r.w, "units")) : waitTxt(r)}</td>
                      <td className={r.w ? "" : "muted"}>{r.w ? baht(v(r.w, "baht")) : "—"}</td>
                      <td>{baht(sumOf([r.e?.total, r.w?.total]))}</td>
                      <td>{baht(sumOf([r.e?.tTotal, r.w?.tTotal]))}</td>
                      <td className="own">{baht(sumOf([r.e?.oTotal, r.w?.oTotal]))}</td>
                      <td><span className={`tag ${d.tone}`}>{d.tone === "ok" && <Icon name="check" size={12} />}{d.tone === "warn" ? `รอหัก · ${monthLabel(d.rentMonth)}` : d.tone === "ok" ? monthLabel(d.rentMonth) : "ไม่หัก"}</span></td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td>รวม</td>
                  <td>{n0(sumOf(rows.map((r) => r.e?.units)))} ({n0(sumOf(rows.map((r) => r.e?.tUnits)))} / {n0(sumOf(rows.map((r) => r.e?.oUnits)))})</td>
                  <td>{baht(eTotal)}</td>
                  <td>{n0(sumOf(rows.map((r) => r.w?.units)))}</td>
                  <td>{baht(wTotal)}</td>
                  <td>{baht(eTotal + wTotal)}</td>
                  <td style={{ color: "var(--c-tenant-t)" }}>{baht(tTotal)}</td>
                  <td className="own">{baht(oTotal)}</td>
                  <td><span className="tag ok"><Icon name="check" size={12} />หักแล้ว {baht(deducted)}</span></td>
                </tr>
              </tfoot>
            </table>
          ) : (
            <table className="rent-table">
              <thead><tr><th>เดือน</th><th className="th-e">ไฟ หน่วยของฉัน</th><th className="th-e">ค่าไฟของฉัน</th><th className="th-w">ค่าน้ำของฉัน</th><th>รวมของฉัน</th><th>บิลเต็มที่จ่าย PEA / กปภ.</th><th>ส่วนเจ้าของ</th><th>หักในค่าเช่า</th></tr></thead>
              <tbody>
                {list.map((r) => {
                  const d = deductInfo(r.month, rent);
                  return (
                    <tr key={r.month} onClick={() => nav(`/bills?month=${r.month}`)}>
                      <td><b>{monthLabel(r.month)}</b></td>
                      <td className={r.e ? "" : "muted"}>{r.e ? n0(r.e.tUnits) : waitTxt(r)}</td>
                      <td className={r.e ? "" : "muted"}>{r.e ? baht(r.e.tTotal) : "—"}</td>
                      <td className={r.w ? "" : "muted"}>{r.w ? baht(r.w.tTotal) : "—"}</td>
                      <td>{baht(sumOf([r.e?.tTotal, r.w?.tTotal]))}</td>
                      <td className="muted">{baht(sumOf([r.e?.total, r.w?.total]))}</td>
                      <td className="own">{baht(sumOf([r.e?.oTotal, r.w?.oTotal]))}</td>
                      <td><span className={`tag ${d.tone}`}>{d.tone === "ok" && <Icon name="check" size={12} />}{d.tone === "warn" ? `รอหัก · ${monthLabel(d.rentMonth)}` : d.tone === "ok" ? monthLabel(d.rentMonth) : "ไม่หัก"}</span></td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td>รวม</td>
                  <td>{n0(sumOf(rows.map((r) => r.e?.tUnits)))}</td>
                  <td>{baht(sumOf(rows.map((r) => r.e?.tTotal)))}</td>
                  <td>{baht(sumOf(rows.map((r) => r.w?.tTotal)))}</td>
                  <td style={{ color: "var(--c-tenant-t)" }}>{baht(tTotal)}</td>
                  <td>{baht(eTotal + wTotal)}</td>
                  <td className="own">{baht(oTotal)}</td>
                  <td><span className="tag ok"><Icon name="check" size={12} />หักแล้ว {baht(deducted)}</span></td>
                </tr>
              </tfoot>
            </table>
          )}
        </div>
        <div className="card alt xs row"><Icon name="info" size={14} />{owner ? " ลบ. = ลูกบ้าน · จ. = เจ้าของ (มิเตอร์ย่อย) · หารครึ่ง = เดือนที่ใช้ 0 หน่วย แบ่งค่าบริการครึ่งกัน" : " เห็นเฉพาะส่วนของคุณ และส่วนเจ้าของที่หักในค่าเช่า"}</div>
      </div>
    </>
  );
}
