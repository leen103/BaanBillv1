import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { baht, DEFAULT_TARIFFS, monthLabel, splitElectric, splitWater, units, type Period, type Utility } from "@baanbill/core";
import { api, ApiError } from "../../api";
import { Icon } from "../../components/Icon";
import { BackButton, BigButton, ErrorBox, Loading, Pill, Toggle, useAsync, useToast } from "../../components/ui";

type Form = Record<string, string>;
const num = (v: string | undefined): number | null => (v == null || v.trim() === "" ? null : Number(v.replace(/,/g, "")));
const str = (v: number | string | null | undefined) => (v == null ? "" : String(v));

/** หน้า 5 · กรอกบิล PEA / กปภ. */
export function BillEntry() {
  const { utility = "electric", month = "" } = useParams<{ utility: Utility; month: string }>();
  const nav = useNavigate();
  const toast = useToast();
  const isE = utility === "electric";
  const settings = useAsync(() => api.settings(), []);
  const period = useAsync(
    () => api.period(utility as Utility, month).catch((e) => (e instanceof ApiError && e.status === 404 ? null : Promise.reject(e))),
    [utility, month],
  );
  const [f, setF] = useState<Form>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (period.loading) return;
    const p = period.data;
    const t = settings.data?.tariffs ?? DEFAULT_TARIFFS;
    setF({
      mainPrev: str(p?.mainPrev), mainCur: str(p?.mainCur), mainReadDate: str(p?.mainReadDate),
      subPrev: str(p?.subPrev), subCur: str(p?.subCur), subReadDate: str(p?.subReadDate),
      ft: str(p?.ft ?? (isE ? 0.1623 : "")), service: str(p?.service ?? (isE ? t.electric.service : t.water.service)),
      vat: str(p?.vat ?? t.vat), minimum: str(p?.minimum ?? (isE ? "" : t.water.minimum)),
      baseOverride: str(p?.baseOverride), billTotal: str(p?.billTotal), dueDate: str(p?.dueDate), note: str(p?.note),
      zeroShare: str(p?.zeroShare), ownerFixed: str(p?.ownerFixed),
    });
  }, [period.loading, period.data, settings.data, isE]);

  const preview = useMemo(() => {
    const t = settings.data?.tariffs ?? DEFAULT_TARIFFS;
    if (isE)
      return splitElectric({ mainPrev: num(f.mainPrev), mainCur: num(f.mainCur), subPrev: num(f.subPrev), subCur: num(f.subCur), ft: num(f.ft) ?? 0, service: num(f.service) ?? undefined, vat: num(f.vat) ?? undefined, billTotal: num(f.billTotal) }, t);
    return splitWater({ mainPrev: num(f.mainPrev), mainCur: num(f.mainCur), subPrev: num(f.subPrev), subCur: num(f.subCur), minimum: num(f.minimum) ?? undefined, service: num(f.service) ?? undefined, vat: num(f.vat) ?? undefined, baseOverride: num(f.baseOverride), zeroShare: num(f.zeroShare), ownerFixed: num(f.ownerFixed), billTotal: num(f.billTotal) }, t);
  }, [f, isE, settings.data]);

  if (period.loading || settings.loading) return <Loading />;

  const field = (key: string, label: string, opts: { hint?: string; type?: string; locked?: boolean } = {}) => (
    <div className="field" key={key}>
      <label htmlFor={key}>{label}{opts.locked && " 🔒"}</label>
      <input id={key} className="input" type={opts.type ?? "text"} inputMode={opts.type ? undefined : "decimal"} value={f[key] ?? ""}
        readOnly={opts.locked} style={opts.locked ? { background: "var(--surface-alt)", color: "var(--muted)" } : undefined}
        onChange={(e) => !opts.locked && setF({ ...f, [key]: e.target.value })} />
      {opts.hint && <span className="hint">{opts.hint}</span>}
    </div>
  );
  const mainUnits = num(f.mainCur) != null && num(f.mainPrev) != null ? Math.round(num(f.mainCur)! - num(f.mainPrev)!) : null;

  const save = async () => {
    setBusy(true);
    setError(null);
    const body: Partial<Period> = {
      mainPrev: num(f.mainPrev), mainCur: num(f.mainCur), mainReadDate: f.mainReadDate || null,
      subPrev: num(f.subPrev), subCur: num(f.subCur), subReadDate: f.subReadDate || null,
      service: num(f.service), vat: num(f.vat), billTotal: num(f.billTotal), dueDate: f.dueDate || null, note: f.note || null,
      ...(isE ? { ft: num(f.ft) } : { minimum: num(f.minimum), baseOverride: num(f.baseOverride), zeroShare: num(f.zeroShare), ownerFixed: num(f.ownerFixed) }),
    };
    try {
      await api.savePeriod(utility as Utility, month, body);
      toast("บันทึกบิลแล้ว");
      nav(`/bills?month=${month}`);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page">
      <div className="row">
        <BackButton />
        <span className="grow" />
        <Pill tone="info">{monthLabel(month, true)}</Pill>
      </div>
      <h1 className="h1">{isE ? "บิลค่าไฟ PEA" : "บิลค่าน้ำ กปภ."}</h1>
      <div className="card dark row">
        <span style={{ width: 44, height: 44, borderRadius: 14, background: "var(--primary)", display: "grid", placeItems: "center" }}><Icon name="receipt" color="#fff" /></span>
        <div className="grow">
          <div className="h3">กรอกตามใบแจ้งหนี้</div>
          <div className="xs" style={{ opacity: 0.75 }}>เลขมิเตอร์หลักและยอดรวมทั้งสิ้นอยู่บนบิล</div>
        </div>
        <Link to={`/bill-upload?u=${utility}&month=${month}`} className="btn primary" style={{ minHeight: 40 }}><Icon name="camera" size={16} /> อ่านจากรูปบิล</Link>
      </div>
      <div className="card stack">
        <div className="h3">มิเตอร์หลัก (จากบิล)</div>
        <div className="cols-2">
          {field("mainPrev", "เลขครั้งก่อน")}
          {field("mainCur", "เลขครั้งนี้", { hint: mainUnits != null ? `ใช้ไป ${units(mainUnits)} ${isE ? "หน่วย" : "ลบ.ม."}` : undefined })}
        </div>
        {field("mainReadDate", "วันที่อ่านมิเตอร์ (ตามบิล)", { type: "date" })}
      </div>
      <div className="card stack">
        <div className="h3">มิเตอร์ย่อย (เจ้าของ)</div>
        <div className="cols-2">
          {field("subPrev", "เลขครั้งก่อน")}
          {field("subCur", "เลขครั้งนี้", { hint: "ได้จากรูปที่อนุมัติแล้ว แก้ได้" })}
        </div>
      </div>
      <div className="card stack">
        <div className="h3">อัตราของรอบนี้</div>
        <div className="cols-2">
          {isE ? field("ft", "ค่า Ft (บาท/หน่วย)", { hint: "เปลี่ยนทุก 4 เดือน ดูบนบิล" }) : field("minimum", "ค่าน้ำขั้นต่ำ")}
          {field("service", "ค่าบริการรายเดือน", { hint: "หาร 2" })}
          {field("vat", "VAT (0.07 = 7%)")}
          {!isE && field("baseOverride", "ค่าน้ำตามบิล (ถ้าต่างจากสูตร)")}
        </div>
        {!isE && (
          <div className="row" style={{ alignItems: "center" }}>
            <div className="grow stack" style={{ gap: 2 }}>
              <b>กรณีพิเศษ: หารครึ่งตามที่ตกลง</b>
              <span className="small muted">ใช้เฉพาะเหตุผิดปกติ เช่น มิเตอร์หลักเสีย/ไม่ขยับ · ปกติคิดตามมิเตอร์ย่อยเหมือนค่าไฟ</span>
            </div>
            <Toggle label="กรณีพิเศษ หารครึ่ง" on={num(f.zeroShare) != null} onChange={(v) => setF({ ...f, zeroShare: v ? "0.5" : "", ownerFixed: v ? "" : f.ownerFixed })} />
          </div>
        )}
        {!isE && (
          <div className="stack" style={{ gap: 6 }}>
            <div className="row" style={{ alignItems: "center" }}>
              <div className="grow stack" style={{ gap: 2 }}>
                <b>กรณีพิเศษ: เจ้าของจ่ายยอดตายตัว</b>
                <span className="small muted">เช่น เดือนที่น้ำรั่ว ตกลงกันว่าเจ้าของจ่าย X บาท ที่เหลือลูกบ้านจ่าย</span>
              </div>
              <Toggle label="กรณีพิเศษ ยอดตายตัว" on={(f.ownerFixed ?? "") !== ""} onChange={(v) => setF({ ...f, ownerFixed: v ? "300" : "", zeroShare: v ? "" : f.zeroShare })} />
            </div>
            {(f.ownerFixed ?? "") !== "" && (
              <div className="field">
                <label htmlFor="ownerFixed">เจ้าของจ่าย (บาท รวม VAT)</label>
                <input id="ownerFixed" className="input" inputMode="decimal" value={f.ownerFixed ?? ""} onChange={(e) => setF({ ...f, ownerFixed: e.target.value })} />
              </div>
            )}
          </div>
        )}
      </div>
      <div className="card stack">
        {field("billTotal", "รวมเงินทั้งสิ้นในบิล (บาท)")}
        {field("dueDate", "ครบกำหนดชำระ", { type: "date" })}
      </div>
      {preview.ok ? (
        <div className={`card ${preview.matchesBill === false ? "soft-error" : "soft-success"} stack`} style={{ gap: 4 }}>
          <div className="row small"><span className="grow">สูตรคำนวณได้</span><b className="num">{baht(preview.total)}</b></div>
          {preview.matchesBill != null && (
            <b style={{ color: preview.matchesBill ? "var(--success)" : "var(--error)" }}>
              {preview.matchesBill ? "✓ ตรงกับบิลทุกสตางค์" : `ต่างจากบิล ${baht(preview.diff)} บาท · ตรวจตัวเลขอีกครั้ง`}
            </b>
          )}
          <div className="row small"><span className="grow">เจ้าของ</span><span className="num">{baht(preview.owner.total)}</span></div>
          <div className="row small"><span className="grow">ลูกบ้าน</span><span className="num">{baht(preview.tenant.total)}</span></div>
        </div>
      ) : (
        <div className="card soft-tertiary small">{preview.reason}</div>
      )}
      <ErrorBox error={error} />
      <BigButton label="บันทึกบิล" sub="แล้วไปดูผลการแบ่ง" onClick={save} disabled={busy} />
    </div>
  );
}
