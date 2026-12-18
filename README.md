# BaanBill · สมุดค่าน้ำค่าไฟ

เว็บแอพ (PWA) แบ่งค่าน้ำค่าไฟระหว่างเจ้าของบ้านกับลูกบ้าน แบบมิเตอร์หลัก/มิเตอร์ย่อย
- **เจ้าของ** = มิเตอร์ย่อย · **ลูกบ้าน** = มิเตอร์หลัก − มิเตอร์ย่อย
- ค่าไฟ: ค่าพลังงานแบ่งตามสัดส่วนหน่วย · Ft คิดตามหน่วยของแต่ละคน · ค่าบริการ ÷ 2 · VAT 7% คิดจากยอดของแต่ละคน
- ถ่ายรูปมิเตอร์ย่อย → AI (Gemini) อ่านเลขให้ → ยืนยัน · ลูกบ้านถ่ายได้ เจ้าของตรวจก่อนใช้
- เจ้าของยืนยันรับเงินเองหลังเช็คใน LINE / แอปธนาคาร

| ส่วน | ใช้อะไร (ฟรีทั้งหมด) |
|---|---|
| หน้าเว็บ | React + Vite + PWA (ติดตั้งบนมือถือ/iPad ได้) |
| API | Hono บน Vercel Function |
| ฐานข้อมูล + ล็อกอิน | Supabase (Postgres + Google OAuth) |
| อ่านเลขมิเตอร์ | Google Gemini API (ไม่ใส่ก็ได้ กรอกเองแทน) |

```
packages/core/          สูตรคำนวณ PEA/กปภ. + ชนิดข้อมูล (มีเทส)
apps/web/src/           หน้าเว็บตามดีไซน์ Figma v2
apps/web/server/        API (app.ts = routes ทั้งหมด)
supabase/migrations/    ตาราง + ข้อมูลบิลเก่า (ก.ย.–ต.ค. 69)
```

---

## รันในเครื่อง (ไม่ต้องมี Supabase)

```bash
npm install
cp apps/web/.env.local.example apps/web/.env.local   # DEV_AUTH=true
npm run dev                                          # http://localhost:5173
```
ฐานข้อมูลจะใช้ PGlite (Postgres ในไฟล์ `apps/web/.pglite`) ล็อกอินด้วยช่อง "ล็อกอินทดสอบ" — ใส่ `owner@test.dev` เป็นเจ้าของ หรืออีเมลอื่นเป็นลูกบ้าน

```bash
npm test         # เทสสูตรคำนวณ (เทียบกับบิลจริง ก.ย./ต.ค. 69)
npm run typecheck
```

---

## Deploy

### 1. Supabase
1. สร้างโปรเจกต์ที่ supabase.com (Region: Singapore)
2. **SQL Editor** → วางและรัน `supabase/migrations/0001_init.sql` แล้วตามด้วย `0002_seed_history.sql`
3. **Authentication → Sign In / Providers → Google** → เปิด แล้วใส่ Client ID / Secret
   - สร้างที่ Google Cloud Console → APIs & Services → Credentials → OAuth client ID (Web)
   - Authorized redirect URI = `https://<project>.supabase.co/auth/v1/callback`
4. **Authentication → URL Configuration** → Site URL = `https://<ชื่อแอพ>.vercel.app` และเพิ่มใน Redirect URLs (เพิ่ม `http://localhost:5173` ด้วยถ้าจะทดสอบ Google ในเครื่อง)
5. จด **Project URL**, **anon key** (Project Settings → API) และ **Connection string → Transaction pooler** (พอร์ต 6543)

### 2. Gemini (ไม่บังคับ)
aistudio.google.com → Get API key

### 3. Vercel
1. Import repo `leen103/BaanBillv1` — Root Directory = รากของ repo (ไม่ต้องเปลี่ยน) · `vercel.json` ตั้ง build ไว้แล้ว
2. Settings → Environment Variables ใส่ตาม `apps/web/.env.example`:

| ตัวแปร | ค่า |
|---|---|
| `VITE_SUPABASE_URL` / `SUPABASE_URL` | Project URL |
| `VITE_SUPABASE_ANON_KEY` / `SUPABASE_ANON_KEY` | anon key |
| `DATABASE_URL` | Transaction pooler connection string |
| `OWNER_EMAILS` | Gmail ของเจ้าของ (คั่นด้วย `,`) |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | จาก AI Studio · `gemini-3.7-flash` |
| `CRON_SECRET` | ข้อความสุ่มยาว ๆ |

3. Deploy → เปิดเว็บ ล็อกอินด้วย Gmail ที่อยู่ใน `OWNER_EMAILS` → เลือก "เจ้าของบ้าน"
4. ส่งลิงก์ให้ลูกบ้าน → ล็อกอิน เลือก "ลูกบ้าน" → เจ้าของกดอนุมัติใน **ตั้งค่า**

> Vercel Cron เรียก `/api/cron/keepalive` วันละครั้ง กัน Supabase แผนฟรีถูกพักเมื่อไม่มีการใช้งาน 7 วัน

## ความปลอดภัย
- ข้อมูลทุกอย่างผ่าน API ฝั่งเซิร์ฟเวอร์ · ทุกตารางเปิด RLS โดยไม่มี policy → anon key อ่านตารางตรง ๆ ไม่ได้
- บทบาทเจ้าของจำกัดเฉพาะอีเมลใน `OWNER_EMAILS` · ลูกบ้านต้องรอเจ้าของอนุมัติ · ลูกบ้านเห็นเฉพาะยอดและรูปของตัวเอง
- `DEV_AUTH` ถูกปิดเสมอเมื่อรันบน Vercel · อย่า commit ไฟล์ `.env.local`

## ค่าที่ต้องอัปเดตเอง
- **Ft** เปลี่ยนทุก 4 เดือน (ม.ค., พ.ค., ก.ย.) → แก้ในหน้ากรอกบิลไฟแต่ละเดือน
- อัตราค่าน้ำ/ค่าไฟ/ค่าบริการ → **ตั้งค่า → อัตราค่าบริการ**
