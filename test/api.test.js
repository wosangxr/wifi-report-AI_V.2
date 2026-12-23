const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { createApp, startOfMonthBangkok } = require('../lib/app');
const { createAuth } = require('../lib/auth');
const { createFileStore } = require('../lib/file-store');
const { createSignalAnalyzer } = require('../lib/signal-ai');

const quietAnalyzer = {
    analyze: async () => ({ success: true, signal_level: 3 }),
    isOnline: async () => true
};

function tempDir(t) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wifi-test-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    return dir;
}

async function listen(t, handler) {
    const server = http.createServer(handler).listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    t.after(() => server.close());
    return `http://127.0.0.1:${server.address().port}`;
}

async function start(t, options = {}) {
    const store = 'store' in options ? options.store : createFileStore(tempDir(t));
    const url = await listen(t, createApp({
        store,
        auth: createAuth({ password: 'secret-pass' }),
        analyzer: quietAnalyzer,
        ...options
    }));
    const json = (method, path, body, cookie) => fetch(url + path, {
        method,
        headers: { 'Content-Type': 'application/json', ...(cookie && { cookie }) },
        body: body && JSON.stringify(body)
    });
    return {
        url, store, json,
        async login() {
            const res = await json('POST', '/api/admin/login', { username: 'admin', password: 'secret-pass' });
            assert.equal(res.status, 200);
            return res.headers.get('set-cookie').split(';')[0];
        }
    };
}

function reportForm(overrides = {}, image) {
    const form = new FormData();
    const fields = {
        student_id: '65001', fullname: 'สมชาย ใจดี', location: 'อาคารอเนกประสงค์',
        room: 'ชั้น 2', signal: '2', details: '', ...overrides
    };
    for (const [key, value] of Object.entries(fields)) form.append(key, value);
    if (image) form.append('image', image, image.name || 'shot.png');
    return form;
}
const submit = (app, form) => fetch(`${app.url}/api/submit`, { method: 'POST', body: form });
const png = new Blob(['fake'], { type: 'image/png' });

test('แจ้งปัญหาแล้วแอดมินเห็น และอันดับสาธารณะนับเพิ่ม', async t => {
    const app = await start(t);
    const res = await submit(app, reportForm({}, png));
    assert.equal(res.status, 201);
    assert.equal((await res.json()).image_saved, true);

    const [issue] = await (await app.json('GET', '/api/issues', null, await app.login())).json();
    assert.equal(issue.username, '65001 - สมชาย ใจดี');
    assert.equal(issue.signal_level, 2);
    assert.equal(issue.status, 'pending');

    const ranking = await (await app.json('GET', '/api/ranking')).json();
    assert.deepEqual(ranking[0], { location: 'อาคารอเนกประสงค์', count: 1 });
    assert.ok(!JSON.stringify(ranking).includes('สมชาย'), 'ต้องไม่เผยชื่อผู้แจ้ง');
});

test('ปฏิเสธข้อมูลไม่ถูกต้อง', async t => {
    const app = await start(t);
    const bad = [
        { location: 'SYSTEM_RESET' }, { signal: '5' }, { signal: '' }, { room: '   ' },
        { student_id: '' }, { fullname: 'ก'.repeat(101) }
    ];
    for (const overrides of bad) {
        assert.equal((await submit(app, reportForm(overrides))).status, 400, JSON.stringify(overrides));
    }
    const html = new Blob(['<script>'], { type: 'text/html' });
    assert.equal((await submit(app, reportForm({}, html))).status, 400);
    const huge = new Blob([Buffer.alloc(16 * 1024 * 1024)], { type: 'image/png' });
    assert.equal((await submit(app, reportForm({}, huge))).status, 413);
    assert.equal((await app.store.listReports()).length, 0);
});

test('อัปโหลดรูปไม่สำเร็จ ยังรับเรื่องและบอกผู้ใช้', async t => {
    t.mock.method(console, 'error', () => {});
    const store = createFileStore(tempDir(t));
    store.saveImage = async () => { throw new Error('storage down'); };
    const app = await start(t, { store });
    const res = await submit(app, reportForm({}, png));
    assert.equal(res.status, 201);
    assert.equal((await res.json()).image_saved, false);
    assert.equal((await store.listReports()).length, 1);
});

