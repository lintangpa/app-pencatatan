const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const db = require('../db');
const { authenticate } = require('../lib/auth');
const { route, HttpError, withTransaction } = require('../lib/helpers');
const { normalizeStartDay } = require('../lib/period');
const { seedDefaultCategories } = require('../lib/categoryDefaults');
const { ensurePersonalSpace } = require('../lib/spaces');

const router = express.Router();

const DEFAULT_CHIPS = [10000, 25000, 50000, 100000];

const parseChips = (raw) => {
    try {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) return arr.map(Number).filter(n => n > 0);
    } catch { /* pakai default */ }
    return DEFAULT_CHIPS;
};

const settingsOf = (u) => ({
    period_start_day: u.period_start_day ?? null,
    quick_chips: u.quick_chips == null ? DEFAULT_CHIPS : parseChips(u.quick_chips),
    default_wallet_id: u.default_wallet_id ?? null,
});

router.post('/register', route(async (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) throw new HttpError(400, "Username dan password wajib diisi");
    const hashed = await bcrypt.hash(password, 10);
    try {
        await withTransaction(async (conn) => {
            const [r] = await conn.query('INSERT INTO users (username, password) VALUES (?, ?)', [username, hashed]);
            const space = await ensurePersonalSpace(conn, r.insertId);
            await seedDefaultCategories(conn, r.insertId, { spaceId: space.id });
        });
    } catch (err) {
        if (err.code === 'ER_DUP_ENTRY') throw new HttpError(409, "Username sudah dipakai");
        throw err;
    }
    res.status(201).json({ message: "User berhasil ditambahkan" });
}));

router.post('/users/login', route(async (req, res) => {
    const { username, password } = req.body;
    const [rows] = await db.query('SELECT * FROM users WHERE username = ?', [username]);
    const user = rows[0];
    if (!user || !(await bcrypt.compare(String(password || ''), user.password))) {
        throw new HttpError(401, "Username atau password salah");
    }
    const token = crypto.randomUUID();
    await db.query('INSERT INTO sessions (id, user_id) VALUES (?, ?)', [token, user.id]);
    res.json({ message: "Login berhasil", token, ...settingsOf(user) });
}));

router.post('/users/logout', route(async (req, res) => {
    const token = req.headers.authorization;
    if (!token) throw new HttpError(401, "Token tidak ditemukan");
    await db.query('DELETE FROM sessions WHERE id = ?', [token]);
    res.json({ message: "Logout berhasil" });
}));

// Pengaturan milik user (disimpan di DB supaya sama di semua perangkat)
router.get('/users/settings', authenticate, route(async (req, res) => {
    const [rows] = await db.query('SELECT username, period_start_day, quick_chips, default_wallet_id FROM users WHERE id = ?', [req.userId]);
    if (!rows[0]) throw new HttpError(404, "User tidak ditemukan");
    res.json({ username: rows[0].username, ...settingsOf(rows[0]) });
}));

router.put('/users/settings', authenticate, route(async (req, res) => {
    const { period_start_day, quick_chips, default_wallet_id } = req.body;
    const sets = [], params = [];
    if (period_start_day !== undefined) {
        sets.push('period_start_day = ?');
        params.push(normalizeStartDay(period_start_day));
    }
    if (quick_chips !== undefined) {
        if (!Array.isArray(quick_chips)) throw new HttpError(400, "Format chip nominal tidak valid");
        const chips = [...new Set(quick_chips.map(n => Math.round(Number(n))).filter(n => n > 0 && n < 1e12))].slice(0, 8);
        sets.push('quick_chips = ?');
        params.push(JSON.stringify(chips));
    }
    if (default_wallet_id !== undefined) {
        if (default_wallet_id !== null) {
            const [w] = await db.query('SELECT id FROM wallets WHERE id = ? AND user_id = ? AND archived_at IS NULL', [default_wallet_id, req.userId]);
            if (!w[0]) throw new HttpError(404, "Dompet tidak ditemukan");
        }
        sets.push('default_wallet_id = ?');
        params.push(default_wallet_id);
    }
    if (sets.length === 0) throw new HttpError(400, "Tidak ada pengaturan yang diubah");
    await db.query(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`, [...params, req.userId]);
    const [rows] = await db.query('SELECT period_start_day, quick_chips, default_wallet_id FROM users WHERE id = ?', [req.userId]);
    res.json({ message: "Pengaturan disimpan", ...settingsOf(rows[0]) });
}));

router.put('/users/change-password', authenticate, route(async (req, res) => {
    const { oldPassword, newPassword } = req.body;
    if (!newPassword) throw new HttpError(400, "Password baru wajib diisi");
    const [rows] = await db.query('SELECT password FROM users WHERE id = ?', [req.userId]);
    if (!rows[0]) throw new HttpError(404, "User tidak ditemukan");
    if (!(await bcrypt.compare(String(oldPassword || ''), rows[0].password))) throw new HttpError(400, "Password lama salah");
    await db.query('UPDATE users SET password = ? WHERE id = ?', [await bcrypt.hash(newPassword, 10), req.userId]);
    // Keluarkan sesi lain (perangkat lain) kecuali sesi yang sedang dipakai
    await db.query('DELETE FROM sessions WHERE user_id = ? AND id <> ?', [req.userId, req.headers.authorization]);
    res.json({ message: "Password berhasil diubah" });
}));

// Reset password hanya bisa dilakukan dengan kode reset rahasia (RESET_SECRET di .env).
router.post('/users/reset-password', route(async (req, res) => {
    const { username, reset_key } = req.body;
    const secret = process.env.RESET_SECRET;
    if (!secret) throw new HttpError(403, "Reset password dinonaktifkan. Hubungi admin.");
    const keyBuf = Buffer.from(String(reset_key || ''));
    const secretBuf = Buffer.from(secret);
    if (keyBuf.length !== secretBuf.length || !crypto.timingSafeEqual(keyBuf, secretBuf)) {
        throw new HttpError(403, "Kode reset salah");
    }
    const [rows] = await db.query('SELECT id FROM users WHERE username = ?', [username]);
    if (!rows[0]) throw new HttpError(404, "Username tidak ditemukan");
    // Password sementara acak, bukan password default yang sama untuk semua orang
    const tempPassword = crypto.randomBytes(6).toString('base64url');
    await db.query('UPDATE users SET password = ? WHERE id = ?', [await bcrypt.hash(tempPassword, 10), rows[0].id]);
    await db.query('DELETE FROM sessions WHERE user_id = ?', [rows[0].id]);
    res.json({ message: "Password berhasil direset", temp_password: tempPassword });
}));

module.exports = router;
