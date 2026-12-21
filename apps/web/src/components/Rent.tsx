import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import QRCode from "qrcode";
import { baht, monthLabel, thaiDate, units, type RentBill, type Utility } from "@baanbill/core";
import { copyText, type RentQr } from "../api";
import { Icon } from "./Icon";
import { IconBox, Pill, Sheet, useToast } from "./ui";

/** ‹ ม.ค. 2570 › · กดชื่อเดือนเพื่อเลือกจากรายการ (ไม่ต้องไล่ chip เมื่อเดือนเยอะขึ้น) */
export function MonthStepper({ month, months, onChange }: { month: string; months: string[]; onChange: (m: string) => void }) {
  const list = months.includes(month) ? months : [...months, month].sort();
  const i = list.indexOf(month);
  return (
    <div className="month-stepper">
      <button className="ms-btn" onClick={() => i > 0 && onChange(list[i - 1])} disabled={i <= 0} aria-label="เดือนก่อน"><Icon name="chevronLeft" /></button>
      <label className="ms-label">
        <Icon name="calendar" size={18} />
        <span>{monthLabel(month, true)}</span>
        <Icon name="chevronDown" size={16} />
        <select value={month} onChange={(e) => onChange(e.target.value)} aria-label="เลือกเดือน">
          {[...list].reverse().map((m) => <option key={m} value={m}>{monthLabel(m, true)}</option>)}
        </select>
      </label>
      <button className="ms-btn" onClick={() => i < list.length - 1 && onChange(list[i + 1])} disabled={i >= list.length - 1} aria-label="เดือนถัดไป"><Icon name="chevronRight" /></button>
    </div>
  );
}

export function rentState(b: RentBill): { tone: "ok" | "warn" | "info" | "error"; label: string } {
  const paid = b.houses.filter((h) => h.status === "paid").length;
  const pending = b.houses.filter((h) => h.status === "pending").length;
  if (paid === b.houses.length) return { tone: "ok", label: "ชำระแล้ว" };
  if (pending) return { tone: "info", label: `รอตรวจ ${pending} หลัง` };
  if (paid) return { tone: "info", label: `จ่ายแล้ว ${paid} จาก ${b.houses.length}` };
  return { tone: "warn", label: "ยังไม่ชำระ" };
}

export const remaining = (b: RentBill) => b.houses.filter((h) => h.status !== "paid").reduce<number | null>((a, h) => (a == null || h.net == null ? null : a + h.net), 0);

export function Stamp({ date }: { date: string | null }) {
  return (
    <div className="stamp" aria-label="ชำระแล้ว">
      <b>ชำระแล้ว</b>
      {date && <small>{thaiDate(date)}</small>}
    </div>
  );
}

export function Check({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button className={`checkbox ${on ? "on" : ""}`} role="checkbox" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)}>
      {on && <Icon name="check" size={16} strokeWidth={3} />}
    </button>
  );
}

/** 4 ขั้นของเดือน: บิลน้ำไฟ → มิเตอร์ย่อย → คิดยอด → โอนค่าเช่า (แค่บอกสถานะ ไม่ใช่ปุ่ม) */
export function Steps({ steps }: { steps: { label: string; done: boolean }[] }) {
  const cur = steps.findIndex((s) => !s.done);
  return (
    <ol className="steps" aria-label="ขั้นตอนเดือนนี้">
      {steps.map((s, i) => (
        <li key={s.label} className={s.done ? "done" : i === cur ? "now" : ""} aria-current={i === cur ? "step" : undefined}>
          <span className="dot">{s.done ? <Icon name="check" size={16} strokeWidth={3} /> : i + 1}</span>
          <span className="xs">{s.label}</span>
        </li>
      ))}
    </ol>
  );
}

