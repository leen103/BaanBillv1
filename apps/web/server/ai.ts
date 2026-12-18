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
