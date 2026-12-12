// Ruang bersama (Keluarga, Kos, dll.): buat, gabung dengan kode, anggota, keluar, hapus.
const express = require('express');
const db = require('../db');
const { authenticate } = require('../lib/auth');
const { route, HttpError, withTransaction } = require('../lib/helpers');
const { ensurePersonalSpace, createSharedSpace, newInviteCode } = require('../lib/spaces');
const { normalizeStartDay } = require('../lib/period');

const router = express.Router();
router.use(authenticate);

const memberOf = async (conn, userId, spaceId) => {
    const [rows] = await conn.query(`
        SELECT s.*, m.role FROM spaces s JOIN space_members m ON m.space_id = s.id AND m.user_id = ?
        WHERE s.id = ?`, [userId, spaceId]);
    if (!rows[0]) throw new HttpError(404, "Ruang tidak ditemukan atau kamu bukan anggotanya");
    return rows[0];
};
const ownerOf = async (conn, userId, spaceId) => {
    const s = await memberOf(conn, userId, spaceId);
    if (s.role !== 'owner') throw new HttpError(403, "Hanya pemilik ruang yang bisa melakukan ini");
    return s;
};
const cleanName = (n) => String(n || '').trim().replace(/\s+/g, ' ').slice(0, 100);

// Daftar ruang yang kuikuti (pribadi selalu pertama)
router.get('/', route(async (req, res) => {
    await ensurePersonalSpace(db, req.userId);
    const [rows] = await db.query(`
        SELECT s.id, s.name, s.kind, s.owner_user_id, s.period_start_day, m.role,
            CASE WHEN m.role = 'owner' THEN s.invite_code END AS invite_code,
            (SELECT COUNT(*) FROM space_members x WHERE x.space_id = s.id) AS member_count
        FROM spaces s JOIN space_members m ON m.space_id = s.id AND m.user_id = ?
        ORDER BY (s.kind = 'personal') DESC, m.joined_at ASC`, [req.userId]);
    const [[u]] = await db.query('SELECT period_start_day FROM users WHERE id = ?', [req.userId]);
    res.json(rows.map((s) => ({
        ...s,
        member_count: Number(s.member_count),
        period_start_day: s.kind === 'personal' ? (u?.period_start_day ?? 1) : normalizeStartDay(s.period_start_day),
    })));
}));

router.post('/', route(async (req, res) => {
    const name = cleanName(req.body.name);
    if (!name) throw new HttpError(400, "Nama ruang wajib diisi");
    const [[{ n }]] = await db.query("SELECT COUNT(*) AS n FROM spaces WHERE owner_user_id = ? AND kind = 'shared'", [req.userId]);
    if (Number(n) >= 10) throw new HttpError(400, "Maksimal 10 ruang bersama");
    const id = await withTransaction((conn) => createSharedSpace(conn, req.userId, name));
    res.status(201).json({ message: `Ruang "${name}" dibuat`, id });
}));

// Gabung dengan kode undangan
router.post('/join', route(async (req, res) => {
    const code = String(req.body.code || '').trim().toUpperCase();
    if (!code) throw new HttpError(400, "Masukkan kode undangan");
    const [rows] = await db.query("SELECT * FROM spaces WHERE invite_code = ? AND kind = 'shared'", [code]);
    const space = rows[0];
    if (!space) throw new HttpError(404, "Kode undangan tidak ditemukan. Cek lagi ke pemilik ruang.");
    const [already] = await db.query('SELECT 1 FROM space_members WHERE space_id = ? AND user_id = ?', [space.id, req.userId]);
    if (already[0]) return res.json({ message: `Kamu sudah anggota "${space.name}"`, id: space.id });
    const [[{ n }]] = await db.query('SELECT COUNT(*) AS n FROM space_members WHERE space_id = ?', [space.id]);
    if (Number(n) >= 20) throw new HttpError(400, "Ruang ini sudah penuh (maks. 20 anggota)");
    await db.query("INSERT INTO space_members (space_id, user_id, role) VALUES (?, ?, 'member')", [space.id, req.userId]);
    res.status(201).json({ message: `Bergabung ke "${space.name}"`, id: space.id });
}));

router.get('/:id/members', route(async (req, res) => {
    await memberOf(db, req.userId, req.params.id);
    const [rows] = await db.query(`
        SELECT u.id, u.username, m.role, m.joined_at,
            (SELECT COUNT(*) FROM transactions t WHERE t.space_id = m.space_id AND t.user_id = u.id) AS tx_count
        FROM space_members m JOIN users u ON u.id = m.user_id
        WHERE m.space_id = ? ORDER BY (m.role = 'owner') DESC, m.joined_at ASC`, [req.params.id]);
    res.json(rows.map((r) => ({ ...r, tx_count: Number(r.tx_count), is_me: r.id === req.userId })));
}));

