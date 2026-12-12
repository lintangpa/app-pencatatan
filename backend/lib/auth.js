const db = require('../db');
const { ensurePersonalSpace } = require('./spaces');

// Lama sesi login sebelum harus login ulang
const SESSION_TTL_DAYS = parseInt(process.env.SESSION_TTL_DAYS, 10) || 30;

const authenticate = async (req, res, next) => {
    const token = req.headers.authorization;
    if (!token) {
        return res.status(401).json({ message: "Token tidak ditemukan" });
    }
    try {
        const [rows] = await db.query(
            'SELECT user_id FROM sessions WHERE id = ? AND created_at > NOW() - INTERVAL ? DAY',
            [token, SESSION_TTL_DAYS]
        );
        if (rows.length === 0) {
            await db.query('DELETE FROM sessions WHERE id = ?', [token]);
            return res.status(401).json({ message: "Sesi tidak valid atau telah kedaluwarsa" });
        }
        req.userId = rows[0].user_id;
        next();
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
};

// Ruang aktif dari header X-Space-Id (tanpa header: ruang pribadi). Harus anggota ruang itu.
const withSpace = async (req, res, next) => {
    try {
        const raw = req.headers['x-space-id'];
        let space = null;
        if (raw) {
            const [rows] = await db.query(`
                SELECT s.*, m.role FROM spaces s JOIN space_members m ON m.space_id = s.id AND m.user_id = ?
                WHERE s.id = ?`, [req.userId, raw]);
            space = rows[0] || null;
            if (!space) return res.status(403).json({ message: "Kamu bukan anggota ruang ini", code: "SPACE_FORBIDDEN" });
        } else {
            space = { ...(await ensurePersonalSpace(db, req.userId)), role: 'owner' };
        }
        req.space = space;
        req.spaceId = space.id;
        next();
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
};

// authenticate + ruang aktif
const authSpace = [authenticate, withSpace];

module.exports = { authenticate, withSpace, authSpace, SESSION_TTL_DAYS };