/** การ์ดบิลน้ำ/ไฟ + แถบแบ่ง ลูกบ้าน / เจ้าของ */
export function UtilitySplitCard(p: {
  utility: Utility;
  month: string;
  total: number | null;
  sub: string;
  tenant: number | null;
  owner: number | null;
  ownerLabel?: string;
  to?: string;
}) {
  const e = p.utility === "electric";
  const t = p.tenant ?? 0;
  const o = p.owner ?? 0;
  const pct = t + o > 0 ? (t / (t + o)) * 100 : 50;
  const inner = (
    <>
      <div className="row">
        <IconBox name={e ? "zap" : "droplet"} bg={e ? "var(--primary-soft)" : "var(--secondary-soft)"} color={e ? "var(--primary)" : "var(--secondary)"} size={40} />
        <div className="grow">
          <div className="h3">{e ? "ค่าไฟ" : "ค่าน้ำ"} · บิล {monthLabel(p.month)}</div>
          <div className="xs muted">{p.sub}</div>
        </div>
        <span className="num h2">{baht(p.total)}</span>
      </div>
      <div className="splitbar" aria-hidden>
        <span style={{ width: `${pct}%`, background: "var(--secondary)" }} />
        <span style={{ width: `${100 - pct}%`, background: "var(--primary)" }} />
      </div>
      <div className="row small" style={{ gap: 16 }}>
        <span className="row" style={{ gap: 6 }}><i className="dot-s" style={{ background: "var(--secondary)" }} />ลูกบ้าน <b className="num">{baht(p.tenant)}</b></span>
        <span className="row" style={{ gap: 6 }}><i className="dot-s" style={{ background: "var(--primary)" }} />{p.ownerLabel ?? "เจ้าของ"} <b className="num">{baht(p.owner)}</b></span>
      </div>
    </>
  );
  return p.to ? <Link to={p.to} className="card stack link-card">{inner}</Link> : <div className="card stack">{inner}</div>;
}

export const unitSub = (u: Utility, mainUnits: number | null, extra?: string) =>
  `${u === "electric" ? "PEA" : "กปภ."}${mainUnits != null ? ` · ${units(mainUnits)} ${u === "electric" ? "หน่วย" : "ลบ.ม."}` : ""}${extra ? ` · ${extra}` : ""}`;

