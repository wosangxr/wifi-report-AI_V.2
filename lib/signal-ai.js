const PROMPT = 'วิเคราะห์ภาพนี้หาไอคอนสัญญาณ WiFi หรือ 4G/5G แล้วตอบเป็นตัวเลข 1-4 เพียงตัวเดียว (1=อ่อนมาก 4=เต็ม) ถ้าไม่พบตอบ 0';

const toLevel = value => {
    const level = Number.parseInt(value, 10);
    return level >= 1 && level <= 4 ? level : null;
};

async function askOcrService(url, image) {
    const form = new FormData();
    form.append('image', new Blob([image.buffer], { type: image.mimetype }), 'image');
    const response = await fetch(`${url}/api/analyze`, {
        method: 'POST',
        body: form,
        // เผื่อเวลาให้ service ที่หลับอยู่บน cloud ตื่นและโหลดโมเดล
        signal: AbortSignal.timeout(60_000)
    });
    if (!response.ok) throw new Error(`OCR service ตอบกลับ ${response.status}`);

    const data = await response.json();
    // AI รุ่นก่อนอาจตอบถึง 5 ขีด หน้าเว็บใช้สเกล 1-4
    const level = data.success ? toLevel(Math.min(data.signal_strength, 4)) : null;
    if (!level) return { success: false, error: data.error || 'ไม่พบระดับสัญญาณในภาพ' };
    return { success: true, signal_level: level, network: data.network || 'unknown', ai_method: data.ai_method || 'EasyOCR + OpenCV' };
}

async function askGemini(apiKey, model, image) {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
            contents: [{
                parts: [
                    { text: PROMPT },
                    { inlineData: { mimeType: image.mimetype, data: image.buffer.toString('base64') } }
                ]
            }]
        }),
        signal: AbortSignal.timeout(30_000)
    });
    if (!response.ok) throw new Error(`Gemini ตอบกลับ ${response.status}`);

    const data = await response.json();
    const text = (data.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('').trim();
    const level = toLevel(text);
    return level ? { success: true, signal_level: level, network: 'unknown', ai_method: 'Gemini' } : null;
}

/** ใช้ AI-Detect-wifi-api ก่อน ถ้าล่มหรืออ่านไม่ออกจึงถาม Gemini (เฉพาะเมื่อตั้ง GEMINI_API_KEY) */
function createSignalAnalyzer({ ocrUrl, geminiKey, geminiModel = 'gemini-flash-latest' }) {
    ocrUrl = ocrUrl.replace(/\/+$/, '');
    return {
        async analyze(image) {
            let result;
            try {
                result = await askOcrService(ocrUrl, image);
            } catch (err) {
                console.error('[analyze] OCR:', err.message);
                result = { success: false, error: 'ระบบ AI ไม่พร้อมใช้งาน กรุณาเลือกระดับสัญญาณเอง' };
            }
            if (result.success || !geminiKey) return result;

            try {
                return await askGemini(geminiKey, geminiModel, image) || result;
            } catch (err) {
                console.error('[analyze] Gemini:', err.message);
                return result;
            }
        },

        async isOnline() {
            try {
                const response = await fetch(`${ocrUrl}/api/health`, { signal: AbortSignal.timeout(3000) });
                return response.ok;
            } catch {
                return false;
            }
        }
    };
}

module.exports = { createSignalAnalyzer };
