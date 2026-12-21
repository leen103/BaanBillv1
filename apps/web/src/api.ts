import type { Bill, BillFields, Me, OwnerMonth, Period, Reading, RentBill, RentRate, RentSlip, Tariffs, TenantMonth, Utility } from "@baanbill/core";
import { authHeaders } from "./supabase";

export class ApiError extends Error {
  constructor(public status: number, message: string, public data: Record<string, unknown> | null = null) {
    super(message);
  }
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = { ...(await authHeaders()), ...((init?.headers as Record<string, string>) ?? {}) };
  const res = await fetch(`/api${path}`, { ...init, headers });
  const text = await res.text();
  let data: ({ error?: string } & Record<string, unknown>) | null = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    // เซิร์ฟเวอร์ตอบเป็นข้อความธรรมดา (เช่น หมดเวลา 504) แทน JSON
    throw new ApiError(res.status, res.status === 504 ? "ระบบตอบช้าเกินไป (หมดเวลา) — ลองใหม่ หรือกดกรอกเลขเอง" : `เซิร์ฟเวอร์มีปัญหา (${res.status}) — ลองใหม่อีกครั้ง`);
  }
  if (!res.ok) throw new ApiError(res.status, data?.error ?? `เกิดข้อผิดพลาด (${res.status})`, data);
  return data as unknown as T;
}
const json = (method: string, body?: unknown): RequestInit => ({
  method,
  headers: { "content-type": "application/json" },
  body: body === undefined ? undefined : JSON.stringify(body),
});

export interface OpenRound {
  month: string;
  prevSub: number | null;
  prevSubDate: string | null;
}
export interface Notice {
  id: string;
  group: "action" | "info";
  tone: "ok" | "warn" | "error" | "info" | "primary";
  icon: string;
  title: string;
  body: string;
  at: string;
  to: string;
  action?: string;
}
export interface RentQr {
  payload: string;
  amount: number;
  name: string;
  masked?: string;
  houses?: string[];
  month?: string;
}
export interface RentSettings {
  promptpay: { type: "phone" | "id"; id: string; name: string } | null;
  dueDay: number;
  startMonth?: string;
}
export interface UserRow {
  id: string;
  email: string;
  role: "owner" | "tenant" | null;
  status: "active" | "pending";
  created_at: string;
}