const thaiToday = () => {
  const d = new Date(Date.now() + 7 * 3600_000);
  const m = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."][d.getUTCMonth()];
  return `${d.getUTCDate()} ${m} ${String(d.getUTCFullYear() + 543).slice(2)} · ${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
};

/** รูป QR สำหรับบันทึกลงอัลบั้ม · จัดหน้าแบบ QR ที่แอปธนาคารสร้าง (หัวน้ำเงิน · QR กลาง · ชื่อ / พร้อมเพย์ / ยอด) */
async function qrCard(qr: RentQr, caption: string): Promise<Blob | null> {
  const W = 1080, H = 1560, M = 56, R = 40;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  try {
    await Promise.all(["700 48px Prompt", "600 30px Prompt", "400 28px Anuphan", "600 30px Anuphan"].map((f) => document.fonts.load(f)));
  } catch { /* ใช้ฟอนต์ระบบแทน */ }
  g.textAlign = "left";
  g.textBaseline = "alphabetic";
  // จัดกึ่งกลางเอง (บาง iPhone ไม่สน textAlign = center)
  const center = (t: string, y: number, font: string, color: string) => { g.font = font; g.fillStyle = color; g.fillText(t, (W - g.measureText(t).width) / 2, y); };
  const left = (t: string, x: number, y: number, font: string, color: string) => { g.font = font; g.fillStyle = color; g.fillText(t, x, y); };
  const right = (t: string, x: number, y: number, font: string, color: string) => { g.font = font; g.fillStyle = color; g.fillText(t, x - g.measureText(t).width, y); };
  const rr = (x: number, y: number, w: number, h: number, r: number) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };

  g.fillStyle = "#eef1f6";
  g.fillRect(0, 0, W, H);
  // การ์ดขาว + เงา
  g.save(); g.shadowColor = "rgba(17,53,102,.18)"; g.shadowBlur = 40; g.shadowOffsetY = 12; rr(M, M, W - 2 * M, H - 2 * M, R); g.fillStyle = "#fff"; g.fill(); g.restore();
  // หัวน้ำเงิน
  g.save(); rr(M, M, W - 2 * M, H - 2 * M, R); g.clip(); g.fillStyle = "#113566"; g.fillRect(M, M, W - 2 * M, 170); g.restore();
  center("Thai QR Payment", M + 88, "700 50px Prompt, sans-serif", "#ffffff");
  center("พร้อมเพย์ · PromptPay", M + 136, "400 28px Anuphan, sans-serif", "#b9cdee");
  // QR
  const size = 620, qx = (W - size) / 2, qy = M + 230;
  const img = new Image();
  img.src = await QRCode.toDataURL(qr.payload, { margin: 0, width: size, errorCorrectionLevel: "M", color: { dark: "#0b1b33", light: "#ffffff" } });
  await img.decode();
  g.drawImage(img, qx, qy, size, size);
  center("สแกนจ่ายด้วยแอปธนาคารใดก็ได้", qy + size + 64, "400 28px Anuphan, sans-serif", "#6b7280");
  // เส้นประ
  const dy = qy + size + 112;
  g.strokeStyle = "#d6dbe4"; g.lineWidth = 3; g.setLineDash([14, 12]); g.beginPath(); g.moveTo(M + 48, dy); g.lineTo(W - M - 48, dy); g.stroke(); g.setLineDash([]);
  // รายละเอียด
  const L = M + 64, Rx = W - M - 64;
  const rows: [string, string][] = [["ชื่อบัญชี", qr.name], ...(qr.masked ? [["พร้อมเพย์", qr.masked] as [string, string]] : []), ["รายการ", caption]];
  let y = dy + 70;
  for (const [k, v] of rows) {
    left(k, L, y, "400 28px Anuphan, sans-serif", "#6b7280");
    g.font = "600 30px Anuphan, sans-serif";
    let t = v;
    while (g.measureText(t).width > Rx - L - 200 && t.length > 4) t = `${t.slice(0, -2)}…`;
    right(t, Rx, y, "600 30px Anuphan, sans-serif", "#111827");
    y += 58;
  }
  // ยอดเงิน
  y += 20;
  rr(L - 16, y - 8, Rx - L + 32, 120, 24); g.fillStyle = "#f3f6fb"; g.fill();
  left("จำนวนเงิน", L + 12, y + 66, "400 28px Anuphan, sans-serif", "#6b7280");
  right(`฿${baht(qr.amount)}`, Rx - 12, y + 72, "700 52px Prompt, sans-serif", "#113566");
  center(`สร้างโดย BaanBill · ${thaiToday()}`, H - M - 34, "400 22px Anuphan, sans-serif", "#9ca3af");
  return new Promise((r) => c.toBlob(r, "image/png"));
}

export function QrSheet({ open, onClose, qr, caption, chips, footer }: { open: boolean; onClose: () => void; qr: RentQr | null; caption: string; chips?: ReactNode; footer?: ReactNode }) {
  const toast = useToast();
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    if (!qr) return setSrc(null);
    QRCode.toDataURL(qr.payload, { margin: 0, width: 480, errorCorrectionLevel: "M", color: { dark: "#0b1b33", light: "#ffffff" } }).then(setSrc, () => setSrc(null));
  }, [qr]);
  const save = async () => {
    if (!qr) return;
    const blob = await qrCard(qr, caption);
    if (!blob) return;
    const file = new File([blob], `promptpay-${qr.amount}.png`, { type: "image/png" });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: "QR พร้อมเพย์" });
        return;
      } catch {
        /* ผู้ใช้ยกเลิก → ดาวน์โหลดแทน */
      }
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = file.name;
    a.click();
    toast("บันทึกรูป QR แล้ว");
  };
  return (
    <Sheet open={open} onClose={onClose} label="จ่ายด้วย QR พร้อมเพย์">
      <div className="row between">
        <h2 className="h2">จ่ายด้วย QR พร้อมเพย์</h2>
        <button className="icon-btn" onClick={onClose} aria-label="ปิด"><Icon name="x" /></button>
      </div>
      {chips}
      {qr && (
        <div className="qr-card">
          <div className="qr-head"><b>Thai QR Payment</b><span>พร้อมเพย์ · PromptPay</span></div>
          <div className="qr-body">
            {src ? <img src={src} alt={`QR พร้อมเพย์ ${baht(qr.amount)} บาท`} width={208} height={208} /> : <div className="spinner" />}
            <span className="xs muted">สแกนจ่ายด้วยแอปธนาคารใดก็ได้</span>
            <dl className="qr-rows">
              <dt>ชื่อบัญชี</dt><dd>{qr.name}</dd>
              {qr.masked && <><dt>พร้อมเพย์</dt><dd className="num">{qr.masked}</dd></>}
              <dt>รายการ</dt><dd>{caption}</dd>
            </dl>
            <div className="qr-amount"><span>จำนวนเงิน</span><b className="num">฿{baht(qr.amount)}</b></div>
          </div>
        </div>
      )}
      <div className="cols-2">
        <button className="btn primary" onClick={save}><Icon name="upload" size={18} /> บันทึกรูป QR</button>
        <button className="btn" onClick={async () => qr && (await copyText(qr.amount.toFixed(2))) && toast(`คัดลอก ${baht(qr.amount)} แล้ว`)}><Icon name="copy" size={18} /> คัดลอกยอด</button>
      </div>
      <ol className="card alt how">
        <li>บันทึกรูป QR (หรือสแกนจากอีกเครื่อง)</li>
        <li>เปิดแอปธนาคาร → สแกน → เลือกรูปจากอัลบั้ม</li>
        <li>ตรวจชื่อบัญชีกับยอด แล้วโอน</li>
      </ol>
      {footer}
    </Sheet>
  );
}

export function RentPill({ b }: { b: RentBill }) {
  const s = rentState(b);
  return <Pill tone={s.tone}>{s.label}</Pill>;
}
