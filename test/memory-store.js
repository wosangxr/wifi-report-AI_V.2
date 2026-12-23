// ที่เก็บข้อมูลในหน่วยความจำ ใช้กับ unit test และ `npm run demo`
function createMemoryStore(seed = []) {
    let nextId = 1;
    let resetAt = new Date(0);
    const rows = [];
    const add = row => rows.push({
        id: nextId++, created_at: new Date().toISOString(), status: 'pending', image_url: null, ...row
    });
    const active = () => rows.filter(r => r.status !== 'deleted');
    seed.forEach(add);

    return {
        async saveImage(buffer, { contentType }) {
            return `data:${contentType};base64,${buffer.toString('base64')}`;
        },
        async addReport(report) { add(report); },
        async listReports() { return active().reverse(); },
        async countByLocation(since) {
            const from = resetAt > since ? resetAt : since;
            const counts = {};
            for (const r of active()) {
                if (new Date(r.created_at) >= from) counts[r.location] = (counts[r.location] || 0) + 1;
            }
            return counts;
        },
        async setStatus(id, status) {
            const row = rows.find(r => String(r.id) === String(id));
            if (row) row.status = status;
            return Boolean(row);
        },
        async deleteAll() { rows.forEach(r => { r.status = 'deleted'; }); },
        async resetRanking() { resetAt = new Date(); }
    };
}

module.exports = { createMemoryStore };
