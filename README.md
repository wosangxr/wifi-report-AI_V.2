# 📶 Wi-Fi Report AI (V.2)

ระบบเว็บแอปพลิเคชันสำหรับรายงานและวิเคราะห์ปัญหาสัญญาณ Wi-Fi ช่วยให้ผู้ใช้งานแจ้งจุดที่มีปัญหาได้อย่างรวดเร็ว พร้อมระบบแดชบอร์ดสำหรับผู้ดูแลระบบ และการประมวลผลวิเคราะห์ข้อมูลด้วย AI

---

## ✨ Features

- **User Reporting:** หน้าฟอร์มสำหรับผู้ใช้ทั่วไป เพื่อส่งรายงานจุดอับสัญญาณหรือปัญหาอินเทอร์เน็ต (`index.html`)
- **Admin Dashboard:** ระบบหลังบ้านสำหรับตรวจสอบสถานะ จัดการ และติดตามการแก้ไขปัญหา (`admin.html`)
- **AI Analysis:** ระบบประมวลผลและคัดกรองข้อมูลรายงานอัตโนมัติด้วย AI
- **Dockerized Setup:** รองรับการ Deploy และรันบน Container ได้ทันทีผ่าน Docker

---

## 🛠️ Tech Stack

- **Frontend:** HTML5, CSS3, JavaScript (Vanilla JS)
- **Backend:** Node.js, Express.js
- **Containerization & Ops:** Docker, Bash (`start.sh`)

---

## 📁 Project Structure

```text
wifi-report-AI_V.2/
├── index.html        # หน้าแจ้งปัญหาสัญญาณ Wi-Fi สำหรับผู้ใช้งาน
├── admin.html        # หน้าแดชบอร์ดสำหรับผู้ดูแลระบบ
├── styles.css        # สไตล์และหน้าตา UI ของระบบ
├── app.js            # ตรรกะฝั่ง Client-side (การส่ง Form / ดึงข้อมูล)
├── server.js         # RESTful API Server และ Logic ฝั่ง Backend
├── Dockerfile        # การตั้งค่า Container สำหรับ Production
├── start.sh          # Shell script สำหรับเริ่มต้นการทำงานของระบบ
├── package.json      # รายการ Dependencies และ Scripts ของ Node.js
└── .gitignore        # ไฟล์และโฟลเดอร์ที่ไม่ต้องการนำขึ้น Git

## Getting Started
git clone [https://github.com/wosangxr/wifi-report-AI_V.2.git](https://github.com/wosangxr/wifi-report-AI_V.2.git)
cd wifi-report-AI_V.2

## ติดตั้ง Dependencies
npm install

## รันเซิร์ฟเวอร์

npm start
# หรือรันผ่าน start.sh
chmod +x start.sh
./start.sh

## วิธีรันด้วย Docker
docker build -t wifi-report-ai:v2 .

## Run Container
docker run -d -p 3000:3000 --name wifi-report-app wifi-report-ai:v2

## Environment Variables (ถ้ามี)
PORT=3000
# AI_API_KEY=your_api_key_here
ในส่วนของฟีเจอร์ AI ของโปรเจกต์นี้ ตัวระบบใช้ API ของโมเดลตัวไหน (เช่น Gemini API หรือ OpenAI)
