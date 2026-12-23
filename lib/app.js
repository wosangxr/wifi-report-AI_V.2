const path = require('path');
const express = require('express');
const multer = require('multer');
const { rateLimit } = require('express-rate-limit');
const { BUILDINGS } = require('../public/shared.js');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const STATUSES = ['pending', 'resolved'];

const CSP = [
    "default-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://unpkg.com",
    'font-src https://fonts.gstatic.com https://unpkg.com',
    "img-src 'self' blob: data: https:",
    "frame-ancestors 'none'"
].join('; ');

// นามสกุลไฟล์มาจากชนิดที่อนุญาตเท่านั้น ไม่เชื่อชื่อไฟล์ที่ผู้ใช้ส่งมา
const IMAGE_TYPES = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'image/heic': 'heic',
    'image/heif': 'heif'
};

class BadRequest extends Error {
    status = 400;
}

const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 15 * 1024 * 1024, files: 1 },
    fileFilter(req, file, done) {
        if (IMAGE_TYPES[file.mimetype]) done(null, true);
        else done(new BadRequest('รองรับเฉพาะไฟล์ภาพ JPG, PNG, WebP, GIF หรือ HEIC'));
    }
});

function text(value, label, { max, required = true }) {
    const result = typeof value === 'string' ? value.trim() : '';
    if (required && !result) throw new BadRequest(`กรุณากรอก${label}`);
    if (result.length > max) throw new BadRequest(`${label}ยาวเกิน ${max} ตัวอักษร`);
    return result;
}

function parseReport(body = {}) {
    const studentId = text(body.student_id, 'รหัสนักศึกษา / บุคลากร', { max: 30 });
    const fullname = text(body.fullname, 'ชื่อ - นามสกุล', { max: 100 });
    const signal = Number(body.signal);
    if (!BUILDINGS.includes(body.location)) throw new BadRequest('กรุณาเลือกอาคาร');
    if (![1, 2, 3, 4].includes(signal)) throw new BadRequest('กรุณาระบุระดับสัญญาณ 1-4');
    return {
        username: `${studentId} - ${fullname}`,
        location: body.location,
        room: text(body.room, 'เลขห้อง / บริเวณ', { max: 100 }),
        problem: 'พบปัญหาจากภาพถ่าย',
        signal_level: signal,
        details: text(body.details, 'รายละเอียด', { max: 1000, required: false }) || '-'
    };
}

/** วันแรกของเดือนนี้ตามเวลาไทย (UTC+7 ไม่มี DST) */
function startOfMonthBangkok(now = new Date()) {
    const offset = 7 * 60 * 60 * 1000;
    const local = new Date(now.getTime() + offset);
    return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) - offset);
}

