import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { baht, monthLabel, r2, thaiDate, units, type TenantMonth } from "@baanbill/core";
import { api, copyText } from "../../api";
import { UtilitySection } from "../../components/BillCards";
import { BillPhotoButton } from "../../components/BillPhoto";
import { HistoryTable } from "../../components/HistoryTable";
import { BarChart } from "../../components/Charts";
import { Icon } from "../../components/Icon";
import { Blob, ErrorBox, IconBox, Loading, Pill, RoleChip, useAsync, useToast } from "../../components/ui";

const latest = (list: TenantMonth[]) => [...list].reverse().find((m) => m.total != null) ?? list[list.length - 1] ?? null;

function payPill(m: TenantMonth) {
  if (!m.payment) return <Pill tone="info">รอบิล</Pill>;
  if (m.payment.status === "paid") return <Pill tone="ok">จ่ายแล้ว</Pill>;
  if (m.payment.status === "partial") {
    const p = m.payment;
    const pend = (["electric", "water"] as const).filter((u) => p.parts?.[u] && p.parts[u]!.status !== "paid").map((u) => (u === "electric" ? "ค่าไฟ" : "ค่าน้ำ"));
    return <Pill tone="warn">ค้าง{pend.join(" + ")} {baht(r2(p.amountDue - (p.amountReceived ?? 0)))}</Pill>;
  }
  return <Pill tone="info">รอเจ้าของยืนยัน</Pill>;
}

/** หน้า 8 · หน้าหลักลูกบ้าน */
export function TenantHome() {
  const toast = useToast();
  const months = useAsync(() => api.tenantMonths(), []);
  const mine = useAsync(() => api.readings(), []);
  if (months.loading) return <Loading />;
  if (months.error) return <ErrorBox error={months.error} />;
  const m = latest(months.data ?? []);
  if (!m) return <div className="empty">ยังไม่มีบิล</div>;
  const retake = mine.data?.find((r) => r.status === "retake");
  const pending = mine.data?.filter((r) => r.status === "pending").length ?? 0;
  return (
    <div className="page wide">
      <div className="row">
        <IconBox name="home" bg="var(--secondary)" color="#fff" size={56} radius={28} />
        <div className="grow">
          <h1 className="h2">ค่าน้ำค่าไฟของคุณ</h1>
          <div className="small muted">รอบบิล {monthLabel(m.month, true)}</div>
        </div>
      </div>
      <div className="row wrap">
        <RoleChip role="tenant" />
        {m.dueDate && <span className="pill" style={{ background: "var(--ink)", color: "#fff" }}>ครบกำหนด {thaiDate(m.dueDate)}</span>}
        {payPill(m)}
      </div>
      <div className="grid-2">
        <div className="stack" style={{ gap: 16 }}>
          <div className="card dark lg stack">
            <Blob size={100} color="var(--secondary)" x="82%" y={-30} />
            <div className="cols-3">
              {[
                [units(m.electric.share?.units ?? null), "หน่วยไฟ", "#fff"],
                [baht(m.water.share?.total), "ค่าน้ำ", "#fff"],
                [baht(m.total), "ยอดโอน", "var(--primary)"],
              ].map(([v, l, c]) => (
                <div key={l} className="stack" style={{ gap: 0 }}>
                  <span className="num h2" style={{ color: c }}>{v}</span>
                  <span className="xs" style={{ opacity: 0.75 }}>{l}</span>
                </div>
              ))}
            </div>
          </div>
          {retake && (
            <Link to="/capture" className="card soft-error row" style={{ textDecoration: "none", color: "inherit" }}>
              <IconBox name="camera" bg="var(--error)" color="#fff" size={44} radius={22} />
              <div className="grow"><div className="h3">เจ้าของขอให้ถ่ายใหม่</div><div className="xs">{retake.reviewNote ?? "รูปไม่ชัดหรือเลขไม่ตรง"}</div></div>
              <Icon name="chevronRight" />
            </Link>
          )}
          <Link to="/capture" className="card soft-tertiary row" style={{ textDecoration: "none", color: "inherit" }}>
            <IconBox name="camera" bg="var(--ink)" color="#fff" size={44} radius={22} />
            <div className="grow">
              <div className="h3">ช่วยถ่ายมิเตอร์ย่อยรอบนี้</div>
              <div className="xs">{pending ? `ส่งแล้ว ${pending} รูป · รอเจ้าของตรวจ` : "เจ้าของไม่อยู่บ้าน · ถ่ายประมาณวันที่ 22"}</div>
            </div>
            <Icon name="chevronRight" />
          </Link>
        </div>
        <div className="stack">
          <TenantBillDetail m={m} compact />
          <button className="btn dark block" onClick={async () => (await copyText(baht(m.total).replace(/,/g, ""))) && toast(`คัดลอก ${baht(m.total)} แล้ว`)}>
            <Icon name="copy" size={18} /> คัดลอกยอด {baht(m.total)}
          </button>
          <div className="card soft-tertiary row top small">
            <Icon name="clock" size={18} />
            โอนแล้วไม่ต้องกดอะไร ส่งสลิปใน LINE ตามปกติ เจ้าของจะเช็คแล้วกดยืนยัน สถานะจะเปลี่ยนเป็น "จ่ายแล้ว"
          </div>
        </div>
      </div>
    </div>
  );
}

