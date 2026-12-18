import { baht, units, type PartyShare, type SplitOk, type Utility } from "@baanbill/core";
import { Icon } from "./Icon";

/** การ์ดรายละเอียดบิล 1 ฝ่าย 1 สาธารณูปโภค พร้อมวิธีคิดทุกบรรทัด */
export function UtilitySection(props: {
  utility: Utility;
  share: PartyShare;
  avgRate: number | null;
  ftRate: number | null;
  serviceTotal: number;
  mainUnits: number | null;
  subUnits: number | null;
  who: "owner" | "tenant";
}) {
  const { utility, share, who } = props;
  const isE = utility === "electric";
  const unitLabel = isE ? "หน่วย" : "ลบ.ม.";
  const sub =
    share.units == null
      ? "หารครึ่งตามที่ตกลง (มิเตอร์หลัก 0 หน่วย)"
      : who === "tenant"
        ? `${units(share.units)} ${unitLabel} (หลัก ${units(props.mainUnits)} − ย่อย ${units(props.subUnits)})`
        : `${units(share.units)} ${unitLabel} (มิเตอร์ย่อย)`;
  const rows: [string, number][] = [];
  if (isE) {
    rows.push([`ค่าไฟ ${units(share.units)} × ${props.avgRate?.toFixed(4) ?? "–"}`, share.base]);
    rows.push([`Ft ${units(share.units)} × ${props.ftRate ?? "–"}`, share.ft]);
  } else {
    rows.push([share.units == null ? "ค่าน้ำ ÷ 2" : `ค่าน้ำ (ตามสัดส่วน)`, share.base]);
  }
  rows.push([`ค่าบริการ ${baht(props.serviceTotal)} ÷ 2`, share.service]);
  rows.push(["VAT 7%", share.vat]);
  return (
    <div className="card stack" style={{ gap: 6 }}>
      <div className="row">
        <Icon name={isE ? "zap" : "droplet"} size={18} color={isE ? "var(--primary)" : "var(--secondary)"} />
        <div className="grow">
          <div className="h3">{isE ? "ค่าไฟ" : "ค่าน้ำ"}</div>
          <div className="xs muted">{sub}</div>
        </div>
        <div className="num h3">{baht(share.total)}</div>
      </div>
      <div className="divider" />
      {rows.map(([k, v]) => (
        <div className="row small" key={k}>
          <span className="grow muted">{k}</span>
          <span className="num">{baht(v)}</span>
        </div>
      ))}
    </div>
  );
}

export function splitToSection(s: SplitOk, who: "owner" | "tenant", ftRate: number | null) {
  return (
    <UtilitySection
      key={s.utility}
      utility={s.utility}
      share={who === "owner" ? s.owner : s.tenant}
      avgRate={s.avgRate}
      ftRate={ftRate}
      serviceTotal={s.service}
      mainUnits={s.totalUnits}
      subUnits={s.owner.units}
      who={who}
    />
  );
}
