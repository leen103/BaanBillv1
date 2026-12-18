import { monthLabel } from "@baanbill/core";

export interface BarDatum {
  month: string;
  /** ส่วนบนของแท่ง (เช่น ลูกบ้าน) */
  top: number | null;
  /** ส่วนล่างของแท่ง (เช่น เจ้าของ) — null = ไม่แยก */
  bottom?: number | null;
}

/** กราฟแท่งบนการ์ดสีเข้ม (ตามดีไซน์ v2) */
export function BarChart({ data, topColor, bottomColor, height = 90, labelFor }: { data: BarDatum[]; topColor: string; bottomColor?: string; height?: number; labelFor?: (d: BarDatum) => string }) {
  const max = Math.max(1, ...data.map((d) => (d.top ?? 0) + (d.bottom ?? 0)));
  return (
    <div className="bars" style={{ minHeight: height + 40 }}>
      {data.map((d) => {
        const total = (d.top ?? 0) + (d.bottom ?? 0);
        const empty = d.top == null && d.bottom == null;
        return (
          <div className="bar-col" key={d.month}>
            <span className="xs" style={{ opacity: empty ? 0.4 : 0.9 }}>{empty ? "–" : labelFor ? labelFor(d) : Math.round(total)}</span>
            {empty ? (
              <div className="bar bar-empty" style={{ height: height * 0.35 }} />
            ) : (
              <div className="bar" style={{ height: Math.max(6, (total / max) * height) }}>
                <div style={{ flex: d.top ?? 0, background: topColor }} />
                {d.bottom != null && <div style={{ flex: d.bottom, background: bottomColor }} />}
              </div>
            )}
            <span className="xs" style={{ opacity: 0.75 }}>{monthLabel(d.month).split(" ")[0]}</span>
          </div>
        );
      })}
    </div>
  );
}
