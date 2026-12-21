import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, type Notice } from "../api";
import { useSession } from "../session";
import { Icon } from "./Icon";

const KEY = (role: string) => `bb_notif_seen_${role}`;
const readSeen = (role: string) => {
  try { return localStorage.getItem(KEY(role)) ?? ""; } catch { return ""; }
};
export const markSeen = (role: string, at = new Date().toISOString()) => {
  try { localStorage.setItem(KEY(role), at); } catch { /* ignore */ }
  window.dispatchEvent(new Event("bb-notif-seen"));
};

/** โหลดแจ้งเตือน + นับที่ยังไม่อ่าน · โหลดใหม่ทุก 60 วิ และตอนกลับมาที่แอป */
export function useNotices() {
  const { me } = useSession();
  const role = me?.role ?? "tenant";
  const [list, setList] = useState<Notice[] | null>(null);
  const [seen, setSeen] = useState(() => readSeen(role));
  const load = useCallback(() => { api.notifications().then(setList, () => undefined); }, []);
  useEffect(() => {
    load();
    const t = setInterval(load, 60_000);
    const onVis = () => document.visibilityState === "visible" && load();
    const onSeen = () => setSeen(readSeen(role));
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("bb-notif-seen", onSeen);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", onVis); window.removeEventListener("bb-notif-seen", onSeen); };
  }, [load, role]);
  const unread = (list ?? []).filter((n) => n.at > seen);
  return { list, unread, seen, role, reload: load };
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