test('API ผู้ดูแลทุกตัวต้องล็อกอิน', async t => {
    const app = await start(t);
    await submit(app, reportForm());
    const endpoints = [
        ['GET', '/api/issues'], ['GET', '/api/images/x.png'], ['PUT', '/api/issues/1/status'], ['DELETE', '/api/issues/1'],
        ['POST', '/api/reset'], ['POST', '/api/clear-all']
    ];
    const expires = Date.now() + 1e6;
    for (const [method, path] of endpoints) {
        assert.equal((await app.json(method, path)).status, 401, path);
        const forged = `wifi_admin=${expires}.${'0'.repeat(64)}`;
        assert.equal((await app.json(method, path, null, forged)).status, 401, path);
    }
    assert.equal((await app.store.listReports()).length, 1);
});

test('ล็อกอินผิดถูกปฏิเสธ และถูกจำกัดจำนวนครั้ง', async t => {
    const app = await start(t);
    const attempt = password => app.json('POST', '/api/admin/login', { username: 'admin', password });
    for (let i = 0; i < 10; i++) assert.equal((await attempt('123456')).status, 401);
    assert.equal((await attempt('secret-pass')).status, 429);
});

test('ไม่ตั้ง ADMIN_PASSWORD แล้วเข้าไม่ได้ แม้ส่งรหัสว่าง', async t => {
    const app = await start(t, { auth: createAuth({ password: undefined }) });
    assert.equal((await app.json('POST', '/api/admin/login', { username: 'admin', password: '' })).status, 503);
    assert.equal((await app.json('GET', '/api/issues')).status, 401);
});

test('เปลี่ยนสถานะ ลบ ล้าง และรีเซ็ตอันดับ', async t => {
    const app = await start(t);
    const cookie = await app.login();
    for (let i = 0; i < 3; i++) await submit(app, reportForm());

    assert.equal((await app.json('PUT', '/api/issues/1/status', { status: 'resolved' }, cookie)).status, 200);
    assert.equal((await app.json('PUT', '/api/issues/1/status', { status: 'hacked' }, cookie)).status, 400);
    assert.equal((await app.json('PUT', '/api/issues/99/status', { status: 'resolved' }, cookie)).status, 404);
    assert.equal((await app.json('DELETE', '/api/issues/2', null, cookie)).status, 200);
    assert.deepEqual((await app.store.listReports()).map(r => [r.id, r.status]), [[3, 'pending'], [1, 'resolved']]);

    await new Promise(resolve => setTimeout(resolve, 5));
    await app.json('POST', '/api/reset', null, cookie);
    assert.equal((await (await app.json('GET', '/api/ranking')).json())[0].count, 0);
    assert.equal((await app.store.listReports()).length, 2, 'รีเซ็ตอันดับต้องไม่ลบรายการ');

    await app.json('POST', '/api/clear-all', null, cookie);
    assert.equal((await app.store.listReports()).length, 0);
});

test('ไม่มีฐานข้อมูล เว็บยังเปิดได้แต่ API ตอบ 503', async t => {
    const app = await start(t, { store: null });
    assert.equal((await fetch(app.url)).status, 200);
    assert.equal((await fetch(`${app.url}/admin`)).status, 200);
    assert.equal((await submit(app, reportForm())).status, 503);
});

test('ไม่เผยไฟล์ฝั่ง server และข้อความ error ภายใน', async t => {
    t.mock.method(console, 'error', () => {});
    const store = createFileStore(tempDir(t));
    store.countByLocation = async () => { throw new Error('password=hunter2'); };
    const app = await start(t, { store });
    for (const path of ['/server.js', '/package.json', '/lib/auth.js', '/.env']) {
        assert.equal((await fetch(app.url + path)).status, 404, path);
    }
    const res = await fetch(`${app.url}/api/ranking`);
    assert.equal(res.status, 500);
    assert.ok(!(await res.text()).includes('hunter2'));
});