function TenantBillDetail({ m, compact }: { m: TenantMonth; compact?: boolean }) {
  const parts = (["electric", "water"] as const).map((u) => ({ u, d: m[u] }));
  return (
    <div className="stack">
      {!compact && <h2 className="h2">รายละเอียด</h2>}
      {parts.map(({ u, d }) =>
        d.share ? (
          <UtilitySection key={u} utility={u} share={d.share} avgRate={d.avgRate} ftRate={d.ftRate} serviceTotal={d.serviceTotal ?? 0} mainUnits={d.mainUnits} subUnits={d.subUnits} who="tenant" />
        ) : (
          <div key={u} className="card alt small">{u === "electric" ? "ค่าไฟ" : "ค่าน้ำ"}: {d.reason}</div>
        ),
      )}
    </div>
  );
}

/** หน้า 11 (มุมลูกบ้าน) · บิลของฉัน */
export function TenantBills() {
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const months = useAsync(() => api.tenantMonths(), []);
  const list = months.data ?? [];
  const m = useMemo(() => list.find((x) => x.month === params.get("month")) ?? latest(list), [list, params]);
  if (months.loading) return <Loading />;
  if (!m) return <div className="empty">ยังไม่มีบิล</div>;
  return (
    <div className="page">
      <div className="row"><RoleChip role="tenant" /><span className="grow" />{payPill(m)}</div>
      <div className="chips">
        {list.slice(-4).map((x) => (
          <button key={x.month} className={`chip ${x.month === m.month ? "on" : ""}`} onClick={() => setParams({ month: x.month })}>{monthLabel(x.month)}</button>
        ))}
      </div>
      <div>
        <div className="muted small">ยอดที่ต้องโอน</div>
        <h1 className="h1" style={{ fontSize: 28 }}>รอบบิล {monthLabel(m.month, true)}</h1>
      </div>
      <div className="card dark lg stack" style={{ gap: 2 }}>
        <Blob size={120} color="var(--primary)" x="80%" y={-40} />
        <span className="small" style={{ opacity: 0.8 }}>รวมทั้งสิ้น{m.dueDate ? " · โอนภายใน " + thaiDate(m.dueDate) : ""}</span>
        <span className="num" style={{ fontSize: 38, fontWeight: 700, color: "var(--primary)" }}>{baht(m.total)} <span className="small">บาท</span></span>
      </div>
      <TenantBillDetail m={m} />
      {(m.bills?.electric || m.bills?.water) && (
        <div className="cols-2">
          <BillPhotoButton billId={m.bills?.electric} label="รูปบิลค่าไฟ" />
          <BillPhotoButton billId={m.bills?.water} label="รูปบิลค่าน้ำ" />
        </div>
      )}
      <Link className="btn block" to="/bill-upload"><Icon name="camera" size={16} /> ส่งรูปบิลค่าน้ำค่าไฟ</Link>
      <button className="btn dark block" onClick={async () => (await copyText(baht(m.total).replace(/,/g, ""))) && toast(`คัดลอก ${baht(m.total)} แล้ว`)}>
        <Icon name="copy" size={18} /> คัดลอกยอด
      </button>
    </div>
  );
}

