const db = require('../db');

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

module.exports = { authenticate, SESSION_TTL_DAYS };
