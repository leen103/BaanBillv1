export interface AiReading {
  value: number | null;
  confidence: "high" | "medium" | "low" | null;
  note: string | null;
}


const RETRY = new Set([429, 500, 502, 503, 504]);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** เรียก Gemini — ถ้าเซิร์ฟเวอร์ Google ยุ่ง (503/429) จะลองซ้ำ แล้วสลับไปโมเดลสำรอง */
async function callGemini(key: string, prompt: string, image: Uint8Array, mime: string): Promise<{ text: string } | { status: number }> {
  const models = (process.env.GEMINI_MODELS || "gemini-3.6-flash,gemini-flash-latest,gemini-3.5-flash-lite").split(",")
    .map((m) => m.trim())
    .filter((m, i, a) => m && a.indexOf(m) === i);
  const contents = [{ role: "user", parts: [{ text: prompt }, { inline_data: { mime_type: mime, data: Buffer.from(image).toString("base64") } }] }];
  // อ่านเลขไม่ต้อง "คิดนาน" → ตั้ง thinking ต่ำสุด ช่วยให้เร็วขึ้นมาก (ถ้าโมเดลไม่รองรับจะลองแบบไม่ตั้งแทน)
  const fast = JSON.stringify({ contents, generationConfig: { responseMimeType: "application/json", temperature: 0, thinkingConfig: { thinkingLevel: "minimal" } } });
  const plain = JSON.stringify({ contents, generationConfig: { responseMimeType: "application/json", temperature: 0 } });
  let last = 0;
  const deadline = Date.now() + 45_000; // ทั้งหมดไม่เกิน 45 วิ (ฟังก์ชันตัดที่ 60 วิ)
  for (const [mi, model] of models.entries()) {
    let body = fast;
    for (let attempt = 0; attempt < 3; attempt++) {
      const left = deadline - Date.now();
      if (left < 3000) return { status: last || 504 };
      let res: Response;
      try {
        res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-goog-api-key": key },
          body,
          signal: AbortSignal.timeout(Math.min(mi === 0 ? 25_000 : 12_000, left)),
        });
      } catch {
        console.warn(`gemini ${model} -> timeout`);
        last = 504;
        break; // ตัวนี้ช้าเกิน → ลองโมเดลถัดไป
      }
      console.log(`gemini ${model} -> ${res.status} in ${Date.now() - (deadline - 45_000)}ms`);
      if (res.ok) {
        const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
        return { text: data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "" };
      }
      last = res.status;
      console.warn(`gemini ${model} -> ${res.status}`);
      if (res.status === 400 && body === fast) { body = plain; continue; } // ไม่รองรับ thinkingLevel
      if (res.status === 404 || res.status === 400) break; // ชื่อโมเดลใช้ไม่ได้ → ข้ามไปตัวถัดไป
      if (!RETRY.has(res.status)) return { status: res.status };
      break; // ยุ่ง (503/429) → ข้ามไปโมเดลถัดไปเลย ไม่รอซ้ำตัวเดิม
    }
  }
  return { status: last };
}

const statusNote = (s: number) =>
  s === 504
    ? "AI ตอบช้าเกินไป — ลองถ่ายใหม่ หรือกรอกเลขเอง"
    : s === 503 || s === 500 || s === 502 || s === 504
    ? "เซิร์ฟเวอร์ AI ของ Google ยุ่งอยู่ (503) — ลองถ่ายใหม่อีกครั้ง หรือกรอกเลขเอง"
    : s === 429
      ? "ใช้ AI เกินโควต้าฟรีชั่วคราว (429) — รอสักครู่ หรือกรอกเลขเอง"
      : s === 401 || s === 403
        ? `GEMINI_API_KEY ใช้ไม่ได้ (${s}) — เช็ค key ใน Vercel`
        : `AI อ่านไม่สำเร็จ (${s}) — กรอกเลขเอง`;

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
  try {
    const out = await callGemini(key, prompt, image, mime);
    if ("status" in out) return { value: null, confidence: null, note: statusNote(out.status) };
    const text = out.text;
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
  try {
    const out = await callGemini(key, prompt, image, mime);
    if ("status" in out) return { error: statusNote(out.status) };
    const text = out.text;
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