/** หน้า 16 · ประวัติของฉัน (เห็นเฉพาะส่วนของลูกบ้าน) */
export function TenantHistory({ embedded = false }: { embedded?: boolean }) {
  const months = useAsync(() => api.tenantMonths(), []);
  const [filter, setFilter] = useState<"all" | "waiting" | "paid">("all");
  const [unit, setUnit] = useState<"units" | "baht">("units");
  if (months.loading) return <Loading />;
  const list = (months.data ?? []).filter((m) => m.total != null);
  const paid = r2(list.reduce((a, m) => a + (m.payment?.amountReceived ?? 0), 0));
  const waiting = r2(list.reduce((a, m) => a + (m.payment && m.payment.status !== "paid" ? m.payment.amountDue - (m.payment.amountReceived ?? 0) : 0), 0));
  const shown = list.filter((m) => (filter === "all" ? true : filter === "paid" ? m.payment?.status === "paid" : m.payment?.status !== "paid")).reverse();
  const chartData = list.slice(-6).map((m) => ({ month: m.month, top: unit === "units" ? m.electric.share?.units ?? null : m.total }));
  const last2 = list.slice(-2);
  const delta = last2.length === 2 ? (last2[1].electric.share?.units ?? 0) - (last2[0].electric.share?.units ?? 0) : null;
  return (
    <div className={embedded ? "stack" : "page"}>
      {!embedded && <RoleChip role="tenant" />}
      {!embedded && <h1 className="h1">ประวัติของฉัน</h1>}
      <ErrorBox error={months.error} />
      <div className="card dark lg cols-2">
        <Blob size={90} color="var(--secondary)" x="86%" y={-30} />
        <div><div className="small" style={{ opacity: 0.8 }}>จ่ายแล้ว</div><div className="num h2">{baht(paid)}</div></div>
        <div><div className="small" style={{ opacity: 0.8 }}>รอยืนยัน</div><div className="num h2" style={{ color: "var(--primary)" }}>{baht(waiting)}</div></div>
      </div>
      <div className="card dark stack">
        <div className="row">
          <b className="grow small">ค่าไฟของฉันแต่ละเดือน</b>
          <div className="seg" style={{ background: "var(--dark-2)" }}>
            <button className={unit === "units" ? "on" : ""} style={{ color: unit === "units" ? "var(--ink)" : "#fff" }} onClick={() => setUnit("units")}>หน่วย</button>
            <button className={unit === "baht" ? "on" : ""} style={{ color: unit === "baht" ? "var(--ink)" : "#fff" }} onClick={() => setUnit("baht")}>บาท</button>
          </div>
        </div>
        <BarChart data={chartData} topColor="var(--secondary)" labelFor={(d) => (unit === "baht" ? baht(d.top, 0) : String(d.top))} />
        {delta != null && unit === "units" && (
          <span className="xs" style={{ opacity: 0.8 }}>
            {monthLabel(last2[1].month)} ใช้{delta >= 0 ? "มากกว่า" : "น้อยกว่า"} {monthLabel(last2[0].month)} {Math.abs(delta)} หน่วย
          </span>
        )}
      </div>
      <HistoryTable
        title="ตารางเทียบรายเดือน (ส่วนของฉัน)"
        csvName="ค่าน้ำค่าไฟ-ของฉัน"
        rows={list.map((m) => ({
          month: m.month,
          eUnits: m.electric.share ? m.electric.share.units ?? (m.electric.mainUnits != null ? m.electric.mainUnits / 2 : null) : null,
          eBaht: m.electric.share?.total ?? null,
          eTag: m.electric.share?.special ? "ยอดตกลง" : m.electric.share && m.electric.share.units == null ? "หารครึ่ง" : undefined,
          wUnits: m.water.share ? m.water.share.units ?? (m.water.mainUnits != null ? m.water.mainUnits / 2 : null) : null,
          wBaht: m.water.share?.total ?? null,
          wTag: m.water.share?.special ? "ยอดตกลง" : m.water.share && m.water.share.units == null ? "หารครึ่ง" : undefined,
          paid: m.payment?.status === "paid",
        }))}
      />
      <h2 className="h3">รายการ</h2>
      <div className="chips">
        {([["all", "ทั้งหมด"], ["waiting", "รอยืนยัน"], ["paid", "จ่ายแล้ว"]] as const).map(([k, l]) => (
          <button key={k} className={`chip ${filter === k ? "on" : ""}`} onClick={() => setFilter(k)}>{l}</button>
        ))}
      </div>
      {shown.map((m) => (
        <Link key={m.month} to={`/bills?month=${m.month}`} className="card alt stack" style={{ gap: 6, textDecoration: "none", color: "inherit" }}>
          <div className="row"><span className="grow h3">{monthLabel(m.month)}</span>{payPill(m)}</div>
          {m.electric.share && <div className="row small"><Icon name="zap" size={16} color="var(--primary)" /><span className="grow muted">ค่าไฟ {units(m.electric.share.units)} หน่วย</span><span className="num">{baht(m.electric.share.total)}</span></div>}
          {m.water.share && <div className="row small"><Icon name="droplet" size={16} color="var(--secondary)" /><span className="grow muted">ค่าน้ำ</span><span className="num">{baht(m.water.share.total)}</span></div>}
          <div className="row">
            <span className="grow xs muted">{m.payment?.status === "paid" ? `เจ้าของยืนยันรับเงิน ${thaiDate(m.payment.receivedDate)}` : m.dueDate ? `ครบกำหนด ${thaiDate(m.dueDate)}` : ""}</span>
            <span className="num h3">{baht(m.total)}</span>
            <Icon name="chevronRight" size={18} color="var(--muted)" />
          </div>
        </Link>
      ))}
    </div>
  );
}
