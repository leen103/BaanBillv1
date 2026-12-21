import { useState } from "react";
import { Link } from "react-router-dom";
import { baht, monthLabel, r2, units } from "@baanbill/core";
import { api } from "../../api";
import { BarChart } from "../../components/Charts";
import { HistoryTable, type HistoryRow } from "../../components/HistoryTable";
import { ErrorBox, Loading, Pill, RoleChip, useAsync } from "../../components/ui";
import { okSplit } from "./OwnerHome";

/** หน้า 7 · ประวัติ (เจ้าของ เห็นทั้งสองฝั่ง) */
export function OwnerHistory({ embedded = false }: { embedded?: boolean }) {
  const months = useAsync(() => api.ownerMonths(), []);
  const [filter, setFilter] = useState<"all" | "electric" | "water" | "unpaid">("all");
  const [who, setWho] = useState<"house" | "tenant" | "owner">("house");
  if (months.loading) return <Loading />;
  const list = months.data ?? [];
  const received = r2(list.reduce((a, m) => a + (m.payment?.amountReceived ?? 0), 0));
  const rows = list
    .flatMap((m) =>
      (["electric", "water"] as const).map((u) => ({ m, u, s: okSplit(m[u].split), p: m[u].period })),
    )
    .filter((x) => x.p)
    .filter((x) => (filter === "all" ? true : filter === "unpaid" ? x.m.payment?.status !== "paid" && !!x.s : x.u === filter))
    .reverse();
  return (
    <div className={embedded ? "stack" : "page"}>
      {!embedded && <RoleChip role="owner" />}
      <div>
        {!embedded && <h1 className="h1">ประวัติ</h1>}
        <div className="muted small">ลูกบ้านโอนค่าน้ำไฟแล้วรวม {baht(received)} บาท</div>
      </div>
      <ErrorBox error={months.error} />
      <div className="chips">
        {([["all", "ทั้งหมด"], ["electric", "ไฟฟ้า"], ["water", "น้ำ"], ["unpaid", "รอยืนยันรับเงิน"]] as const).map(([k, l]) => (
          <button key={k} className={`chip ${filter === k ? "on" : ""}`} onClick={() => setFilter(k)}>{l}</button>
        ))}
      </div>
      <div className="card dark stack">
        <div className="row small"><b className="grow">หน่วยไฟที่ใช้ (kWh)</b></div>
        <BarChart
          data={list.filter((m) => m.electric.period).map((m) => {
            const s = okSplit(m.electric.split);
            return { month: m.month, top: s ? s.tenant.units : null, bottom: s ? s.owner.units : null };
          })}
          topColor="var(--primary)"
          bottomColor="var(--tertiary)"
        />
        <div className="legend"><span><i style={{ background: "var(--primary)" }} />ลูกบ้าน</span><span><i style={{ background: "var(--tertiary)" }} />เจ้าของ</span></div>
      </div>
      <div className="seg" role="tablist" aria-label="ดูตัวเลขของ">
        {([["house", "ทั้งบ้าน"], ["tenant", "ลูกบ้าน"], ["owner", "เจ้าของ"]] as const).map(([k, l]) => (
          <button key={k} className={who === k ? "on" : ""} onClick={() => setWho(k)}>{l}</button>
        ))}
      </div>
      <HistoryTable
        title={`ตารางเทียบรายเดือน · ${who === "house" ? "ทั้งบ้าน (ตามบิล)" : who === "tenant" ? "ส่วนลูกบ้าน" : "ส่วนเจ้าของ"}`}
        csvName={`ค่าน้ำค่าไฟ-${who === "house" ? "ทั้งบ้าน" : who === "tenant" ? "ลูกบ้าน" : "เจ้าของ"}`}
        rows={list.map((m): HistoryRow => {
          const e = okSplit(m.electric.split);
          const w = okSplit(m.water.split);
          const pick = (s: typeof e, fallback: number | null | undefined) => {
            // ป้ายบอกวิธีแบ่งของเดือนนั้น (มุมมองลูกบ้าน / เจ้าของ)
            const tag = !s ? undefined : s.owner.special ? "ยอดตกลง" : s.owner.units == null ? "หารครึ่ง" : undefined;
            // มุมมองทั้งบ้าน = ตัวเลขตามบิลล้วน ๆ ไม่ต้องมีป้าย
            if (who === "house") return { u: s?.totalUnits ?? null, b: s?.total ?? fallback ?? null, tag: undefined };
            const p = s?.[who];
            if (!s || !p) return { u: null, b: null, tag: undefined };
            return { u: p.units ?? (s.totalUnits / 2), b: p.total, tag };
          };
          const pe = pick(e, m.electric.period?.billTotal);
          const pw = pick(w, m.water.period?.billTotal);
          return { month: m.month, eUnits: pe.u, eBaht: pe.b, eTag: pe.tag, wUnits: pw.u, wBaht: pw.b, wTag: pw.tag, paid: who !== "owner" ? m.payment?.status === "paid" : null };
        })}
      />
      <h2 className="h3">รายการ</h2>
      {rows.map(({ m, u, s, p }) => (
        <Link key={`${m.month}-${u}`} to={`/bills?month=${m.month}`} className="card alt stack" style={{ gap: 4, textDecoration: "none", color: "inherit" }}>
          <div className="row">
            <span className="grow xs" style={{ fontWeight: 600, color: u === "electric" ? "var(--primary)" : "var(--secondary)" }}>
              {u === "electric" ? "ค่าไฟ" : "ค่าน้ำ"} · {monthLabel(m.month)}
            </span>
            {!s ? <Pill tone="warn">ยังแบ่งไม่ได้</Pill> : m.payment?.status === "paid" ? <Pill tone="ok">ได้รับแล้ว</Pill> : <Pill tone="info">รอรับเงิน</Pill>}
          </div>
          <div className="row">
            <span className="grow h3">
              {s ? `${units(s.totalUnits)} → ลูกบ้าน ${s.tenant.units == null ? "หารครึ่ง" : units(s.tenant.units)}` : m[u].split && !m[u].split!.ok ? (m[u].split as { reason: string }).reason : "–"}
            </span>
            <span className="num h3">{s ? baht(s.tenant.total) : baht(p?.billTotal)}</span>
          </div>
          <span className="xs muted">{p?.note ?? ""}</span>
        </Link>
      ))}
    </div>
  );
}