// Ubah nama / tanggal mulai periode ruang bersama (pemilik)
router.put('/:id', route(async (req, res) => {
    const s = await ownerOf(db, req.userId, req.params.id);
    if (s.kind !== 'shared') throw new HttpError(400, "Ruang pribadi diatur lewat Pengaturan");
    const name = req.body.name !== undefined ? cleanName(req.body.name) : s.name;
    if (!name) throw new HttpError(400, "Nama ruang wajib diisi");
    const day = req.body.period_start_day !== undefined ? normalizeStartDay(req.body.period_start_day) : normalizeStartDay(s.period_start_day);
    await db.query('UPDATE spaces SET name = ?, period_start_day = ? WHERE id = ?', [name, day, s.id]);
    res.json({ message: "Ruang diperbarui", name, period_start_day: day });
}));

router.post('/:id/invite-code', route(async (req, res) => {
    const s = await ownerOf(db, req.userId, req.params.id);
    if (s.kind !== 'shared') throw new HttpError(400, "Ruang pribadi tidak bisa diundang");
    const code = newInviteCode();
    await db.query('UPDATE spaces SET invite_code = ? WHERE id = ?', [code, s.id]);
    res.json({ message: "Kode undangan baru dibuat; kode lama tidak berlaku lagi", invite_code: code });
}));

// Keluarkan anggota (pemilik), atau keluar sendiri
router.delete('/:id/members/:userId', route(async (req, res) => {
    const target = Number(req.params.userId);
    const s = await memberOf(db, req.userId, req.params.id);
    if (s.kind !== 'shared') throw new HttpError(400, "Tidak bisa keluar dari ruang pribadi");
    if (target !== req.userId && s.role !== 'owner') throw new HttpError(403, "Hanya pemilik yang bisa mengeluarkan anggota");
    if (target === s.owner_user_id) throw new HttpError(400, "Pemilik tidak bisa keluar. Hapus ruangnya, atau serahkan dulu ke anggota lain.");
    await db.query('DELETE FROM space_members WHERE space_id = ? AND user_id = ?', [s.id, target]);
    res.json({ message: target === req.userId ? `Kamu keluar dari "${s.name}"` : "Anggota dikeluarkan. Catatannya tetap ada di ruang ini." });
}));

// Serahkan kepemilikan ke anggota lain
router.post('/:id/transfer-owner', route(async (req, res) => {
    const s = await ownerOf(db, req.userId, req.params.id);
    const to = Number(req.body.user_id);
    const [m] = await db.query('SELECT 1 FROM space_members WHERE space_id = ? AND user_id = ?', [s.id, to]);
    if (!m[0] || to === req.userId) throw new HttpError(400, "Pilih anggota lain");
    await withTransaction(async (conn) => {
        await conn.query("UPDATE space_members SET role = 'member' WHERE space_id = ? AND user_id = ?", [s.id, req.userId]);
        await conn.query("UPDATE space_members SET role = 'owner' WHERE space_id = ? AND user_id = ?", [s.id, to]);
        await conn.query('UPDATE spaces SET owner_user_id = ? WHERE id = ?', [to, s.id]);
    });
    res.json({ message: "Kepemilikan ruang diserahkan" });
}));

// Hapus ruang bersama beserta semua isinya (pemilik)
router.delete('/:id', route(async (req, res) => {
    const s = await ownerOf(db, req.userId, req.params.id);
    if (s.kind !== 'shared') throw new HttpError(400, "Ruang pribadi tidak bisa dihapus");
    if (cleanName(req.body?.confirm_name).toLowerCase() !== s.name.toLowerCase()) throw new HttpError(400, "Ketik nama ruang untuk konfirmasi");
    await withTransaction(async (conn) => {
        const [txs] = await conn.query('SELECT id FROM transactions WHERE space_id = ?', [s.id]);
        const ids = txs.map((t) => t.id);
        if (ids.length) {
            await conn.query('DELETE FROM debts WHERE source_transaction_id IN (?)', [ids]);
            await conn.query('DELETE FROM savings_histories WHERE transaction_id IN (?)', [ids]);
        }
        await conn.query('DELETE FROM transactions WHERE space_id = ?', [s.id]);
        await conn.query('DELETE FROM category_budgets WHERE month_budget_id IN (SELECT id FROM month_budgets WHERE space_id = ?)', [s.id]);
        await conn.query('DELETE FROM month_budgets WHERE space_id = ?', [s.id]);
        await conn.query('DELETE FROM savings_goals WHERE space_id = ?', [s.id]);
        await conn.query('DELETE FROM bills WHERE space_id = ?', [s.id]);
        await conn.query('DELETE FROM transaction_templates WHERE space_id = ?', [s.id]);
        await conn.query('DELETE FROM categories WHERE space_id = ?', [s.id]);
        await conn.query('DELETE FROM spaces WHERE id = ?', [s.id]);
    });
    res.json({ message: `Ruang "${s.name}" dihapus` });
}));

module.exports = router;
