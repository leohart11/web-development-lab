
require('dotenv').config();
const mountAdminRoutes = require('./admin-routes');
const express = require('express');
const mysql = require('mysql2/promise');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

// ================= DATABASE =================

const db = mysql.createPool({
    host: process.env.MYSQLHOST || process.env.DB_HOST || 'localhost',
    port: Number(process.env.MYSQLPORT || process.env.DB_PORT || 3306),
    user: process.env.MYSQLUSER || process.env.DB_USER || 'root',
    password: process.env.MYSQLPASSWORD || process.env.DB_PASSWORD || '',
    database: process.env.MYSQLDATABASE || process.env.DB_NAME || 'tsag_zahialga',
    waitForConnections: true,
    connectionLimit: 10,
    dateStrings: true,
    allowPublicKeyRetrieval: true
});

// ================= MIDDLEWARE =================

app.use(express.json());

app.use(express.static(path.join(__dirname, 'public')));
mountAdminRoutes(app, db);
const okId = value =>
    Number.isInteger(Number(value)) && Number(value) > 0;

// ================= DISTRICTS =================

app.get('/api/districts', async (req, res) => {
    try {
        const [rows] = await db.query(
            'SELECT DISTINCT district FROM hospitals ORDER BY district'
        );

        res.json(rows.map(row => row.district));
    } catch (error) {
        console.error('DISTRICTS API ERROR:', error);
        res.status(500).json({
            error: 'Дүүрэг уншихад алдаа гарлаа'
        });
    }
});

// ================= HOSPITALS =================

app.get('/api/hospitals', async (req, res) => {
    try {
        const {
            q = '',
            type = '',
            district = '',
            lat,
            lng
        } = req.query;

        const params = [];
        let where = ' WHERE 1=1 ';
        let distance = '';
        let order = ' ORDER BY h.name';

        if (
            lat !== undefined &&
            lng !== undefined &&
            Number.isFinite(Number(lat)) &&
            Number.isFinite(Number(lng))
        ) {
            distance = `,
                (
                    6371 * ACOS(LEAST(1, GREATEST(-1,
                        COS(RADIANS(?)) *
                        COS(RADIANS(h.latitude)) *
                        COS(RADIANS(h.longitude) - RADIANS(?)) +
                        SIN(RADIANS(?)) *
                        SIN(RADIANS(h.latitude))
                    )))
                ) AS distance_km`;

            params.push(Number(lat), Number(lng), Number(lat));
            order = ' ORDER BY distance_km';
        }

        if (q.trim()) {
            where += `
                AND (
                    h.name LIKE ?
                    OR h.address LIKE ?
                    OR h.district LIKE ?
                )
            `;

            params.push(
                `%${q.trim()}%`,
                `%${q.trim()}%`,
                `%${q.trim()}%`
            );
        }

        if (type) {
            where += ' AND h.hospital_type = ?';
            params.push(type);
        }

        if (district) {
            where += ' AND h.district = ?';
            params.push(district);
        }

        const [rows] = await db.query(`
            SELECT
                h.*,
                COUNT(DISTINCT d.id) AS doctor_count,
                GROUP_CONCAT(
                    DISTINCT dep.name SEPARATOR ', '
                ) AS departments
                ${distance}
            FROM hospitals h
            LEFT JOIN doctors d
                ON d.hospital_id = h.id
            LEFT JOIN departments dep
                ON dep.hospital_id = h.id
            ${where}
            GROUP BY h.id
            ${order}
        `, params);

        res.json(rows);

    } catch (error) {
        console.error('HOSPITAL API ERROR:', error);

        res.status(500).json({
            error: 'Эмнэлэг хайхад алдаа гарлаа'
        });
    }
});

// ================= DEPARTMENTS =================

app.get('/api/hospitals/:id/departments', async (req, res) => {
    if (!okId(req.params.id)) {
        return res.status(400).json({ error: 'ID буруу' });
    }

    try {
        const [rows] = await db.query(
            `SELECT id, name
             FROM departments
             WHERE hospital_id = ?
             ORDER BY name`,
            [req.params.id]
        );

        res.json(rows);

    } catch (error) {
        console.error('DEPARTMENTS API ERROR:', error);
        res.status(500).json({
            error: 'Тасаг уншихад алдаа гарлаа'
        });
    }
});

// ================= DOCTORS =================

app.get('/api/departments/:id/doctors', async (req, res) => {
    if (!okId(req.params.id)) {
        return res.status(400).json({ error: 'ID буруу' });
    }

    try {
        const [rows] = await db.query(
            `SELECT id, full_name, title
             FROM doctors
             WHERE department_id = ?
             ORDER BY full_name`,
            [req.params.id]
        );

        res.json(rows);

    } catch (error) {
        console.error('DOCTORS API ERROR:', error);
        res.status(500).json({
            error: 'Эмч уншихад алдаа гарлаа'
        });
    }
});

// ================= AVAILABLE SLOTS =================

