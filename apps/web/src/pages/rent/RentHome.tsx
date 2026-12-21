import { useState } from "react";
import { Link } from "react-router-dom";
import { baht, monthLabel, prevMonth, thaiDate, type RentBill, type SplitOk } from "@baanbill/core";
import { api } from "../../api";
import { Icon } from "../../components/Icon";
import { MonthStepper, remaining, rentState, Steps, unitSub, UtilitySplitCard } from "../../components/Rent";
import { Blob, ErrorBox, IconBox, Loading, Pill, useAsync } from "../../components/ui";
import { BellButton } from "../../components/Bell";

const nowMonth = () => {
  const d = new Date(Date.now() + 7 * 3600_000);
  return `${d.getUTCFullYear() + 543}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};
/** หัวข้อหน้าให้ตรงกับเดือนที่ดูอยู่ (เดิมขึ้น "เดือนนี้" ทั้งที่เป็นรอบเดือนหน้า) */
const headline = (m: string) => (m === nowMonth() ? "เดือนนี้" : m > nowMonth() ? "รอบถัดไป" : "ย้อนหลัง");

const ok = (s: unknown): SplitOk | null => (s && (s as SplitOk).ok ? (s as SplitOk) : null);

function UpcomingBanner({ b }: { b: RentBill }) {
  if (!b.upcoming.length) return null;
  return (
    <div className="stack" style={{ gap: 8 }}>
      {b.upcoming.map((u) => (
        <div key={u.house} className="card soft-tertiary row">
          <IconBox name="bell" bg="#fff" color="var(--primary)" size={40} radius={20} />
          <div className="grow">
            <b className="small">ค่าเช่าบ้าน {u.house} ปรับเป็น {baht(u.amount, 0)} บาท</b>
            <div className="xs muted">ตั้งแต่ {monthLabel(u.fromMonth, true)}{u.previous != null ? ` · จากเดิม ${baht(u.previous, 0)}` : ""}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

/** A · หน้าหลักลูกบ้าน = เดือนนี้ต้องทำอะไร 1 อย่าง (โอนค่าเช่า) + บิลน้ำไฟไว้ตรวจ */
export function TenantRentHome() {
  const [month, setMonth] = useState<string | undefined>();
  const rent = useAsync(() => api.rent(month), [month]);
  const months = useAsync(() => api.tenantMonths(), []);
  const mine = useAsync(() => api.readings(), []);
  const b = rent.data;
  if (rent.loading && !b) return <Loading />;
  if (rent.error) return <ErrorBox error={rent.error} />;
  if (!b) return null;
  const h147 = b.houses.find((h) => h.deductUtilities);
  const dm = h147?.deduct?.month ?? prevMonth(b.month);
  const um = months.data?.find((m) => m.month === dm) ?? null;
  const left = remaining(b);
  const st = rentState(b);
  const allPaid = st.label === "ชำระแล้ว";
  const pending = b.houses.some((h) => h.status === "pending");
  const ownerTotal = (h147?.deduct?.electric ?? 0) + (h147?.deduct?.water ?? 0);
  const has = (u: "electric" | "water") => !!um && um[u].reason !== "ยังไม่มีบิล";
  const retake = mine.data?.find((r) => r.status === "retake");

  return (
    <div className="page wide">
      <div className="row between top">
        <div>
          <div className="small muted">บ้าน {b.houses.map((h) => h.house).join(" · ")}</div>
          <h1 className="h1">{headline(b.month)}</h1>
        </div>
        <BellButton />
      </div>
      <MonthStepper month={b.month} months={b.months} onChange={setMonth} />
      <div className="grid-2">
        <div className="stack" style={{ gap: 16 }}>
          <div className="card dark lg stack hero" style={{ gap: 10 }}>
            <Blob size={150} color="var(--secondary)" x="74%" y={-70} />
            <div className="row" style={{ gap: 8 }}>
              <span className={`pill ${allPaid ? "ok" : pending ? "info" : "warn"}`}>{allPaid ? "ชำระแล้ว" : pending ? "รอเจ้าของตรวจ" : "ต้องทำ"}</span>
              <span className="xs" style={{ opacity: 0.7 }}>{allPaid ? "ครบทุกหลังแล้ว" : `ภายใน ${thaiDate(b.dueDate)}`}</span>
            </div>
            <span className="small" style={{ opacity: 0.85 }}>{allPaid ? `ค่าเช่า ${monthLabel(b.month)}` : `โอนค่าเช่า ${monthLabel(b.month)} · ${b.houses.filter((h) => h.status !== "paid").length} หลัง`}</span>
            <span className="num" style={{ fontSize: 44, fontWeight: 700, lineHeight: 1.1 }}>{baht(allPaid ? b.paid : left)} <small style={{ fontSize: 16 }}>บาท</small></span>
            {h147?.deduct?.ready && ownerTotal > 0 && (
              <span className="pill" style={{ background: "var(--dark-2)", color: "#fff", alignSelf: "flex-start" }}><Icon name="check" size={14} color="var(--primary)" /> หักส่วนน้ำไฟของเจ้าของให้แล้ว {baht(ownerTotal)}</span>
            )}
            {left == null && !allPaid && <span className="xs" style={{ opacity: 0.8 }}>บ้าน 26/147 รอบิลน้ำไฟ {monthLabel(dm)} ก่อน จึงจะคิดยอดได้</span>}
            <Link to={`/rent?month=${b.month}`} className="btn primary block big">{allPaid ? "ดูบิลค่าเช่า" : "ดูบิลค่าเช่า & แนบสลิป"} <Icon name="arrowRight" size={18} /></Link>
          </div>
          <Steps steps={[
            { label: "บิลน้ำไฟ", done: has("electric") && has("water") },
            { label: "มิเตอร์ย่อย", done: um?.electric.subUnits != null && um?.water.subUnits != null },
            { label: "คิดยอด", done: !!h147?.deduct?.ready },
            { label: "โอนค่าเช่า", done: allPaid },
          ]} />
          <UpcomingBanner b={b} />
          {retake && (
            <Link to="/capture" className="card soft-error row link-card">
              <IconBox name="camera" bg="var(--error)" color="#fff" size={44} radius={22} />
              <div className="grow"><div className="h3">เจ้าของขอให้ถ่ายใหม่</div><div className="xs">{retake.reviewNote ?? "รูปไม่ชัดหรือเลขไม่ตรง"}</div></div>
              <Icon name="chevronRight" />
            </Link>
          )}
        </div>
        <div className="stack">
          <div>
            <h2 className="h2">บิลน้ำไฟ (คุณจ่ายเอง)</h2>
            <div className="xs muted">ไว้ตรวจว่าส่วนของเจ้าของที่หักมาจากไหน</div>
          </div>
          {um ? (["electric", "water"] as const).map((u) => {
            const d = um[u];
            const own = u === "electric" ? h147?.deduct?.electric ?? null : h147?.deduct?.water ?? null;
            const t = d.share?.total ?? null;
            return d.share ? (
              <UtilitySplitCard key={u} utility={u} month={dm} total={t != null && own != null ? t + own : null} tenant={t} owner={own}
                sub={unitSub(u, d.mainUnits, u === "water" && um.water.share && own === 300 ? "เจ้าของจ่าย 300 ตามที่ตกลง" : undefined)} to={`/bills?month=${dm}`} />
            ) : <div key={u} className="card alt small">{u === "electric" ? "ค่าไฟ" : "ค่าน้ำ"} บิล {monthLabel(dm)}: {d.reason}</div>;
          }) : <div className="card alt small">ยังไม่มีบิลน้ำไฟ {monthLabel(dm)}</div>}
          {h147?.deduct?.ready && (
            <Link to={`/rent?month=${b.month}`} className="card soft-primary row link-card">
              <div className="stack" style={{ gap: 0 }}><span className="xs muted">ส่วนเจ้าของ</span><b className="num h2" style={{ color: "var(--primary)" }}>{baht(ownerTotal)}</b></div>
              <Icon name="arrowRight" color="var(--primary)" />
              <div className="grow stack" style={{ gap: 0 }}><span className="xs muted">หักในบิลค่าเช่า</span><b className="small">บ้าน {h147.house} · {monthLabel(b.month)}</b></div>
              <Icon name="chevronRight" />
            </Link>
          )}
          <Link to="/capture" className="card soft-tertiary row link-card">
            <IconBox name="camera" bg="var(--ink)" color="#fff" size={44} radius={22} />
            <div className="grow"><div className="h3">ช่วยถ่ายมิเตอร์ย่อยรอบนี้</div><div className="xs">ถ่ายประมาณวันที่ 22 · ส่งรูปบิลค่าน้ำค่าไฟได้ที่ปุ่มกล้อง</div></div>
            <Icon name="chevronRight" />
          </Link>
        </div>
      </div>
    </div>
  );
}

/** D · หน้าหลักเจ้าของ = รายรับค่าเช่าเดือนนี้ + สิ่งที่ต้องทำ + บิลน้ำไฟที่หักแล้ว */
export function OwnerRentHome() {
  const [month, setMonth] = useState<string | undefined>();
  const rent = useAsync(() => api.rent(month), [month]);
  const months = useAsync(() => api.ownerMonths(), []);
  const pending = useAsync(async () => [...(await api.readings("pending")), ...(await api.bills({ status: "pending" }))], []);
  const b = rent.data;
  if (rent.loading && !b) return <Loading />;
  if (rent.error) return <ErrorBox error={rent.error} />;
  if (!b) return null;
  const dm = b.houses.find((h) => h.deductUtilities)?.deduct?.month ?? prevMonth(b.month);
  const um = months.data?.find((m) => m.month === dm) ?? null;
  // 1 สลิปจ่ายได้หลายหลัง → แสดงครั้งเดียว
  const slips = b.houses.filter((h) => h.status === "pending" && h.slip).map((h) => h.slip!).filter((x, i, a) => a.findIndex((y) => y.id === x.id) === i);
  const nPend = pending.data?.length ?? 0;
  const pct = b.total ? Math.min(100, (b.paid / b.total) * 100) : 0;
  const h147 = b.houses.find((h) => h.deductUtilities && h.status !== "paid");
  const blocked = h147?.deduct && !h147.deduct.ready ? h147.deduct : null;
  const todayISO = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
  const overdue = b.dueDate < todayISO ? b.houses.filter((h) => h.status === "unpaid" && h.rent != null) : [];
  // มิเตอร์ย่อยของบิลรอบนี้ถ่ายแล้วหรือยัง (ถ่ายแล้ว → ไม่ต้องเตือน)
  const needSub = !um || um.electric.period?.subCur == null || um.water.period?.subCur == null;

  return (
    <div className="page wide">
      <div className="row between top">
        <div>
          <div className="small muted">เจ้าของ · {b.houses.length} หลัง</div>
          <h1 className="h1">{headline(b.month)}</h1>
        </div>
        <BellButton />
      </div>
      <MonthStepper month={b.month} months={b.months} onChange={setMonth} />
      <div className="grid-2">
        <div className="stack" style={{ gap: 16 }}>
          <Link to={`/rent?month=${b.month}`} className="card dark lg stack hero link-card" style={{ gap: 10 }}>
            <Blob size={150} color="var(--tertiary)" x="76%" y={-70} />
            <span className="small" style={{ opacity: 0.85 }}>รายรับค่าเช่า {monthLabel(b.month)} · ครบกำหนด {thaiDate(b.dueDate)}</span>
            <span className="num" style={{ fontSize: 40, fontWeight: 700, lineHeight: 1.1 }}>{baht(b.paid)} <small style={{ fontSize: 16, opacity: 0.7 }}>/ {b.total != null ? baht(b.total) : `${baht(b.houses.reduce((a, h) => a + (h.net ?? 0), 0))} + รอคิดยอด`}</small></span>
            <div className="progress dark"><span style={{ width: `${pct}%` }} /></div>
            <div className="row wrap" style={{ gap: 8 }}>
              {b.houses.map((h) => (
                <span key={h.house} className={`pill ${h.status === "paid" ? "ok" : h.status === "pending" ? "warn" : ""}`} style={h.status === "unpaid" ? { background: "var(--dark-2)", color: "#fff" } : undefined}>
                  {h.house} · {h.status === "paid" ? "ได้รับแล้ว ✓" : h.status === "pending" ? "สลิปรอตรวจ" : h.net == null ? "รอบิลน้ำไฟ" : "ยังไม่โอน"}
                </span>
              ))}
            </div>
          </Link>
          <h2 className="h2">ต้องทำ</h2>
          {slips.map((sl) => (
            <Link key={sl.id} to={`/rent?month=${b.month}`} className="card soft-success row link-card">
              <IconBox name="check" bg="var(--ink)" color="#fff" size={44} radius={22} />
              <div className="grow"><div className="h3">ตรวจสลิปค่าเช่า {sl.houses.join(" + ")}</div><div className="xs">{sl.amount != null ? `${baht(sl.amount)} · ` : ""}ส่งมา {thaiDate(sl.createdAt)}</div></div>
              <Icon name="chevronRight" />
            </Link>
          ))}
          {nPend > 0 && (
            <Link to="/review" className="card soft-primary row link-card">
              <IconBox name="image" bg="var(--primary)" color="#fff" size={44} radius={22} />
              <div className="grow"><div className="h3">ลูกบ้านส่งรูปมา {nPend} รายการ</div><div className="xs">ตรวจแล้วอนุมัติก่อนคำนวณบิล</div></div>
              <Icon name="chevronRight" />
            </Link>
          )}
          {overdue.length > 0 && (
            <Link to={`/rent?month=${b.month}`} className="card soft-error row link-card">
              <IconBox name="clock" bg="var(--error)" color="#fff" size={44} radius={22} />
              <div className="grow"><div className="h3">ค่าเช่า {monthLabel(b.month)} เลยกำหนดแล้ว</div><div className="xs">{overdue.map((h) => h.house).join(" + ")} ยังไม่ได้รับ · ถ้ารับแล้วนอกแอป กดยืนยันย้อนหลังได้</div></div>
              <Icon name="chevronRight" />
            </Link>
          )}
          {blocked && (
            <Link to="/bill-upload" className="card soft-error row link-card">
              <IconBox name={blocked.electric == null ? "zap" : "droplet"} bg="var(--error)" color="#fff" size={44} radius={22} />
              <div className="grow"><div className="h3">บิล{[blocked.electric == null ? "ไฟ" : "", blocked.water == null ? "น้ำ" : ""].filter(Boolean).join(" / ")} {monthLabel(blocked.month)} ยังไม่มี</div><div className="xs">ค่าเช่า 26/147 รอบ {monthLabel(b.month)} ยังคิดยอดไม่ได้ · ถ่ายหรือกรอกบิล</div></div>
              <Icon name="chevronRight" />
            </Link>
          )}
          {!b.promptpay.ready && (
            <Link to="/settings" className="card alt row link-card">
              <IconBox name="qr" bg="#113566" color="#fff" size={44} radius={22} />
              <div className="grow"><div className="h3">ตั้งค่าพร้อมเพย์รับค่าเช่า</div><div className="xs">ลูกบ้านจะสแกน QR ที่มียอดได้เลย</div></div>
              <Icon name="chevronRight" />
            </Link>
          )}
          {needSub && (
            <Link to="/capture" className="card soft-tertiary row link-card">
              <IconBox name="camera" bg="var(--ink)" color="#fff" size={44} radius={22} />
              <div className="grow"><div className="h3">ถ่ายมิเตอร์ย่อย {monthLabel(dm)}</div><div className="xs">ถ่ายวันเดียวกับที่ PEA จดมิเตอร์ (ประมาณวันที่ 22)</div></div>
              <Icon name="chevronRight" />
            </Link>
          )}
          {!slips.length && nPend === 0 && !blocked && !overdue.length && b.promptpay.ready && !needSub && (
            <div className="card alt row small"><Icon name="check" color="var(--success)" /> ไม่มีอะไรค้าง · รอลูกบ้านโอนค่าเช่า</div>
          )}
        </div>
        <div className="stack">
          <div className="row between top">
            <div className="grow">
              <h2 className="h2">บิลน้ำไฟ {monthLabel(dm)}</h2>
              <div className="xs muted">ส่วนเราหักในค่าเช่า {monthLabel(b.month)} · ลูกบ้านจ่าย PEA / กปภ. เต็มบิล</div>
            </div>
            <Link className="chip" style={{ whiteSpace: "nowrap" }} to={`/bills?month=${dm}`}>ดูบิล</Link>
          </div>
          {um ? (["electric", "water"] as const).map((u) => {
            const s = ok(um[u].split);
            const p = um[u].period;
            return s ? (
              <UtilitySplitCard key={u} utility={u} month={dm} total={s.total} tenant={s.tenant.total} owner={s.owner.total} ownerLabel="ส่วนเรา"
                sub={unitSub(u, s.totalUnits, u === "water" && p?.ownerFixed != null ? `ตกลง ${baht(p.ownerFixed, 0)}` : undefined)} to={`/bill/${u}/${dm}`} />
            ) : (
              <Link key={u} to={`/bill/${u}/${dm}`} className="card alt row link-card small">
                <Icon name={u === "electric" ? "zap" : "droplet"} /> <span className="grow">{u === "electric" ? "ค่าไฟ" : "ค่าน้ำ"} บิล {monthLabel(dm)}: {um[u].split && !um[u].split!.ok ? (um[u].split as { reason: string }).reason : "ยังไม่มีบิล"}</span>
                <Pill tone="warn">กรอก</Pill>
              </Link>
            );
          }) : <Link to="/bill-upload" className="card alt row link-card small"><Icon name="receipt" /> <span className="grow">ยังไม่มีบิลน้ำไฟ {monthLabel(dm)} · ถ่ายบิลเลย</span><Icon name="chevronRight" /></Link>}
        </div>
      </div>
    </div>
  );
}
