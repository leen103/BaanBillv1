import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, type Notice } from "../api";
import { useSession } from "../session";
import { Icon } from "./Icon";

const KEY = (role: string) => `bb_notif_seen_${role}`;
const RKEY = (role: string) => `bb_notif_read_${role}`;
const readSeen = (role: string) => {
  try { return localStorage.getItem(KEY(role)) ?? ""; } catch { return ""; }
};
const readIds = (role: string): string[] => {
  try { return JSON.parse(localStorage.getItem(RKEY(role)) ?? "[]"); } catch { return []; }
};
const changed = () => window.dispatchEvent(new Event("bb-notif-seen"));
/** อ่านทั้งหมด = ทุกอย่างที่เกิดก่อนตอนนี้ถือว่าอ่านแล้ว */
export const markAllRead = (role: string) => {
  try { localStorage.setItem(KEY(role), new Date().toISOString()); localStorage.setItem(RKEY(role), "[]"); } catch { /* ignore */ }
  changed();
};
/** กดรายการเดียว = อ่านแค่อันนั้น */
export const markRead = (role: string, id: string) => {
  try { localStorage.setItem(RKEY(role), JSON.stringify([...new Set([...readIds(role), id])].slice(-200))); } catch { /* ignore */ }
  changed();
};

/** โหลดแจ้งเตือน + นับที่ยังไม่อ่าน · โหลดใหม่ทุก 60 วิ และตอนกลับมาที่แอป */
export function useNotices() {
  const { me } = useSession();
  const role = me?.role ?? "tenant";
  const [list, setList] = useState<Notice[] | null>(null);
  const [seen, setSeen] = useState(() => readSeen(role));
  const [read, setRead] = useState(() => readIds(role));
  const load = useCallback(() => { api.notifications().then(setList, () => undefined); }, []);
  useEffect(() => {
    load();
    const t = setInterval(load, 60_000);
    const onVis = () => document.visibilityState === "visible" && load();
    const onSeen = () => { setSeen(readSeen(role)); setRead(readIds(role)); };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("bb-notif-seen", onSeen);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", onVis); window.removeEventListener("bb-notif-seen", onSeen); };
  }, [load, role]);
  const isUnread = (n: Notice) => n.at > seen && !read.includes(n.id);
  const unread = (list ?? []).filter(isUnread);
  return { list, unread, isUnread, role, reload: load };
}

export function BellButton() {
  const { unread } = useNotices();
  const n = unread.length;
  const urgent = unread.some((x) => x.group === "action");
  return (
    <Link to="/notifications" className="bell-btn" aria-label={n ? `แจ้งเตือน ${n} รายการใหม่` : "แจ้งเตือน"}>
      <Icon name="bell" size={22} />
      {n > 0 && <span className={`bell-badge ${urgent ? "" : "soft"}`}>{n > 9 ? "9+" : n}</span>}
    </Link>
  );
}
