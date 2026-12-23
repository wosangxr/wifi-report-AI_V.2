# 📶 Wi-Fi Report AI (V.2)

เว็บแจ้งปัญหาสัญญาณ Wi-Fi / 4G / 5G ในมหาวิทยาลัย ผู้ใช้แนบภาพแคปหน้าจอแล้วระบบอ่านจำนวนขีดสัญญาณให้อัตโนมัติ ผู้ดูแลติดตามและปิดเรื่องได้จากหน้าแดชบอร์ด

## ความสามารถ

- **หน้าแจ้งปัญหา** — แนบภาพให้ AI อ่านขีดสัญญาณ หรือเลือกระดับเอง พร้อมอันดับอาคารที่ถูกแจ้งมากที่สุดในเดือนนี้
- **หน้าผู้ดูแล** (`/admin`) — ค้นหา/กรองเรื่อง เปลี่ยนสถานะ ดูสถิติรายอาคาร และรายชื่ออาคารที่ควรตรวจสอบ
- **AI อ่านภาพ** — เรียก [AI-Detect-wifi-api](https://github.com/wosangxr/AI-Detect-wifi-api) (OpenCV + EasyOCR) และเลือกใช้ Gemini เป็นตัวสำรองได้

```text
เบราว์เซอร์ ──> wifi-report-AI_V.2 (repo นี้) ──> AI-Detect-wifi-api
                        └──> Supabase
```

> **ข้อจำกัดของ AI:** อ่านไอคอนแบบ *แท่งขีด* 4-5 แท่ง (ทดสอบกับภาพจาก iPhone จริงและภาพจำลอง) ยังอ่านไอคอนพัด Wi-Fi และไอคอนสามเหลี่ยมของ Android บางรุ่นไม่ได้ กรณีนั้นผู้ใช้เลือกระดับเองได้

## ลองเล่นทันที (ไม่ต้องมีฐานข้อมูล)

ต้องมี Node.js 20 ขึ้นไป

```bash
npm install
npm run demo
```

เปิด http://localhost:8080 — ผู้ดูแลใช้ `admin` / `demo` ข้อมูลจะหายเมื่อปิดโปรแกรม

## ติดตั้งใช้งานจริง

1. คัดลอก `.env.example` เป็น `.env` แล้วใส่ค่า

   | ตัวแปร | จำเป็น | ความหมาย |
   |---|---|---|
   | `SUPABASE_URL` | ✅ | URL ของโปรเจกต์ Supabase |
   | `SUPABASE_SERVICE_KEY` | ✅ | secret / service_role key (ห้ามใส่ในหน้าเว็บ) |
   | `ADMIN_PASSWORD` | ✅ | รหัสผ่านผู้ดูแล ถ้าไม่ตั้งจะเข้าไม่ได้ |
   | `ADMIN_USERNAME` | | ค่าเริ่มต้น `admin` |
   | `OCR_SERVICE_URL` | ✅ | URL ของ AI-Detect-wifi-api ค่าเริ่มต้น `http://localhost:5000` |
   | `SESSION_SECRET` | แนะนำ | ข้อความสุ่มยาว ๆ ให้การล็อกอินอยู่ต่อหลังรีสตาร์ต |
   | `GEMINI_API_KEY` | | เปิดใช้ Gemini เมื่อ OCR อ่านภาพไม่ออก (ภาพจะถูกส่งไปที่ Google) |
   | `GEMINI_MODEL` | | ค่าเริ่มต้น `gemini-flash-latest` |
   | `TRUST_PROXY` | | จำนวน reverse proxy หน้าเว็บ ค่าเริ่มต้น `1` |

2. รันเว็บ

   ```bash
   npm start
   ```

3. รัน [AI-Detect-wifi-api](https://github.com/wosangxr/AI-Detect-wifi-api) ตาม README ของ repo นั้น

   ถ้าไม่รัน เว็บยังใช้ได้ตามปกติโดยผู้ใช้เลือกระดับสัญญาณเอง

4. รัน [`supabase/setup.sql`](supabase/setup.sql) ใน Supabase SQL Editor เพื่อสร้างตารางและ **ปิดสิทธิ์ของ key สาธารณะ**

### Docker

image นี้มีเฉพาะเว็บ ให้ deploy AI-Detect-wifi-api แยก แล้วใส่ URL ใน `OCR_SERVICE_URL`

```bash
docker build -t wifi-report-ai .
```

```bash
docker run -d -p 8080:8080 --env-file .env --name wifi-report wifi-report-ai
```

## ⚠️ อัปเกรดจากเวอร์ชันก่อน

เวอร์ชันก่อนให้หน้าเว็บอ่านและแก้ฐานข้อมูลโดยตรงด้วย publishable key และฝังรหัสผู้ดูแลไว้ในหน้าเว็บ ทั้งสองอย่างยังอยู่ในประวัติ Git ให้ทำตามลำดับนี้

1. ตั้ง `SUPABASE_SERVICE_KEY` และ `ADMIN_PASSWORD` (อย่าใช้รหัสเดิม) แล้ว deploy
2. รัน `supabase/setup.sql` — ถ้ายังไม่รัน คนที่มี key เดิมอาจยังเข้าถึงข้อมูลได้
3. ดูผลลัพธ์ท้ายสคริปต์ แล้วลบ Storage policy ที่ให้คนทั่วไปอัปโหลดเข้า `wifi_images`

## โครงสร้าง

```text
server.js            อ่านค่าตั้งค่าและเริ่ม server
lib/app.js           เส้นทาง API และการตรวจข้อมูล
lib/auth.js          ล็อกอินผู้ดูแล (cookie ลงลายเซ็น)
lib/store.js         อ่าน/เขียน Supabase
lib/signal-ai.js     เรียก AI-Detect-wifi-api และ Gemini
public/              หน้าเว็บ (เฉพาะโฟลเดอร์นี้ที่เปิดสาธารณะ)
supabase/setup.sql   ตารางและสิทธิ์
test/                เทสต์ฝั่ง Node และโหมดสาธิต
```

## API

| Method | Path | สิทธิ์ | |
|---|---|---|---|
| GET | `/api/health` | ทุกคน | สถานะระบบ |
| POST | `/api/analyze-signal` | ทุกคน | อ่านระดับสัญญาณจากภาพ |
| POST | `/api/submit` | ทุกคน | แจ้งปัญหา |
| GET | `/api/ranking` | ทุกคน | จำนวนแจ้งต่ออาคารเดือนนี้ |
| POST | `/api/admin/login`, `/api/admin/logout` | ทุกคน | เข้า/ออกระบบผู้ดูแล |
| GET | `/api/admin/session` | ทุกคน | ตรวจว่าล็อกอินอยู่ไหม |
| GET | `/api/issues` | ผู้ดูแล | รายการทั้งหมด |
| PUT | `/api/issues/:id/status` | ผู้ดูแล | `pending` หรือ `resolved` |
| DELETE | `/api/issues/:id` | ผู้ดูแล | ลบรายการ |
| POST | `/api/reset` | ผู้ดูแล | เริ่มนับอันดับใหม่ |
| POST | `/api/clear-all` | ผู้ดูแล | ล้างทุกรายการ |

## ทดสอบ

```bash
npm test
```