app.get('/api/doctors/:id/slots', async (req, res) => {
    if (!okId(req.params.id)) {
        return res.status(400).json({ error: 'ID буруу' });
    }

    try {
        const [rows] = await db.query(`
            SELECT
                s.id,
                DATE_FORMAT(
                    s.appointment_date, '%Y-%m-%d'
                ) AS appointment_date,
                TIME_FORMAT(
                    s.appointment_time, '%H:%i'
                ) AS appointment_time
            FROM schedules s
            WHERE s.doctor_id = ?
                AND s.appointment_date >= CURDATE()
                AND s.is_available = 1
                AND NOT EXISTS (
                    SELECT 1
                    FROM appointments a
                    WHERE a.schedule_id = s.id
                    AND a.status = 'Захиалсан'
                )
            ORDER BY
                s.appointment_date,
                s.appointment_time
        `, [req.params.id]);

        res.json(rows);

    } catch (error) {
        console.error('SLOTS API ERROR:', error);
        res.status(500).json({
            error: 'Цаг уншихад алдаа гарлаа'
        });
    }
});

// ================= CREATE APPOINTMENT =================

app.post('/api/appointments', async (req, res) => {
    const {
        patient_name,
        phone,
        email,
        doctor_id,
        schedule_id,
        note
    } = req.body;

    if (
        !patient_name?.trim() ||
        !phone?.trim() ||
        !okId(doctor_id) ||
        !okId(schedule_id)
    ) {
        return res.status(400).json({
            error: 'Нэр, утас, эмч, цаг шаардлагатай'
        });
    }

    if (!/^[0-9+()\-\\s]{6,30}$/.test(phone.trim())) {
        return res.status(400).json({
            error: 'Утасны дугаараа шалгана уу'
        });
    }

    let connection;

    try {
        connection = await db.getConnection();

        await connection.beginTransaction();

        const [slots] = await connection.query(`
            SELECT id
            FROM schedules
            WHERE id = ?
                AND doctor_id = ?
                AND is_available = 1
                AND appointment_date >= CURDATE()
            FOR UPDATE
        `, [schedule_id, doctor_id]);

        if (!slots.length) {
            await connection.rollback();

            return res.status(409).json({
                error: 'Сонгосон цаг боломжгүй байна'
            });
        }

        const [result] = await connection.query(`
            INSERT INTO appointments
                (patient_name, phone, email, schedule_id, note)
            VALUES (?, ?, ?, ?, ?)
        `, [
            patient_name.trim(),
            phone.trim(),
            email || null,
            schedule_id,
            note || null
        ]);

        await connection.commit();

        res.status(201).json({
            message: 'Цаг амжилттай захиалагдлаа',
            id: result.insertId
        });

    } catch (error) {
        if (connection) {
            await connection.rollback();
        }

        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({
                error: 'Энэ цагийг аль хэдийн захиалсан байна'
            });
        }

        console.error('CREATE APPOINTMENT ERROR:', error);

        res.status(500).json({
            error: 'Захиалга хадгалахад алдаа гарлаа'
        });

    } finally {
        if (connection) {
            connection.release();
        }
    }
});

// ================= APPOINTMENT HISTORY =================

app.get('/api/appointments', async (req, res) => {
    const phone = String(req.query.phone || '').trim();

    if (!phone) {
        return res.status(400).json({
            error: 'Утасны дугаар оруулна уу'
        });
    }

    try {
        const [rows] = await db.query(`
            SELECT
                a.id,
                a.patient_name,
                a.phone,
                a.status,
                DATE_FORMAT(
                    s.appointment_date, '%Y-%m-%d'
                ) AS appointment_date,
                TIME_FORMAT(
                    s.appointment_time, '%H:%i'
                ) AS appointment_time,
                d.full_name AS doctor,
                h.name AS hospital,
                dep.name AS department
            FROM appointments a
            JOIN schedules s
                ON s.id = a.schedule_id
            JOIN doctors d
                ON d.id = s.doctor_id
            JOIN departments dep
                ON dep.id = d.department_id
            JOIN hospitals h
                ON h.id = d.hospital_id
            WHERE a.phone = ?
            ORDER BY s.appointment_date DESC
        `, [phone]);

        res.json(rows);

    } catch (error) {
        console.error('APPOINTMENT HISTORY ERROR:', error);
        res.status(500).json({
            error: 'Захиалгын түүх авахад алдаа гарлаа'
        });
    }
});

// ================= CANCEL APPOINTMENT =================

app.patch('/api/appointments/:id/cancel', async (req, res) => {
    if (!okId(req.params.id)) {
        return res.status(400).json({ error: 'ID буруу' });
    }

    try {
        const [result] = await db.query(`
            UPDATE appointments
            SET status = 'Цуцалсан'
            WHERE id = ?
                AND phone = ?
                AND status = 'Захиалсан'
        `, [
            req.params.id,
            String(req.body.phone || '')
        ]);

        if (!result.affectedRows) {
            return res.status(404).json({
                error: 'Идэвхтэй захиалга олдсонгүй'
            });
        }

        res.json({
            message: 'Захиалга цуцлагдлаа'
        });

    } catch (error) {
        console.error('CANCEL APPOINTMENT ERROR:', error);
        res.status(500).json({
            error: 'Захиалга цуцлахад алдаа гарлаа'
        });
    }
});

// ================= FRONTEND =================

// Unknown frontend paths return the project page
app.get('*', (req, res) => {
    res.sendFile(
        path.join(__dirname, 'public', 'index.html')
    );
});

// ================= START / EXPORT =================

// Run directly: npm start inside biy_daalt
if (require.main === module) {
    app.listen(PORT, () => {
        console.log(`Server running on port ${PORT}`);
    });
}

// Import into the main web server
module.exports = app;
