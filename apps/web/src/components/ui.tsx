import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Icon, type IconName } from "./Icon";

export function BigButton(props: {
  label: string;
  sub?: string;
  tone?: "primary" | "dark" | "light" | "success";
  onClick?: () => void;
  to?: string;
  disabled?: boolean;
  icon?: IconName;
  type?: "button" | "submit";
}) {
  const cls = `btn-big ${props.tone && props.tone !== "primary" ? props.tone : ""}`;
  const inner = (
    <>
      <span className="stack" style={{ gap: 0 }}>
        <span className="label">{props.label}</span>
        {props.sub && <span className="sub">{props.sub}</span>}
      </span>
      <span className="arrow">
        <Icon name={props.icon ?? "arrowRight"} />
      </span>
    </>
  );
  if (props.to) return <Link className={cls} to={props.to}>{inner}</Link>;
  return (
    <button className={cls} type={props.type ?? "button"} onClick={props.onClick} disabled={props.disabled}>
      {inner}
    </button>
  );
}

export function Pill({ tone, children }: { tone: "ok" | "warn" | "error" | "info"; children: ReactNode }) {
  return <span className={`pill ${tone}`}>{children}</span>;
}

export function Odometer({ value, decimals, digits = 4, small }: { value: number | null; decimals: number; digits?: number; small?: boolean }) {
  if (value == null || !Number.isFinite(value)) return <span className="muted">–</span>;
  const [a, b = ""] = value.toFixed(decimals).split(".");
  const whole = a.padStart(digits, "0");
  return (
    <span className={`odo ${small ? "sm" : ""}`} aria-label={value.toFixed(decimals)}>
      {[...whole].map((c, i) => <i key={`w${i}`}>{c}</i>)}
      {[...b].map((c, i) => <i key={`r${i}`} className="r">{c}</i>)}
    </span>
  );
}

export function IconBox({ name, bg, color, size = 40, radius = 12 }: { name: IconName; bg: string; color: string; size?: number; radius?: number }) {
  return (
    <span style={{ width: size, height: size, borderRadius: radius, background: bg, display: "grid", placeItems: "center", flex: "none" }}>
      <Icon name={name} size={Math.round(size * 0.5)} color={color} />
    </span>
  );
}

export function BackButton({ to }: { to?: string }) {
  if (to) return <Link className="icon-btn" to={to} aria-label="ย้อนกลับ"><Icon name="chevronLeft" /></Link>;
  return (
    <button className="icon-btn" onClick={() => history.back()} aria-label="ย้อนกลับ">
      <Icon name="chevronLeft" />
    </button>
  );
}

export function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button className={`toggle ${on ? "on" : ""}`} role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} />;
}

export function Sheet({ open, onClose, children, label }: { open: boolean; onClose: () => void; children: ReactNode; label: string }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="scrim" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={label} onClick={(e) => e.stopPropagation()}>
        <div className="handle" />
        {children}
      </div>
    </div>
  );
}

export function Loading({ text = "กำลังโหลด…", full = false }: { text?: string; full?: boolean }) {
  return (
    <div className={`loading ${full ? "full" : ""}`} role="status">
      <div className="spinner" />
      <span className="muted">{text}</span>
    </div>
  );
}

export function ErrorBox({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <div className="card soft-error row top" role="alert">
      <Icon name="alert" color="var(--error)" />
      <span className="small">{error instanceof Error ? error.message : String(error)}</span>
    </div>
  );
}

export function RoleChip({ role }: { role: "owner" | "tenant" }) {
  return (
    <span className={`role-chip ${role}`}>
      <Icon name={role === "owner" ? "user" : "home"} size={14} />
      {role === "owner" ? "มุมมองเจ้าของ" : "มุมมองลูกบ้าน"}
    </span>
  );
}

export function Blob({ size, color, x, y }: { size: number; color: string; x: number | string; y: number | string }) {
  return <span className="blob" style={{ width: size, height: size, background: color, left: x, top: y }} />;
}

/* ---------- toast ---------- */
const ToastCtx = createContext<(msg: string) => void>(() => {});
export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<string | null>(null);
  const show = useCallback((m: string) => {
    setMsg(m);
    window.setTimeout(() => setMsg(null), 2200);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {msg && (
        <div className="toast" role="status">
          <Icon name="check" size={16} color="var(--success)" />
          {msg}
        </div>
      )}
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

/* ---------- async data hook ---------- */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [state, setState] = useState<{ data: T | null; error: unknown; loading: boolean }>({ data: null, error: null, loading: true });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    setState((s) => ({ ...s, loading: true, error: null }));
    fn().then(
      (data) => alive && setState({ data, error: null, loading: false }),
      (error) => alive && setState({ data: null, error, loading: false }),
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  return { ...state, reload: () => setTick((t) => t + 1) };
}