test('ข้อมูลและรูปยังอยู่หลังเริ่ม server ใหม่ และรูปดูได้เฉพาะผู้ดูแล', async t => {
    const dir = tempDir(t);
    const before = await start(t, { store: createFileStore(dir) });
    const cookie = await before.login();
    for (let i = 0; i < 3; i++) await submit(before, reportForm({}, png));
    await before.json('PUT', '/api/issues/1/status', { status: 'resolved' }, cookie);
    await before.json('DELETE', '/api/issues/3', null, cookie);
    await before.json('POST', '/api/reset', null, cookie);

    const app = await start(t, { store: createFileStore(dir) });
    const admin = await app.login();
    const issues = await (await app.json('GET', '/api/issues', null, admin)).json();
    assert.deepEqual(issues.map(r => [r.id, r.status]), [[2, 'pending'], [1, 'resolved']]);
    assert.equal((await (await app.json('GET', '/api/ranking')).json())[0].count, 0);

    const image = issues[0].image_url;
    assert.equal((await app.json('GET', image)).status, 401);
    const res = await app.json('GET', image, null, admin);
    assert.equal(res.headers.get('content-type'), 'image/png');
    assert.equal(await res.text(), 'fake');
    for (const name of ['..%2freports.json', 'missing.png']) {
        assert.equal((await app.json('GET', `/api/images/${name}`, null, admin)).status, 404, name);
    }

    await submit(app, reportForm());
    assert.equal((await app.store.listReports())[0].id, 4, 'ต้องไม่ใช้เลขของรายการที่ลบแล้วซ้ำ');
});

test('แจ้งพร้อมกันหลายคน ไม่มีรายการหายหรือเลขซ้ำ', async t => {
    const dir = tempDir(t);
    const app = await start(t, { store: createFileStore(dir) });
    const results = await Promise.all(Array.from({ length: 30 }, () => submit(app, reportForm())));
    assert.ok(results.every(r => r.status === 201));
    const ids = (await createFileStore(dir).listReports()).map(r => r.id);
    assert.equal(new Set(ids).size, 30);
});

test('บันทึกลงดิสก์ไม่สำเร็จ ต้องบอกว่าไม่สำเร็จและไม่ค้างในรายการ', async t => {
    t.mock.method(console, 'error', () => {});
    const app = await start(t);
    const failing = t.mock.method(fs.promises, 'rename', async () => { throw new Error('disk full'); });
    assert.equal((await submit(app, reportForm())).status, 500);
    assert.equal((await app.store.listReports()).length, 0);
    failing.mock.restore();
    assert.equal((await submit(app, reportForm())).status, 201);
});

test('ไฟล์ข้อมูลเสีย ไม่เริ่มทำงานและไม่ทับไฟล์เดิม', t => {
    const dir = tempDir(t);
    const file = path.join(dir, 'reports.json');
    fs.writeFileSync(file, '{"reports": [');
    assert.throws(() => createFileStore(dir), /เสียหาย/);
    assert.equal(fs.readFileSync(file, 'utf8'), '{"reports": [');
});

test('analyzer อ่านผลจาก OCR service และทนต่อ service ล่ม', async t => {
    t.mock.method(console, 'error', () => {});
    let reply = { success: true, signal_strength: 3, network: '4G' };
    const ocrUrl = await listen(t, (req, res) => {
        req.resume();
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(req.url === '/api/analyze' ? reply : { status: 'ok' }));
    });
    const image = { buffer: Buffer.from('x'), mimetype: 'image/png' };
    const online = createSignalAnalyzer({ ocrUrl: `${ocrUrl}/` });
    assert.equal(await online.isOnline(), true);
    const result = await online.analyze(image);
    assert.equal(result.signal_level, 3);
    assert.equal(result.network, '4G');

    reply = { success: true, signal_strength: 5 };
    assert.equal((await online.analyze(image)).signal_level, 4);
    reply = { success: true };
    assert.equal((await online.analyze(image)).success, false);

    reply = { success: false, error: 'ไม่พบขีด' };
    assert.deepEqual(await online.analyze(image), { success: false, error: 'ไม่พบขีด' });

    const offline = createSignalAnalyzer({ ocrUrl: 'http://127.0.0.1:1' });
    assert.equal(await offline.isOnline(), false);
    assert.equal((await offline.analyze(image)).success, false);
});

test('เดือนนี้นับตามเวลาไทย', () => {
    // 31 ม.ค. 18:00 UTC = 1 ก.พ. 01:00 เวลาไทย
    assert.equal(startOfMonthBangkok(new Date('2026-01-31T18:00:00Z')).toISOString(), '2026-01-31T17:00:00.000Z');
    assert.equal(startOfMonthBangkok(new Date('2026-01-31T16:00:00Z')).toISOString(), '2025-12-31T17:00:00.000Z');
});
