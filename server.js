require('dotenv').config({ quiet: true });
const path = require('path');
const { createClient } = require('@supabase/supabase-js');
const { createApp } = require('./lib/app');
const { createAuth } = require('./lib/auth');
const { createFileStore } = require('./lib/file-store');
const { createSignalAnalyzer } = require('./lib/signal-ai');
const { createSupabaseStore } = require('./lib/store');

const env = process.env;

let store = null;
if (env.SUPABASE_URL && env.SUPABASE_SERVICE_KEY) {
    store = createSupabaseStore(createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_KEY, {
        auth: { persistSession: false }
    }));
} else if (env.SUPABASE_URL || env.SUPABASE_SERVICE_KEY) {
    // ตั้งใจใช้ Supabase แต่ค่าไม่ครบ อย่าแอบไปเก็บลงไฟล์แทน
    console.warn('⚠️  ต้องตั้งทั้ง SUPABASE_URL และ SUPABASE_SERVICE_KEY — ตอนนี้บันทึกและอ่านข้อมูลไม่ได้');
} else {
    const dataDir = path.resolve(__dirname, env.DATA_DIR || 'data');
    store = createFileStore(dataDir);
    console.log(`💾 เก็บข้อมูลเป็นไฟล์ที่ ${dataDir}`);
}
if (!env.ADMIN_PASSWORD) console.warn('⚠️  ยังไม่ได้ตั้ง ADMIN_PASSWORD — เข้าหน้าผู้ดูแลไม่ได้');

const ocrUrl = env.OCR_SERVICE_URL || 'http://localhost:5000';

const app = createApp({
    store,
    auth: createAuth({
        username: env.ADMIN_USERNAME || undefined,
        password: env.ADMIN_PASSWORD,
        secret: env.SESSION_SECRET
    }),
    analyzer: createSignalAnalyzer({
        ocrUrl,
        geminiKey: env.GEMINI_API_KEY,
        geminiModel: env.GEMINI_MODEL || undefined
    }),
    trustProxy: Number(env.TRUST_PROXY ?? 1)
});

const port = env.PORT || 8080;
app.listen(port, err => {
    if (err) throw err;
    console.log(`🚀 WiFi Report: http://localhost:${port}`);
    console.log(`🔗 OCR service: ${ocrUrl}`);
});
