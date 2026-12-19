import { useEffect, useState } from "react";
import { api } from "../api";
import { Icon } from "./Icon";
import { Sheet } from "./ui";

/** โหลดรูปบิล (ต้องส่ง token) เป็น blob URL */
export function useBillPhoto(billId: string | null | undefined) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!billId) return setUrl(null);
    let u: string | null = null;
    api.billPhotoBlobUrl(billId).then((x) => { u = x; setUrl(x); }).catch(() => setUrl(null));
    return () => { if (u) URL.revokeObjectURL(u); };
  }, [billId]);
  return url;
}

/** ปุ่ม "ดูรูปบิล" + แผ่นแสดงรูปเต็ม */
export function BillPhotoButton({ billId, label }: { billId: string | null | undefined; label: string }) {
  const [open, setOpen] = useState(false);
  const url = useBillPhoto(open ? billId : null);
  if (!billId) return null;
  return (
    <>
      <button className="btn" onClick={() => setOpen(true)}><Icon name="receipt" size={16} /> {label}</button>
      <Sheet open={open} onClose={() => setOpen(false)} label={label}>
        <div className="stack">
          <div className="h3">{label}</div>
          {url ? (
            <a href={url} target="_blank" rel="noreferrer"><img src={url} alt={label} style={{ width: "100%", borderRadius: 16, border: "1px solid var(--line)" }} /></a>
          ) : (
            <div className="row"><div className="spinner" /> กำลังโหลดรูป…</div>
          )}
          <button className="btn" onClick={() => setOpen(false)}>ปิด</button>
        </div>
      </Sheet>
    </>
  );
}
