const crypto = require('crypto');

const COOKIE = 'wifi_admin';
const SESSION_MS = 8 * 60 * 60 * 1000;

const sha256 = value => crypto.createHash('sha256').update(String(value)).digest();
const safeEqual = (a, b) => crypto.timingSafeEqual(sha256(a), sha256(b));

function readCookie(req, name) {
    for (const part of (req.headers.cookie || '').split(';')) {
        const [key, ...value] = part.trim().split('=');
        if (key === name) return value.join('=');
    }
    return '';
}

/** session แบบ stateless: cookie = เวลาหมดอายุ + ลายเซ็น HMAC */
function createAuth({ username = 'admin', password, secret }) {
    // รหัสผ่านเป็นส่วนหนึ่งของกุญแจ เปลี่ยนรหัสแล้ว session เดิมใช้ไม่ได้ทันที
    const key = sha256(`${secret || crypto.randomBytes(32).toString('hex')}:${username}:${password}`);
    const sign = expires => crypto.createHmac('sha256', key).update(expires).digest('hex');

    const cookieOptions = req => ({
        httpOnly: true,
        sameSite: 'strict',
        secure: req.secure,
        path: '/'
    });

    function isAdmin(req) {
        const [expires, signature] = readCookie(req, COOKIE).split('.');
        if (!password || !expires || !signature) return false;
        return safeEqual(signature, sign(expires)) && Number(expires) > Date.now();
    }

    return {
        enabled: Boolean(password),
        isAdmin,
        checkPassword(user, pass) {
            const userOk = safeEqual(user ?? '', username);
            const passOk = safeEqual(pass ?? '', password || '');
            return Boolean(password) && userOk && passOk;
        },
        startSession(req, res) {
            const expires = String(Date.now() + SESSION_MS);
            res.cookie(COOKIE, `${expires}.${sign(expires)}`, { ...cookieOptions(req), maxAge: SESSION_MS });
        },
        endSession(req, res) {
            res.clearCookie(COOKIE, cookieOptions(req));
        },
        requireAdmin(req, res, next) {
            if (isAdmin(req)) return next();
            res.status(401).json({ success: false, error: 'กรุณาเข้าสู่ระบบผู้ดูแล' });
        }
    };
}

module.exports = { createAuth };
