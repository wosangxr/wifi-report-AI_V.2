// ค่าที่หน้าเว็บและ server ต้องใช้ตรงกัน (โหลดได้ทั้ง <script> และ require)
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.WifiShared = factory();
})(typeof self !== 'undefined' ? self : this, () => {
    const BUILDINGS = [
        'อาคาร1', 'อาคาร2', 'อาคาร3', 'อาคารอเนกประสงค์',
        'อาคาร4', 'อาคาร5', 'อาคาร6', 'อาคารศูนย์อาหาร1',
        'อาคารสำนักงานกลาง', 'อาคาร9', 'อาคาร10', 'อาคาร11',
        'อาคารศูนย์มีเดีย', 'อื่นๆ'
    ];

    const SIGNAL_LABELS = {
        1: 'สัญญาณอ่อนมาก',
        2: 'สัญญาณอ่อน',
        3: 'สัญญาณปานกลาง',
        4: 'สัญญาณเต็มขีด'
    };

    /** ระดับ 1-4 -> ไอคอนขีดสัญญาณ (สีมาจาก class .sig-N ใน styles.css) */
    const signalIcon = level => {
        const bars = [[1, 17, 5], [7, 13, 9], [13, 8, 14], [19, 3, 19]]
            .map(([x, y, h], i) => `<rect x="${x}" y="${y}" width="4" height="${h}" rx="1"${i < level ? '' : ' class="off"'}/>`)
            .join('');
        return `<svg class="signal-icon" viewBox="0 0 24 24" aria-hidden="true">${bars}</svg>`;
    };

    const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ESCAPES[c]);

    return { BUILDINGS, SIGNAL_LABELS, signalIcon, escapeHtml };
});