/** @param store null เมื่อตั้งค่าที่เก็บข้อมูลไม่ครบ — เว็บยังเปิดได้แต่ API ข้อมูลจะตอบ 503 */
function createApp({ store, auth, analyzer, trustProxy = 1 }) {
    const app = express();
    app.set('trust proxy', trustProxy);
    app.disable('x-powered-by');

    app.use((req, res, next) => {
        res.set({
            'Content-Security-Policy': CSP,
            'X-Content-Type-Options': 'nosniff',
            'Referrer-Policy': 'same-origin'
        });
        next();
    });
    app.use(express.json({ limit: '10kb' }));
    app.get('/admin', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'admin.html')));
    app.use(express.static(PUBLIC_DIR));

    const needStore = (req, res, next) => {
        if (store) return next();
        res.status(503).json({ success: false, error: 'ระบบยังไม่ได้เชื่อมต่อฐานข้อมูล' });
    };

    // ── สาธารณะ ──
    app.get('/api/health', async (req, res) => {
        res.json({
            status: 'ok',
            database: store ? 'configured' : 'missing',
            admin_login: auth.enabled ? 'configured' : 'missing',
            ocr_service: await analyzer.isOnline() ? 'online' : 'offline'
        });
    });

    app.post('/api/analyze-signal', upload.single('image'), async (req, res) => {
        if (!req.file) throw new BadRequest('ไม่พบไฟล์ภาพ');
        res.json(await analyzer.analyze(req.file));
    });

    app.post('/api/submit', needStore, upload.single('image'), async (req, res) => {
        const report = parseReport(req.body);
        let imageUrl = null;
        if (req.file) {
            try {
                imageUrl = await store.saveImage(req.file.buffer, {
                    extension: IMAGE_TYPES[req.file.mimetype],
                    contentType: req.file.mimetype
                });
            } catch (err) {
                // รูปเป็นหลักฐานเสริม ยังรับเรื่องต่อได้ แต่ต้องบอกผู้ใช้ว่ารูปไม่ถูกบันทึก
                console.error('[submit] อัปโหลดรูปไม่สำเร็จ:', err.message);
            }
        }
        await store.addReport({ ...report, image_url: imageUrl });
        res.status(201).json({ success: true, image_saved: req.file ? Boolean(imageUrl) : null });
    });

    // เฉพาะจำนวนต่ออาคาร ไม่มีชื่อหรือรหัสผู้แจ้ง
    app.get('/api/ranking', needStore, async (req, res) => {
        const counts = await store.countByLocation(startOfMonthBangkok());
        res.json(BUILDINGS
            .map(location => ({ location, count: counts[location] || 0 }))
            .sort((a, b) => b.count - a.count));
    });

    // ── ผู้ดูแลระบบ ──
    const loginLimit = rateLimit({
        windowMs: 15 * 60 * 1000,
        limit: 10,
        skipSuccessfulRequests: true,
        standardHeaders: true,
        legacyHeaders: false,
        message: { success: false, error: 'ลองผิดหลายครั้งเกินไป กรุณารอ 15 นาที' }
    });

    app.post('/api/admin/login', loginLimit, (req, res) => {
        if (!auth.enabled) {
            return res.status(503).json({ success: false, error: 'ยังไม่ได้ตั้งค่า ADMIN_PASSWORD บนเซิร์ฟเวอร์' });
        }
        if (!auth.checkPassword(req.body?.username, req.body?.password)) {
            return res.status(401).json({ success: false, error: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง' });
        }
        auth.startSession(req, res);
        res.json({ success: true });
    });
    app.post('/api/admin/logout', (req, res) => {
        auth.endSession(req, res);
        res.json({ success: true });
    });
    app.get('/api/admin/session', (req, res) => res.json({ authenticated: auth.isAdmin(req) }));

    const admin = [auth.requireAdmin, needStore];

    app.get('/api/issues', admin, async (req, res) => {
        res.set('Cache-Control', 'no-store').json(await store.listReports());
    });

    // รูปจากที่เก็บแบบไฟล์ (Supabase ใช้ลิงก์ของตัวเอง)
    app.get('/api/images/:name', admin, (req, res, next) => {
        if (!store.imageDir || !/^[\w-]+\.[a-z]+$/.test(req.params.name)) return next();
        res.set('Cache-Control', 'no-store').sendFile(req.params.name, { root: store.imageDir });
    });

    async function changeStatus(req, res, status) {
        if (!/^[\w-]{1,64}$/.test(req.params.id)) throw new BadRequest('รหัสรายการไม่ถูกต้อง');
        if (!await store.setStatus(req.params.id, status)) {
            return res.status(404).json({ success: false, error: 'ไม่พบรายการนี้' });
        }
        res.json({ success: true });
    }
    app.put('/api/issues/:id/status', admin, (req, res) => {
        if (!STATUSES.includes(req.body?.status)) throw new BadRequest('สถานะไม่ถูกต้อง');
        return changeStatus(req, res, req.body.status);
    });
    app.delete('/api/issues/:id', admin, (req, res) => changeStatus(req, res, 'deleted'));

    app.post('/api/reset', admin, async (req, res) => {
        await store.resetRanking();
        res.json({ success: true });
    });
    app.post('/api/clear-all', admin, async (req, res) => {
        await store.deleteAll();
        res.json({ success: true });
    });

    // ── ข้อผิดพลาด ──
    app.use('/api', (req, res) => res.status(404).json({ success: false, error: 'ไม่พบ API นี้' }));

    app.use((err, req, res, next) => {
        if (res.headersSent) return next(err);
        if (err.code === 'LIMIT_FILE_SIZE') {
            return res.status(413).json({ success: false, error: 'ไฟล์ภาพใหญ่เกิน 15 MB' });
        }
        const status = err instanceof multer.MulterError ? 400 : err.status || 500;
        if (status >= 500) console.error(`[${req.method} ${req.path}]`, err);
        const message = err instanceof BadRequest ? err.message
            : status < 500 ? 'คำขอไม่ถูกต้อง'
            : 'เกิดข้อผิดพลาดในระบบ กรุณาลองใหม่อีกครั้ง';
        res.status(status).json({ success: false, error: message });
    });

    return app;
}

module.exports = { createApp, startOfMonthBangkok };
