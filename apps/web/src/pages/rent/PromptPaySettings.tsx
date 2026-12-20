import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { maskPromptPay, validPromptPay } from "@baanbill/core";
import { api, type RentQr } from "../../api";
import { Icon } from "../../components/Icon";
import { QrSheet } from "../../components/Rent";
import { ErrorBox, IconBox, useAsync, useToast } from "../../components/ui";

/** ตั้งค่ารับเงินค่าเช่า (เจ้าของ) · ใช้สร้าง QR พร้อมเพย์ที่มียอด ไม่ต้องใช้ API ธนาคาร */
export function PromptPaySettings() {
  const toast = useToast();
  const cur = useAsync(() => api.rentSettings(), []);
  const [type, setType] = useState<"phone" | "id">("phone");
  const [id, setId] = useState("");
  const [name, setName] = useState("");
  const [dueDay, setDueDay] = useState("5");
  const [err, setErr] = useState<unknown>(null);
  const [qr, setQr] = useState<RentQr | null>(null);
  useEffect(() => {
    const p = cur.data?.promptpay;
    if (p) { setType(p.type); setId(p.id); setName(p.name); }
    if (cur.data) setDueDay(String(cur.data.dueDay));
  }, [cur.data]);
  const ok = validPromptPay(type, id) && name.trim().length > 0;
  const save = async () => {
    setErr(null);
    try {
      await api.saveRentSettings({ promptpay: { type, id, name: name.trim() }, dueDay: Number(dueDay) });
      toast("บันทึกการรับเงินแล้ว");
      cur.reload?.();
    } catch (e) {
      setErr(e);
    }
  };
  return (
    <div className="card lg stack">
      <div className="row between">
        <h2 className="h2">รับเงินค่าเช่า</h2>
        <Link className="chip" to="/rent/rates">ค่าเช่าแต่ละหลัง</Link>
      </div>
      <p className="xs muted">ใช้สร้าง QR พร้อมเพย์ที่มียอดให้ลูกบ้านสแกน · ไม่ต้องใช้ API ธนาคาร ไม่มีค่าธรรมเนียม</p>
      <div className="seg" role="tablist">
        <button className={type === "phone" ? "on" : ""} onClick={() => setType("phone")}>เบอร์มือถือ</button>
        <button className={type === "id" ? "on" : ""} onClick={() => setType("id")}>เลขบัตรประชาชน</button>
      </div>
      <div className="field">
        <label htmlFor="pp-id">{type === "phone" ? "เบอร์พร้อมเพย์" : "เลขบัตรประชาชนที่ผูกพร้อมเพย์"}</label>
        <input id="pp-id" className="input num" inputMode="numeric" autoComplete="off" placeholder={type === "phone" ? "08X-XXX-XXXX" : "13 หลัก"} value={id} onChange={(e) => setId(e.target.value)} />
        <span className="xs muted">ต้องผูกพร้อมเพย์กับบัญชีรับค่าเช่า</span>
      </div>
      <div className="field">
        <label htmlFor="pp-name">ชื่อบัญชี (โชว์ให้ลูกบ้านเช็ค)</label>
        <input id="pp-name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="ชื่อ–นามสกุลตามบัญชี" />
        <span className="xs muted">AI ใช้ชื่อนี้เทียบกับชื่อผู้รับในสลิป</span>
      </div>
      <div className="field">
        <label htmlFor="pp-due">ครบกำหนดจ่ายค่าเช่าทุกวันที่</label>
        <input id="pp-due" className="input num" inputMode="numeric" value={dueDay} onChange={(e) => setDueDay(e.target.value.replace(/\D/g, "").slice(0, 2))} />
      </div>
      <button className="card alt row" style={{ textAlign: "left" }} disabled={!cur.data?.promptpay}
        onClick={async () => { try { setQr(await api.testQr()); } catch (e) { setErr(e); } }}>
        <IconBox name="qr" bg="#113566" color="#fff" size={44} />
        <div className="grow"><b>ทดสอบ QR 1 บาท</b><div className="xs muted">{cur.data?.promptpay ? "สแกนด้วยแอปธนาคารว่าชื่อขึ้นถูก" : "บันทึกก่อนแล้วค่อยทดสอบ"}</div></div>
      </button>
      <div className="card soft-tertiary xs row"><Icon name="alert" size={16} /> ลูกบ้านเห็นแค่ QR กับชื่อบัญชี · {validPromptPay(type, id) ? `เบอร์เต็มแสดงเฉพาะเจ้าของ (ลูกบ้านเห็น ${maskPromptPay(type, id)})` : "เบอร์เต็มแสดงเฉพาะเจ้าของ"}</div>
      <ErrorBox error={err} />
      <button className="btn primary block big" disabled={!ok} onClick={save}>บันทึก</button>
      <QrSheet open={!!qr} onClose={() => setQr(null)} qr={qr} caption="QR ทดสอบ · โอน 1 บาทเพื่อเช็คชื่อ" />
    </div>
  );
}
