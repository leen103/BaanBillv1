import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { baht, monthLabel, r2, r3, units } from "@baanbill/core";
import { Icon } from "./Icon";

export interface HistoryRow {
  month: string;
  eUnits: number | null;
  eBaht: number | null;
  wUnits: number | null;
  wBaht: number | null;
  /** ป้ายเล็กใต้ตัวเลขหน่วย เช่น "หารครึ่ง" */
  eTag?: string;
  wTag?: string;
  paid?: boolean | null;
}

const yearOf = (month: string) => month.slice(0, 4);
const sum = (xs: (number | null)[]) => (xs.some((x) => x != null) ? xs.reduce<number>((a, x) => a + (x ?? 0), 0) : null);
const total = (r: HistoryRow) => (r.eBaht == null && r.wBaht == null ? null : r2((r.eBaht ?? 0) + (r.wBaht ?? 0)));

/** เปลี่ยนจากเดือนก่อน (ลูกศร + %) */
function Delta({ cur, prev }: { cur: number | null; prev: number | null }) {
  if (cur == null || prev == null || prev === 0) return null;
  const pct = Math.round(((cur - prev) / prev) * 100);
  if (Math.abs(pct) > 300) return null; // เดือนก่อนข้อมูลไม่ครบ เทียบไม่ได้
  if (pct === 0) return <span className="delta same">0%</span>;
  return <span className={`delta ${pct > 0 ? "up" : "down"}`}>{pct > 0 ? "▲" : "▼"}{Math.abs(pct)}%</span>;
}

/** ตารางเทียบรายเดือน · กรองตามปี · ดาวน์โหลด CSV */
export function HistoryTable({ rows, title, csvName }: { rows: HistoryRow[]; title: string; csvName: string }) {
  const years = useMemo(() => [...new Set(rows.map((r) => yearOf(r.month)))].sort().reverse(), [rows]);
  const [year, setYear] = useState<string>("all");
  const shown = rows.filter((r) => year === "all" || yearOf(r.month) === year).sort((a, b) => a.month.localeCompare(b.month));
  const withData = shown.filter((r) => total(r) != null);
  const sums = {
    eUnits: sum(shown.map((r) => r.eUnits)),
    eBaht: sum(shown.map((r) => r.eBaht)),
    wUnits: sum(shown.map((r) => r.wUnits)),
    wBaht: sum(shown.map((r) => r.wBaht)),
    total: sum(shown.map(total)),
  };
  const n = withData.length || 1;
  const avg = (x: number | null) => (x == null ? null : x / n);

  const downloadCsv = () => {
    const head = ["เดือน", "ไฟ (หน่วย)", "ค่าไฟ (บาท)", "น้ำ (ลบ.ม.)", "ค่าน้ำ (บาท)", "รวม (บาท)"];
    const lines = shown.map((r) => [monthLabel(r.month, true), r.eUnits == null ? "" : r.eTag ? `${r.eUnits} (${r.eTag})` : r.eUnits, r.eBaht ?? "", r.wUnits == null ? "" : r.wTag ? `${r.wUnits} (${r.wTag})` : r.wUnits, r.wBaht ?? "", total(r) ?? ""]);
    lines.push(["รวม", sums.eUnits ?? "", sums.eBaht == null ? "" : r2(sums.eBaht), sums.wUnits == null ? "" : r3(sums.wUnits), sums.wBaht == null ? "" : r2(sums.wBaht), sums.total == null ? "" : r2(sums.total)]);
    const csv = "\uFEFF" + [head, ...lines].map((l) => l.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = `${csvName}-${year === "all" ? "ทั้งหมด" : year}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="card stack" style={{ gap: 12 }}>
      <div className="row">
        <b className="grow">{title}</b>
        <button className="btn" style={{ minHeight: 36, padding: "6px 12px" }} onClick={downloadCsv}><Icon name="arrowDown" size={16} /> CSV</button>
      </div>
      <div className="chips">
        <button className={`chip ${year === "all" ? "on" : ""}`} onClick={() => setYear("all")}>ทุกปี</button>
        {years.map((y) => (
          <button key={y} className={`chip ${year === y ? "on" : ""}`} onClick={() => setYear(y)}>ปี {y}</button>
        ))}
      </div>
      <div className="table-wrap">
        <table className="htable">
          <thead>
            <tr>
              <th>เดือน</th>
              <th className="e">ไฟ<br /><span>หน่วย</span></th>
              <th className="e">ค่าไฟ<br /><span>บาท</span></th>
              <th className="w">น้ำ<br /><span>ลบ.ม.</span></th>
              <th className="w">ค่าน้ำ<br /><span>บาท</span></th>
              <th>รวม<br /><span>บาท</span></th>
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 && <tr><td colSpan={6} className="muted">ไม่มีข้อมูล</td></tr>}
            {shown.map((r, i) => {
              const prev = i > 0 ? shown[i - 1] : null;
              return (
                <tr key={r.month}>
                  <td><Link to={`/bills?month=${r.month}`}>{monthLabel(r.month)}</Link>{r.paid && <span className="paid-dot" title="จ่ายแล้ว" />}</td>
                  <td className="num">{units(r.eUnits)}<Delta cur={r.eUnits} prev={prev?.eUnits ?? null} />{r.eTag && <span className="utag">{r.eTag}</span>}</td>
                  <td className="num">{baht(r.eBaht)}</td>
                  <td className="num">{units(r.wUnits)}<Delta cur={r.wUnits} prev={prev?.wUnits ?? null} />{r.wTag && <span className="utag">{r.wTag}</span>}</td>
                  <td className="num">{baht(r.wBaht)}</td>
                  <td className="num strong">{baht(total(r))}<Delta cur={total(r)} prev={prev ? total(prev) : null} /></td>
                </tr>
              );
            })}
          </tbody>
          {shown.length > 0 && (
            <tfoot>
              <tr>
                <td>รวม</td>
                <td className="num">{units(sums.eUnits)}</td>
                <td className="num">{baht(sums.eBaht)}</td>
                <td className="num">{units(sums.wUnits == null ? null : r3(sums.wUnits))}</td>
                <td className="num">{baht(sums.wBaht)}</td>
                <td className="num strong">{baht(sums.total)}</td>
              </tr>
              <tr className="avg">
                <td>เฉลี่ย/เดือน</td>
                <td className="num">{units(avg(sums.eUnits) == null ? null : Math.round(avg(sums.eUnits)!))}</td>
                <td className="num">{baht(avg(sums.eBaht))}</td>
                <td className="num">{units(avg(sums.wUnits) == null ? null : r3(avg(sums.wUnits)!))}</td>
                <td className="num">{baht(avg(sums.wBaht))}</td>
                <td className="num strong">{baht(avg(sums.total))}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      <span className="xs muted">▲▼ = เทียบกับเดือนก่อนหน้า (ไม่แสดงถ้าเดือนก่อนเป็น 0 หรือต่างกันเกิน 3 เท่า) · กดชื่อเดือนเพื่อดูบิล · บนมือถือเลื่อนตารางไปทางขวาได้</span>
    </div>
  );
}
