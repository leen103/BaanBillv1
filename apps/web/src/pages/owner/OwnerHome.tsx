import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { baht, monthLabel, units, type OwnerMonth, type SplitOk } from "@baanbill/core";
import { api } from "../../api";
import { Icon } from "../../components/Icon";
import { BigButton, Blob, ErrorBox, IconBox, Loading, Pill, RoleChip, useAsync } from "../../components/ui";
import { useSession } from "../../session";
import { BillQuickCard } from "./Bills";

export const okSplit = (s: OwnerMonth["electric"]["split"]): SplitOk | null => (s && s.ok ? s : null);

export function latestMonth(months: OwnerMonth[]): OwnerMonth | null {
  const ready = months.filter((m) => okSplit(m.electric.split) || okSplit(m.water.split));
  return ready[ready.length - 1] ?? months[months.length - 1] ?? null;
}

/** หน้า 1 · หน้าหลักเจ้าของ (มือถือ) + iPad 2 คอลัมน์ */
export function OwnerHome() {
  const { me } = useSession();
  const months = useAsync(() => api.ownerMonths(), []);
  const pending = useAsync(async () => [...(await api.readings("pending")), ...(await api.bills({ status: "pending" }))], []);
  const [sel, setSel] = useState<string | null>(null);
  const list = months.data ?? [];
  const m = useMemo(() => (sel ? list.find((x) => x.month === sel) ?? null : latestMonth(list)), [sel, list]);

  if (months.loading) return <Loading />;
  if (months.error) return <ErrorBox error={months.error} />;
  if (!m) return <div className="empty">ยังไม่มีบิล · เริ่มจากกรอกบิลแรกในเมนู "บิล"</div>;

  const e = okSplit(m.electric.split);
  const w = okSplit(m.water.split);
  const eTotal = e?.total ?? m.electric.period?.billTotal ?? null;
  const wTotal = w?.total ?? m.water.period?.billTotal ?? null;
  const grand = (eTotal ?? 0) + (wTotal ?? 0);
  const recent = list.slice(-3);
  const nPending = pending.data?.length ?? 0;

  return (
    <div className="page wide">
      <div className="row">
        <div className="grow">
          <div className="muted small">{me?.email}</div>
          <h1 className="h1" style={{ fontSize: 28 }}>รอบบิล {monthLabel(m.month, true)}</h1>
        </div>
        <RoleChip role="owner" />
      </div>
      <div className="chips">
        {recent.map((x) => (
          <button key={x.month} className={`chip ${x.month === m.month ? "on" : ""}`} onClick={() => setSel(x.month)}>
            {monthLabel(x.month)}
          </button>
        ))}
      </div>

      <div className="grid-2">
        <div className="stack" style={{ gap: 16 }}>
          <div className="card dark lg stack" style={{ gap: 4, minHeight: 170 }}>
            <Blob size={170} color="var(--primary)" x="72%" y={-80} />
            <Blob size={96} color="var(--tertiary)" x="86%" y={46} />
            <Blob size={120} color="var(--secondary)" x={-50} y={120} />
            <span className="small" style={{ opacity: 0.85 }}>บิลรวมเดือนนี้ · {monthLabel(m.month)}</span>
            <span className="num" style={{ fontSize: 42, fontWeight: 700 }}>฿{baht(grand)}</span>
            <span className="small" style={{ opacity: 0.85 }}>ไฟ {baht(eTotal)} · น้ำ {baht(wTotal)}</span>
          </div>

          <div className="cols-2">
            {[
              { icon: "arrowUp" as const, label: "ลูกบ้านโอนให้", v: m.tenantTotal, c: "var(--success)", bg: "var(--success-soft)" },
              { icon: "arrowDown" as const, label: "ส่วนของเรา", v: m.ownerTotal, c: "var(--error)", bg: "var(--error-soft)" },
            ].map((x) => (
              <div className="card row" key={x.label}>
                <IconBox name={x.icon} bg={x.bg} color={x.c} size={40} radius={20} />
                <div className="grow">
                  <div className="xs muted">{x.label}</div>
                  <div className="num h2">{baht(x.v)}</div>
                </div>
              </div>
            ))}
          </div>

          <div className="row between">
            <h2 className="h2">แยกตามบิล</h2>
            <Link className="chip" to={`/bills?month=${m.month}`}>ดูบิล</Link>
          </div>
          <div className="cols-3">
            <Link className="tile primary" to={`/bill/electric/${m.month}`}>
              <span className="no">1</span>
              <span className="small">ค่าไฟ</span>
              <span className="num h2">{baht(eTotal)}</span>
            </Link>
            <Link className="tile secondary" to={`/bill/water/${m.month}`}>
              <span className="no">2</span>
              <span className="small">ค่าน้ำ</span>
              <span className="num h2">{baht(wTotal)}</span>
            </Link>
            <div className="tile tertiary">
              <span className="no">3</span>
              <span className="small">หน่วยที่ใช้</span>
              <span className="unit-line e" aria-label={`ไฟ ${units(e?.totalUnits ?? null)} หน่วย`}><Icon name="zap" size={16} /><b className="num">{units(e?.totalUnits ?? null)}</b><small>หน่วย</small></span>
              <span className="unit-line w" aria-label={`น้ำ ${units(w?.totalUnits ?? null)} ลบ.ม.`}><Icon name="droplet" size={16} /><b className="num">{units(w?.totalUnits ?? null)}</b><small>ลบ.ม.</small></span>
            </div>
          </div>
          {!e && m.electric.split && !m.electric.split.ok && <Pill tone="warn">ค่าไฟ: {m.electric.split.reason}</Pill>}
          {!w && m.water.split && !m.water.split.ok && <Pill tone="warn">ค่าน้ำ: {m.water.split.reason}</Pill>}
        </div>

        <div className="stack">
          {nPending > 0 && (
            <Link to="/review" className="card soft-primary row" style={{ textDecoration: "none", color: "inherit" }}>
              <IconBox name="image" bg="var(--primary)" color="#fff" size={44} radius={22} />
              <div className="grow">
                <div className="h3">ลูกบ้านส่งรูปมา {nPending} รายการ</div>
                <div className="xs">ตรวจแล้วอนุมัติก่อนคำนวณบิล</div>
              </div>
              <Icon name="chevronRight" />
            </Link>
          )}
          <Link to="/capture" className="card soft-tertiary row" style={{ textDecoration: "none", color: "inherit" }}>
            <IconBox name="camera" bg="var(--ink)" color="#fff" size={44} radius={22} />
            <div className="grow">
              <div className="h3">ถ่ายมิเตอร์ย่อยรอบถัดไป</div>
              <div className="xs">ถ่ายวันเดียวกับที่ PEA อ่าน (ประมาณวันที่ 22)</div>
            </div>
            <Icon name="chevronRight" />
          </Link>
          <BillQuickCard m={m} who="tenant" />
          <BillQuickCard m={m} who="owner" />
          <BigButton label="ส่งบิลให้ลูกบ้าน" sub="คัดลอกข้อความไปวางใน LINE" to={`/bills?month=${m.month}&share=1`} />
        </div>
      </div>
    </div>
  );
}
