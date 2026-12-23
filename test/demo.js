// npm run demo — ลองทั้งระบบด้วยข้อมูลตัวอย่าง ไม่ต้องมี Supabase (ปิดแล้วข้อมูลหาย)
const { createApp } = require('../lib/app');
const { createAuth } = require('../lib/auth');
const { createSignalAnalyzer } = require('../lib/signal-ai');
const { createMemoryStore } = require('./memory-store');

const samples = [
    ['อาคาร11', 'ชั้น 2 โซน A', 1, 'หลุดบ่อยมากช่วงบ่าย', 'pending'],
    ['อาคาร11', '11/0204', 2, 'เน็ตช้ามาก เปิดเว็บไม่ขึ้น', 'pending'],
    ['อาคาร11', 'ห้องสมุด', 1, '-', 'resolved'],
    ['อาคารอเนกประสงค์', 'ลานกิจกรรม', 2, 'คนเยอะแล้วต่อไม่ติด', 'pending'],
    ['อาคารอเนกประสงค์', 'เวที', 3, '-', 'resolved'],
    ['อาคาร5', '5/0116', 3, 'ช้าช่วงเย็น', 'pending'],
    ['อาคารศูนย์อาหาร1', 'โซนที่นั่ง', 4, 'สัญญาณเต็มแต่เน็ตไม่วิ่ง', 'pending']
];
const store = createMemoryStore(samples.map(([location, room, signal_level, details, status], i) => ({
    username: `6500${i + 1} - ผู้ใช้ตัวอย่าง ${i + 1}`,
    location, room, signal_level, details, status, problem: '-'
})));

const port = process.env.PORT || 8080;
createApp({
    store,
    auth: createAuth({ password: 'demo' }),
    analyzer: createSignalAnalyzer({ ocrUrl: process.env.OCR_SERVICE_URL || 'http://localhost:5000' })
}).listen(port, '127.0.0.1', err => {
    if (err) throw err;
    console.log(`โหมดสาธิต: http://localhost:${port}  (ผู้ดูแล: admin / demo)`);
});
