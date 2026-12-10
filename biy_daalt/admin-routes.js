const express = require('express');
const crypto = require('crypto');

module.exports = function mountAdminRoutes(app, db) {
    const router = express.Router();
    const COOKIE = 'hospital_admin_session';
    const ready = () => Boolean(
        process.env.ADMIN_USERNAME &&
        process.env.ADMIN_PASSWORD &&
        process.env.ADMIN_SECRET &&
        process.env.ADMIN_SECRET.length >= 32
    );

    function equal(a, b) {
        const x = Buffer.from(String(a));
        const y = Buffer.from(String(b));
        return x.length === y.length && crypto.timingSafeEqual(x, y);
    }

    function sign(payload) {
        const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
        const sig = crypto.createHmac('sha256', process.env.ADMIN_SECRET)
            .update(body).digest('base64url');
        return `${body}.${sig}`;
    }

    function session(req) {
        if (!ready()) return null;
        const raw = String(req.headers.cookie || '').split(';')
            .map(v => v.trim()).find(v => v.startsWith(COOKIE + '='));
        if (!raw) return null;
        const token = decodeURIComponent(raw.slice(COOKIE.length + 1));
        const parts = token.split('.');
        if (parts.length !== 2) return null;
        const expected = crypto.createHmac('sha256', process.env.ADMIN_SECRET)
            .update(parts[0]).digest('base64url');
        if (!equal(parts[1], expected)) return null;
        try {
            const data = JSON.parse(Buffer.from(parts[0], 'base64url').toString());
            if (data.username !== process.env.ADMIN_USERNAME || data.exp < Date.now()) return null;
            return data;
        } catch { return null; }
    }

    function cookie(res, value, maxAge) {
        const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
        res.setHeader('Set-Cookie',
            `${COOKIE}=${encodeURIComponent(value)}; HttpOnly; Path=/biy_daalt/api/admin; SameSite=Strict; Max-Age=${maxAge}${secure}`);
    }

    function auth(req, res, next) {
        const data = session(req);
        if (!data) {
            cookie(res, '', 0);
            return res.status(401).json({ error: 'Нэвтрэх шаардлагатай' });
        }
        req.admin = data;
        next();
    }

    router.post('/login', (req, res) => {
        if (!ready()) return res.status(503).json({
            error: 'Railway Variables дээр ADMIN_USERNAME, ADMIN_PASSWORD, ADMIN_SECRET тохируулна уу.'
        });
        if (!equal(req.body.username || '', process.env.ADMIN_USERNAME) ||
            !equal(req.body.password || '', process.env.ADMIN_PASSWORD)) {
            return res.status(401).json({ error: 'Нэвтрэх нэр эсвэл нууц үг буруу байна' });
        }
        cookie(res, sign({
            username: process.env.ADMIN_USERNAME,
            exp: Date.now() + 8 * 60 * 60 * 1000
        }), 8 * 60 * 60);
        res.json({ success: true, username: process.env.ADMIN_USERNAME });
    });

    router.get('/session', auth, (req, res) =>
        res.json({ authenticated: true, username: req.admin.username }));

    router.post('/logout', (req, res) => {
        cookie(res, '', 0);
        res.json({ success: true });
    });

    router.get('/summary', auth, async (req, res) => {
        try {
            const [[c]] = await db.query(`
                SELECT COUNT(*) total,
                    SUM(DATE(s.appointment_date)=CURDATE()) today,
                    SUM(a.status IN ('Захиалсан','Booked','Pending')) pending,
                    SUM(a.status IN ('Цуцалсан','Cancelled')) cancelled
                FROM appointments a LEFT JOIN schedules s ON s.id=a.schedule_id
            `);
            const [statuses] = await db.query(
                'SELECT status, COUNT(*) count FROM appointments GROUP BY status ORDER BY count DESC'
            );
            res.json({
                total: Number(c.total || 0), today: Number(c.today || 0),
                pending: Number(c.pending || 0), cancelled: Number(c.cancelled || 0), statuses
            });
        } catch (e) {
            console.error('ADMIN SUMMARY ERROR:', e);
            res.status(500).json({ error: 'Статистик авахад алдаа гарлаа' });
        }
    });

    router.get('/appointments', auth, async (req, res) => {
        try {
            const q = String(req.query.q || '').trim();
            const status = String(req.query.status || '').trim();
            const date = String(req.query.date || '').trim();
            const page = Math.max(1, parseInt(req.query.page, 10) || 1);
            const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 50));
            const offset = (page - 1) * limit;
            const clauses = [];
            const values = [];
            if (q) {
                clauses.push(`(a.patient_name LIKE ? OR a.phone LIKE ? OR COALESCE(a.email,'') LIKE ?
                    OR d.full_name LIKE ? OR h.name LIKE ? OR dep.name LIKE ?)`);
                const like = `%${q}%`;
                values.push(like, like, like, like, like, like);
            }
            if (status) { clauses.push('a.status = ?'); values.push(status); }
            if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
                clauses.push('s.appointment_date = ?'); values.push(date);
            }
            const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
            const joins = `FROM appointments a
                LEFT JOIN schedules s ON s.id=a.schedule_id
                LEFT JOIN doctors d ON d.id=s.doctor_id
                LEFT JOIN departments dep ON dep.id=d.department_id
                LEFT JOIN hospitals h ON h.id=d.hospital_id`;
            const [[count]] = await db.query(`SELECT COUNT(*) total ${joins} ${where}`, values);
            const [rows] = await db.query(`
                SELECT a.id,a.patient_name,a.phone,a.email,a.note,a.status,a.created_at,
                    DATE_FORMAT(s.appointment_date,'%Y-%m-%d') appointment_date,
                    TIME_FORMAT(s.appointment_time,'%H:%i') appointment_time,
                    d.full_name doctor,d.title doctor_title,dep.name department,
                    h.name hospital,h.district
                ${joins} ${where}
                ORDER BY s.appointment_date DESC,s.appointment_time DESC,a.id DESC
                LIMIT ? OFFSET ?`, [...values, limit, offset]);
            const total = Number(count.total || 0);
            res.json({ rows, total, page, limit, pages: Math.ceil(total / limit) });
        } catch (e) {
            console.error('ADMIN APPOINTMENTS ERROR:', e);
            res.status(500).json({ error: 'Захиалгууд авахад алдаа гарлаа' });
        }
    });

    app.use('/api/admin', router);
};
