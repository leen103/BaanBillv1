export interface AiReading {
  value: number | null;
  confidence: "high" | "medium" | "low" | null;
  note: string | null;
}

/**
 * ให้ Gemini อ่านเลขมิเตอร์จากรูป — เป็นแค่ "ข้อเสนอ" คนต้องยืนยันเสมอ
 * ถ้าไม่ได้ตั้ง GEMINI_API_KEY จะคืน null แล้วให้กรอกเลขเอง
 */
export async function readMeter(image: Uint8Array, mime: string, utility: "electric" | "water", prevValue: number | null): Promise<AiReading> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return { value: null, confidence: null, note: "ยังไม่ได้ตั้งค่า GEMINI_API_KEY — กรอกเลขเอง" };
  const kind =
    utility === "electric"
      ? "an electricity kWh meter (Thai PEA single-phase). Black drums are whole kWh, the red drum is 0.1 kWh (one decimal)."
      : "a water meter in cubic metres (Thai PWA). Black drums are whole m³, red drums are litres (three decimals).";
  const prompt = [
    `This photo shows ${kind}`,
    "Read the odometer register only (ignore serial numbers, dials and stickers).",
    "If a drum is between two digits, use the LOWER digit and say so in the note.",
    prevValue != null ? `The previous reading was ${prevValue}; a correct new reading is normally equal or larger.` : "",
    'Answer only JSON: {"value": number|null, "confidence": "high"|"medium"|"low", "note": "short note in Thai"}',
  ].join(" ");
  const model = process.env.GEMINI_MODEL || "gemini-3.7-flash";
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }, { inline_data: { mime_type: mime, data: Buffer.from(image).toString("base64") } }] }],
        generationConfig: { responseMimeType: "application/json", temperature: 0 },
      }),
    });
    if (!res.ok) return { value: null, confidence: null, note: `AI อ่านไม่สำเร็จ (${res.status}) — กรอกเลขเอง` };
    const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
    const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
    const parsed = JSON.parse(text.replace(/^```json|```$/g, "").trim()) as Partial<AiReading>;
    const value = typeof parsed.value === "number" && Number.isFinite(parsed.value) ? parsed.value : null;
    const confidence = parsed.confidence === "high" || parsed.confidence === "medium" || parsed.confidence === "low" ? parsed.confidence : null;
    return { value, confidence, note: typeof parsed.note === "string" ? parsed.note.slice(0, 200) : null };
  } catch {
    return { value: null, confidence: null, note: "AI อ่านไม่สำเร็จ — กรอกเลขเอง" };
  }
}

export interface AiBill {
  month: string | null;
  mainPrev: number | null;
  mainCur: number | null;
  mainReadDate: string | null;
  ft: number | null;
  billTotal: number | null;
  dueDate: string | null;
  confidence: "high" | "medium" | "low" | null;
  note: string | null;
}

const EMPTY_BILL: AiBill = { month: null, mainPrev: null, mainCur: null, mainReadDate: null, ft: null, billTotal: null, dueDate: null, confidence: null, note: null };

async function gemini(prompt: string, image: Uint8Array, mime: string): Promise<unknown | { error: string }> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return { error: "ยังไม่ได้ตั้งค่า GEMINI_API_KEY — กรอกเอง" };
  const model = process.env.GEMINI_MODEL || "gemini-3.7-flash";
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }, { inline_data: { mime_type: mime, data: Buffer.from(image).toString("base64") } }] }],
        generationConfig: { responseMimeType: "application/json", temperature: 0 },
      }),
    });
    if (!res.ok) return { error: `AI อ่านไม่สำเร็จ (${res.status}) — กรอกเอง` };
    const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
    const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
    return JSON.parse(text.replace(/^```json|```$/g, "").trim());
  } catch {
    return { error: "AI อ่านไม่สำเร็จ — กรอกเอง" };
  }
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() && Number.isFinite(Number(v.replace(/,/g, ""))) ? Number(v.replace(/,/g, "")) : null);
const isoDate = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? (Number(v.slice(0, 4)) > 2400 ? `${Number(v.slice(0, 4)) - 543}${v.slice(4)}` : v) : null);
const beMonth = (v: unknown) => {
  if (typeof v !== "string" || !/^\d{4}-\d{2}$/.test(v)) return null;
  const y = Number(v.slice(0, 4));
  return `${y < 2400 ? y + 543 : y}${v.slice(4)}`;
};

/**
 * ให้ Gemini อ่านบิลค่าไฟ PEA / ค่าน้ำ กปภ. — เป็นแค่ "ข้อเสนอ" คนต้องตรวจก่อนบันทึก
 */
export async function readBill(image: Uint8Array, mime: string, utility: "electric" | "water"): Promise<AiBill> {
  const kind =
    utility === "electric"
      ? "a Thai Provincial Electricity Authority (PEA / การไฟฟ้าส่วนภูมิภาค) electricity bill or receipt"
      : "a Thai Provincial Waterworks Authority (PWA / การประปาส่วนภูมิภาค) water bill or receipt";
  const prompt = [
    `This photo shows ${kind}.`,
    "Extract these fields:",
    "month: the billing month as Buddhist-era 'YYYY-MM' (e.g. ประจำเดือน ต.ค. 2569 → '2569-10');",
    "mainPrev: previous meter reading (เลขอ่านครั้งก่อน / จดครั้งก่อน); mainCur: current meter reading (เลขอ่านครั้งนี้ / จดครั้งหลัง);",
    "mainReadDate: date of the current meter reading (วันที่จดเลขอ่าน) as Gregorian 'YYYY-MM-DD';",
    utility === "electric" ? "ft: the Ft rate per unit in baht (ค่า Ft ต่อหน่วย, e.g. 0.1623), not the Ft amount;" : "ft: null;",
    "billTotal: the total amount to pay in baht including VAT (รวมเงินที่ต้องชำระ);",
    "dueDate: payment due date (กำหนดชำระ / ชำระภายใน) as Gregorian 'YYYY-MM-DD'.",
    "Thai years are Buddhist era: subtract 543 for Gregorian dates. Use null for anything not visible.",
    'Answer only JSON: {"month","mainPrev","mainCur","mainReadDate","ft","billTotal","dueDate","confidence":"high"|"medium"|"low","note":"short note in Thai"}',
  ].join(" ");
  const out = (await gemini(prompt, image, mime)) as Record<string, unknown>;
  if (!out || typeof out !== "object") return { ...EMPTY_BILL, note: "AI อ่านไม่สำเร็จ — กรอกเอง" };
  if ("error" in out) return { ...EMPTY_BILL, note: String(out.error) };
  const c = out.confidence;
  return {
    month: beMonth(out.month),
    mainPrev: num(out.mainPrev),
    mainCur: num(out.mainCur),
    mainReadDate: isoDate(out.mainReadDate),
    ft: utility === "electric" ? num(out.ft) : null,
    billTotal: num(out.billTotal),
    dueDate: isoDate(out.dueDate),
    confidence: c === "high" || c === "medium" || c === "low" ? c : null,
    note: typeof out.note === "string" ? out.note.slice(0, 200) : null,
  };
}
