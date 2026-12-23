const crypto = require('crypto');

const TABLE = 'wifi_reports';
const BUCKET = 'wifi_images';
const RESET_LOCATION = 'SYSTEM_RESET';
const PAGE_SIZE = 1000; // Supabase คืนสูงสุด 1000 แถวต่อครั้ง

// แถวเก่าอาจไม่มี status (NULL) ซึ่ง .neq('status','deleted') จะตัดทิ้งไปด้วย
const NOT_DELETED = 'status.is.null,status.neq.deleted';

function unwrap({ data, error }) {
    if (error) throw new Error(error.message);
    return data;
}

async function fetchAll(buildQuery) {
    const rows = [];
    for (;;) {
        const page = unwrap(await buildQuery().range(rows.length, rows.length + PAGE_SIZE - 1));
        rows.push(...page);
        if (page.length < PAGE_SIZE) return rows;
    }
}

/** ที่เก็บข้อมูลจริงบน Supabase (รูปแบบเดียวกับ test/memory-store.js) */
function createSupabaseStore(supabase) {
    const table = () => supabase.from(TABLE);

    return {
        async saveImage(buffer, { extension, contentType }) {
            const path = `uploads/${Date.now()}_${crypto.randomUUID()}.${extension}`;
            const bucket = supabase.storage.from(BUCKET);
            unwrap(await bucket.upload(path, buffer, { contentType }));
            return bucket.getPublicUrl(path).data.publicUrl;
        },

        async addReport(report) {
            unwrap(await table().insert([{ ...report, status: 'pending' }]));
        },

        listReports() {
            return fetchAll(() => table()
                .select('*')
                .or(NOT_DELETED)
                .neq('location', RESET_LOCATION)
                .order('id', { ascending: false }));
        },

        /** จำนวนแจ้งต่ออาคาร นับตั้งแต่ since หรือการรีเซ็ตอันดับครั้งล่าสุด แล้วแต่อันไหนใหม่กว่า */
        async countByLocation(since) {
            const [lastReset] = unwrap(await table()
                .select('created_at')
                .eq('location', RESET_LOCATION)
                .order('created_at', { ascending: false })
                .limit(1));
            const from = lastReset && new Date(lastReset.created_at) > since
                ? lastReset.created_at
                : since.toISOString();

            const rows = await fetchAll(() => table()
                .select('id,location')
                .or(NOT_DELETED)
                .neq('location', RESET_LOCATION)
                .gte('created_at', from)
                .order('id'));

            const counts = {};
            for (const { location } of rows) counts[location] = (counts[location] || 0) + 1;
            return counts;
        },

        /** คืน false ถ้าไม่มีรายการนี้ */
        async setStatus(id, status) {
            const rows = unwrap(await table()
                .update({ status })
                .eq('id', id)
                .neq('location', RESET_LOCATION)
                .select('id'));
            return rows.length > 0;
        },

        async deleteAll() {
            unwrap(await table()
                .update({ status: 'deleted' })
                .or(NOT_DELETED)
                .neq('location', RESET_LOCATION));
        },

        async resetRanking() {
            unwrap(await table().insert([{
                username: 'SYSTEM',
                location: RESET_LOCATION,
                room: '-',
                problem: 'RESET',
                signal_level: 0,
                details: new Date().toISOString()
            }]));
        }
    };
}

module.exports = { createSupabaseStore };
