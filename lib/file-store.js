const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { setTimeout: sleep } = require('timers/promises');

const EMPTY = { nextId: 1, rankingResetAt: null, reports: [] };

function load(file) {
    let raw;
    try {
        raw = fs.readFileSync(file, 'utf8');
    } catch (err) {
        if (err.code === 'ENOENT') return EMPTY;
        throw err;
    }
    // ไฟล์เสียต้องหยุด ไม่เริ่มใหม่จากว่าง ไม่อย่างนั้นการบันทึกครั้งถัดไปจะทับข้อมูลเดิม
    try {
        const state = JSON.parse(raw);
        if (Array.isArray(state.reports) && Number.isInteger(state.nextId)) return state;
    } catch { /* แจ้งด้วยข้อความด้านล่าง */ }
    throw new Error(`อ่านไฟล์ข้อมูลไม่ได้ ไฟล์อาจเสียหาย: ${file}`);
}

// เขียนไฟล์ชั่วคราวให้ครบก่อนแล้วค่อยสลับชื่อ ไฟดับกลางคันไฟล์เดิมจึงยังอยู่
async function save(file, state) {
    const temp = `${file}.tmp`;
    await fs.promises.writeFile(temp, JSON.stringify(state, null, 2), { flush: true });
    for (let attempt = 1; ; attempt++) {
        try {
            return await fs.promises.rename(temp, file);
        } catch (err) {
            // บน Windows โปรแกรมสแกนไวรัสหรือสำรองข้อมูลอาจเปิดไฟล์ค้างไว้ชั่วครู่
            if (attempt === 5 || !['EPERM', 'EACCES', 'EBUSY'].includes(err.code)) throw err;
            await sleep(attempt * 50);
        }
    }
}

/**
 * ที่เก็บข้อมูลเป็นไฟล์ในเครื่อง (รูปแบบเดียวกับ lib/store.js)
 * ใช้ได้กับ server ตัวเดียวต่อหนึ่งโฟลเดอร์ ถ้ารันหลายตัวให้ใช้ Supabase
 */
function createFileStore(dir) {
    const file = path.join(dir, 'reports.json');
    const imageDir = path.join(dir, 'images');
    fs.mkdirSync(imageDir, { recursive: true });
    fs.accessSync(dir, fs.constants.W_OK);

    let state = load(file);
    let queue = Promise.resolve();

    // แก้ทีละรายการตามลำดับ และเปลี่ยนค่าในหน่วยความจำเมื่อบันทึกลงดิสก์สำเร็จแล้วเท่านั้น
    function update(change) {
        const result = queue.then(async () => {
            const next = { ...state, ...change(state) };
            await save(file, next);
            state = next;
        });
        queue = result.catch(() => {});
        return result;
    }

    const active = () => state.reports.filter(r => r.status !== 'deleted');

    return {
        /** รูปดูได้เฉพาะผู้ดูแล ผ่าน GET /api/images/:name */
        imageDir,

        async saveImage(buffer, { extension }) {
            const name = `${crypto.randomUUID()}.${extension}`;
            await fs.promises.writeFile(path.join(imageDir, name), buffer);
            return `/api/images/${name}`;
        },

        addReport(report) {
            return update(({ nextId, reports }) => ({
                nextId: nextId + 1,
                reports: [...reports, {
                    ...report, id: nextId, created_at: new Date().toISOString(), status: 'pending'
                }]
            }));
        },

        async listReports() {
            return active().reverse();
        },

        /** จำนวนแจ้งต่ออาคาร นับตั้งแต่ since หรือการรีเซ็ตอันดับครั้งล่าสุด แล้วแต่อันไหนใหม่กว่า */
        async countByLocation(since) {
            const from = Math.max(since.getTime(), Date.parse(state.rankingResetAt) || 0);
            const counts = {};
            for (const { created_at, location } of active()) {
                if (Date.parse(created_at) >= from) counts[location] = (counts[location] || 0) + 1;
            }
            return counts;
        },

        /** คืน false ถ้าไม่มีรายการนี้ */
        async setStatus(id, status) {
            const matches = r => String(r.id) === String(id);
            if (!state.reports.some(matches)) return false;
            await update(({ reports }) => ({
                reports: reports.map(r => matches(r) ? { ...r, status } : r)
            }));
            return true;
        },

        deleteAll() {
            return update(({ reports }) => ({
                reports: reports.map(r => ({ ...r, status: 'deleted' }))
            }));
        },

        resetRanking() {
            return update(() => ({ rankingResetAt: new Date().toISOString() }));
        }
    };
}

module.exports = { createFileStore };
