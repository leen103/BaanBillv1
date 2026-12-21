import { Link } from "react-router-dom";
import { type Notice } from "../api";
import { markAllRead, markRead, useNotices } from "../components/Bell";
import { Icon, type IconName } from "../components/Icon";
import { BackButton, Loading } from "../components/ui";

const TONE: Record<Notice["tone"], [string, string]> = {
  ok: ["var(--success-soft)", "var(--success)"],
  warn: ["var(--tertiary-soft)", "#a16207"],
  error: ["var(--error-soft)", "var(--error)"],
  info: ["var(--secondary-soft)", "var(--secondary)"],
  primary: ["var(--primary-soft)", "var(--primary)"],
};

function when(at: string): string {
  const t = Date.parse(at);
  const diff = (Date.now() - t) / 60000;
  if (diff < 0) return "เร็ว ๆ นี้";
  if (diff < 1) return "เมื่อสักครู่";
  if (diff < 60) return `${Math.round(diff)} นาทีที่แล้ว`;
  const d = new Date(t + 7 * 3600_000);
  const now = new Date(Date.now() + 7 * 3600_000);
  const hm = `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
  const days = Math.floor((Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())) / 86400_000);
  if (days === 0) return `วันนี้ ${hm}`;
  if (days === 1) return `เมื่อวาน ${hm}`;
  const m = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."][d.getUTCMonth()];
  return `${d.getUTCDate()} ${m}`;
}

/** กล่องแจ้งเตือน (กระดิ่งมุมขวาบน · ไม่เพิ่มเมนู) */
export function NotificationsPage() {
  const { list, unread, isUnread, role } = useNotices();
  if (!list) return <Loading />;
  const action = list.filter((n) => n.group === "action");
  const info = list.filter((n) => n.group === "info");
  return (
    <div className="page">
      <div className="row between">
        <div className="row"><BackButton to="/" /><h1 className="h1" style={{ margin: 0, whiteSpace: "nowrap" }}>แจ้งเตือน</h1></div>
        <button className="read-all" disabled={!unread.length} onClick={() => markAllRead(role)}>
          <Icon name="check" size={16} /> {unread.length ? `อ่านทั้งหมด (${unread.length})` : "อ่านหมดแล้ว"}
        </button>
      </div>
      {!list.length && (
        <div className="card alt stack" style={{ alignItems: "center", padding: 32 }}>
          <Icon name="bell" size={32} color="var(--muted)" />
          <b>ยังไม่มีแจ้งเตือน</b>
          <span className="small muted">มีสลิป บิลใหม่ หรือค่าเช่าใกล้ครบกำหนด จะขึ้นที่นี่</span>
        </div>
      )}
      {action.length > 0 && <Section title="ต้องจัดการ" items={action} isUnread={isUnread} onOpen={(id) => markRead(role, id)} />}
      {info.length > 0 && <Section title="ล่าสุด" items={info} isUnread={isUnread} onOpen={(id) => markRead(role, id)} soft />}
      <p className="xs muted" style={{ textAlign: "center" }}>แจ้งเตือนนี้อยู่ในแอป · เปิดแอปแล้วจะเห็นเอง</p>
    </div>
  );
}

function Section({ title, items, isUnread, onOpen, soft }: { title: string; items: Notice[]; isUnread: (n: Notice) => boolean; onOpen: (id: string) => void; soft?: boolean }) {
  return (
    <section className="stack" style={{ gap: 10 }}>
      <h2 className="small muted" style={{ margin: 0, fontWeight: 600 }}>{title}</h2>
      {items.map((n) => {
        const [bg, fg] = TONE[n.tone];
        return (
          <Link key={n.id} to={n.to} onClick={() => onOpen(n.id)} className={`card row top notice ${soft ? "alt" : ""} ${isUnread(n) ? "unread" : ""}`}>
            <span className="icon-box" style={{ background: soft && n.tone === "info" ? "transparent" : bg, color: fg, width: 44, height: 44, borderRadius: 14 }}>
              <Icon name={n.icon as IconName} size={20} />
            </span>
            <span className="grow stack" style={{ gap: 2 }}>
              <b>{n.title}</b>
              <span className="small muted">{n.body}</span>
              <span className="xs muted">{when(n.at)}{n.action && <b style={{ color: "var(--primary)" }}> · {n.action} ›</b>}</span>
            </span>
            {isUnread(n) && <span className="dot-new" aria-label="ยังไม่อ่าน" />}
          </Link>
        );
      })}
    </section>
  );
}