export const api = {
  config: () => req<{ supabase: boolean; dev: boolean; ai: boolean; devAccounts: { email: string; label: string }[] }>("/auth/config"),
  me: () => req<Me>("/me"),
  setRole: (role: "owner" | "tenant") => req<{ ok: true }>("/me/role", json("POST", { role })),
  ownerMonths: () => req<OwnerMonth[]>("/months"),
  tenantMonths: () => req<TenantMonth[]>("/months"),
  openRounds: () => req<Record<Utility, OpenRound>>("/rounds/open"),
  period: (u: Utility, m: string) => req<Period>(`/periods/${u}/${m}`),
  lockedPrev: (u: Utility, m: string) => req<{ mainPrev: number | null; subPrev: number | null }>(`/periods/${u}/${m}/prev`),
  savePeriod: (u: Utility, m: string, body: Partial<Period>) => req<Period>(`/periods/${u}/${m}`, json("PUT", body)),
  readings: (status?: string) => req<Reading[]>(`/readings${status ? `?status=${status}` : ""}`),
  uploadReading: (form: FormData) => req<Reading>("/readings", { method: "POST", body: form }),
  confirmReading: (id: string, value: number, readDate: string) => req<{ ok: true; status: string }>(`/readings/${id}/confirm`, json("PATCH", { value, readDate })),
  reviewReading: (id: string, action: "approve" | "edit" | "retake" | "reject", value?: number, note?: string) =>
    req<{ ok: true }>(`/readings/${id}/review`, json("POST", { action, value, note })),
  /** รูปต้องส่ง token ไปด้วย จึงโหลดเป็น blob URL */
  photoBlobUrl: async (readingId: string) => {
    const res = await fetch(`/api/photos/${readingId}`, { headers: await authHeaders() });
    if (!res.ok) throw new ApiError(res.status, "โหลดรูปไม่สำเร็จ");
    return URL.createObjectURL(await res.blob());
  },
  bills: (q: { status?: string; month?: string } = {}) => req<Bill[]>(`/bills?${new URLSearchParams(Object.entries(q).filter(([, v]) => v) as [string, string][])}`),
  uploadBill: (form: FormData) => req<Bill>("/bills", { method: "POST", body: form }),
  confirmBill: (id: string, body: BillFields & { month: string }) => req<{ ok: true; status: string; month: string }>(`/bills/${id}/confirm`, json("PATCH", body)),
  reviewBill: (id: string, body: Partial<BillFields> & { action: "approve" | "reject"; month?: string; note?: string }) =>
    req<{ ok: true; status: string; month?: string }>(`/bills/${id}/review`, json("POST", body)),
  billPhotoBlobUrl: async (billId: string) => {
    const res = await fetch(`/api/bill-photos/${billId}`, { headers: await authHeaders() });
    if (!res.ok) throw new ApiError(res.status, "โหลดรูปไม่สำเร็จ");
    return URL.createObjectURL(await res.blob());
  },
  confirmPayment: (month: string, amount: number, date: string, utility: Utility | "all" = "all") =>
    req<{ ok: true }>(`/payments/${month}`, json("POST", { amount, date, utility })),
  undoPayment: (month: string, utility?: Utility) => req<{ ok: true }>(`/payments/${month}${utility ? `?utility=${utility}` : ""}`, json("DELETE")),
  settings: () => req<{ tariffs: Tariffs }>("/settings"),
  saveSettings: (tariffs: Tariffs) => req<{ ok: true }>("/settings", json("PUT", { tariffs })),
  notifications: () => req<Notice[]>("/notifications"),
  rentHistory: (year: number) => req<{ year: number; years: number[]; months: RentBill[] }>(`/rent-history/${year}`),
  rent: (month?: string) => req<RentBill>(month ? `/rent/${month}` : "/rent"),
  rentQr: (month: string, houses: string[]) => req<RentQr>(`/rent/${month}/qr?houses=${encodeURIComponent(houses.join(","))}`),
  uploadSlip: (month: string, form: FormData) => req<{ slip: RentSlip; expected: number; note: string | null }>(`/rent/${month}/slips`, { method: "POST", body: form }),
  submitSlip: (id: string) => req<{ ok: true }>(`/rent/slips/${id}/submit`, json("POST")),
  deleteSlip: (id: string) => req<{ ok: true }>(`/rent/slips/${id}`, json("DELETE")),
  rejectSlip: (id: string) => req<{ ok: true }>(`/rent/slips/${id}/reject`, json("POST")),
  slipPhotoBlobUrl: async (id: string) => {
    const res = await fetch(`/api/rent-slip-photos/${id}`, { headers: await authHeaders() });
    if (!res.ok) throw new ApiError(res.status, "โหลดรูปไม่สำเร็จ");
    return URL.createObjectURL(await res.blob());
  },
  confirmRent: (month: string, houses: string[], date: string, amounts?: Record<string, number>) => req<{ ok: true }>(`/rent/${month}/confirm`, json("POST", { houses, date, amounts })),
  undoRent: (month: string, houses: string[]) => req<{ ok: true }>(`/rent/${month}/confirm?houses=${encodeURIComponent(houses.join(","))}`, json("DELETE")),
  rentRates: () => req<RentRate[]>("/rent-rates"),
  saveRentRate: (body: { house: string; fromMonth: string; amount: number; notify: boolean }) => req<RentRate[]>("/rent-rates", json("POST", body)),
  deleteRentRate: (id: string) => req<RentRate[]>(`/rent-rates/${id}`, json("DELETE")),
  rentSettings: () => req<RentSettings>("/settings/rent"),
  saveRentSettings: (body: Partial<RentSettings>) => req<RentSettings>("/settings/rent", json("PUT", body)),
  testQr: () => req<RentQr>("/settings/rent/test-qr"),
  users: () => req<UserRow[]>("/users"),
  setUserStatus: (id: string, status: "active" | "pending") => req<{ ok: true }>(`/users/${id}`, json("PATCH", { status })),
  revokeUser: (id: string) => req<{ ok: true }>(`/users/${id}`, json("DELETE")),
};

/** ย่อรูปก่อนอัปโหลด (ยาวสุด 1600px, JPEG) — ถ้าเบราว์เซอร์เปิดไฟล์ไม่ได้ ส่งไฟล์เดิม */
export async function compressImage(file: File, max = 1600): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.82));
    return blob ?? file;
  } catch {
    return file;
  }
}

/** วันที่ถ่ายจากไฟล์ (ถ้ามี) ไม่งั้นใช้วันที่แก้ไขไฟล์ */
export function fileDate(file: File): string {
  const d = new Date(file.lastModified || Date.now());
  const off = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - off).toISOString().slice(0, 10);
}

export function todayISO(): string {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.cssText = "position:fixed;opacity:0";
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    ta.remove();
    return ok;
  }
}
