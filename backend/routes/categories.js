// Kategori permanen (berlaku di semua periode)
const express = require('express');
const db = require('../db');
const { authSpace } = require('../lib/auth');
const { route, HttpError, withTransaction } = require('../lib/helpers');

const router = express.Router();
router.use(authSpace);

const TYPES = ['expense', 'income'];
const cleanName = (n) => String(n || '').trim().replace(/\s+/g, ' ').slice(0, 100);
const cleanKey = (v, fallback) => (/^[a-z0-9-]{1,50}$/.test(String(v || '')) ? String(v) : fallback);

const getOwned = async (conn, spaceId, id) => {
    const [rows] = await conn.query('SELECT * FROM categories WHERE id = ? AND space_id = ?', [id, spaceId]);
    if (!rows[0]) throw new HttpError(404, "Kategori tidak ditemukan");
    return rows[0];
};

router.get('/', route(async (req, res) => {
    const includeArchived = req.query.include_archived === '1';
    const [rows] = await db.query(`
        SELECT c.*, (SELECT COUNT(*) FROM transactions t WHERE t.category_id = c.id) AS tx_count
        FROM categories c
        WHERE c.space_id = ? ${includeArchived ? '' : 'AND c.archived_at IS NULL'}
        ORDER BY c.type DESC, c.sort_order ASC, c.id ASC`, [req.spaceId]);
    res.json(rows.map(c => ({ ...c, tx_count: Number(c.tx_count), archived: !!c.archived_at })));
}));

router.post('/', route(async (req, res) => {
    const type = TYPES.includes(req.body.type) ? req.body.type : 'expense';
    const name = cleanName(req.body.name);
    if (!name) throw new HttpError(400, "Nama kategori wajib diisi");
    const [[{ next }]] = await db.query('SELECT COALESCE(MAX(sort_order), -1) + 1 AS next FROM categories WHERE space_id = ? AND type = ?', [req.spaceId, type]);
    try {
        const [r] = await db.query(
            'INSERT INTO categories (user_id, space_id, type, name, icon, color, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [req.userId, req.spaceId, type, name, cleanKey(req.body.icon, 'tag'), cleanKey(req.body.color, 'slate'), next]
        );
        const cat = await getOwned(db, req.spaceId, r.insertId);
        res.status(201).json({ message: "Kategori ditambahkan", category: { ...cat, tx_count: 0, archived: false } });
    } catch (err) {
        if (err.code !== 'ER_DUP_ENTRY') throw err;
        // Nama sama sudah ada: kalau diarsipkan, aktifkan lagi
        const [rows] = await db.query('SELECT * FROM categories WHERE space_id = ? AND type = ? AND name = ?', [req.spaceId, type, name]);
        if (rows[0]?.archived_at) {
            await db.query('UPDATE categories SET archived_at = NULL WHERE id = ?', [rows[0].id]);
            return res.status(200).json({ message: "Kategori lama diaktifkan lagi", category: { ...rows[0], archived_at: null, archived: false } });
        }
        throw new HttpError(409, "Kategori dengan nama itu sudah ada");
    }
}));

router.put('/reorder', route(async (req, res) => {
    const ids = Array.isArray(req.body.ids) ? req.body.ids.map(Number).filter(Boolean) : [];
    if (ids.length === 0) throw new HttpError(400, "Urutan kosong");
    await withTransaction(async (conn) => {
        for (let i = 0; i < ids.length; i++) {
            await conn.query('UPDATE categories SET sort_order = ? WHERE id = ? AND space_id = ?', [i, ids[i], req.spaceId]);
        }
    });
    res.json({ message: "Urutan kategori disimpan" });
}));

router.put('/:id', route(async (req, res) => {
    const cat = await getOwned(db, req.spaceId, req.params.id);
    const name = req.body.name !== undefined ? cleanName(req.body.name) : cat.name;
    if (!name) throw new HttpError(400, "Nama kategori wajib diisi");
    try {
        await db.query('UPDATE categories SET name = ?, icon = ?, color = ? WHERE id = ?', [
            name, cleanKey(req.body.icon, cat.icon), cleanKey(req.body.color, cat.color), cat.id,
        ]);
    } catch (err) {
        if (err.code === 'ER_DUP_ENTRY') throw new HttpError(409, "Kategori dengan nama itu sudah ada. Pakai Gabungkan kalau mau menyatukan.");
        throw err;
    }
    res.json({ message: "Kategori diperbarui", category: await getOwned(db, req.spaceId, cat.id) });
}));

// Hapus: kalau masih dipakai transaksi, kategori diarsipkan (riwayat tetap aman)
router.delete('/:id', route(async (req, res) => {
    const cat = await getOwned(db, req.spaceId, req.params.id);
    const [[{ n }]] = await db.query('SELECT COUNT(*) AS n FROM transactions WHERE category_id = ?', [cat.id]);
    if (Number(n) > 0) {
        await db.query('UPDATE categories SET archived_at = NOW() WHERE id = ?', [cat.id]);
        return res.json({ message: `Kategori diarsipkan (${n} transaksi tetap tersimpan)`, archived: true });
    }
    await withTransaction(async (conn) => {
        await conn.query('DELETE FROM category_budgets WHERE category_id = ?', [cat.id]);
        await conn.query('UPDATE transaction_templates SET category_id = NULL WHERE category_id = ? AND space_id = ?', [cat.id, req.spaceId]);
        await conn.query('UPDATE bills SET category_id = NULL WHERE category_id = ? AND space_id = ?', [cat.id, req.spaceId]);
        await conn.query('DELETE FROM categories WHERE id = ?', [cat.id]);
    });
    res.json({ message: "Kategori dihapus", archived: false });
}));

router.post('/:id/restore', route(async (req, res) => {
    const cat = await getOwned(db, req.spaceId, req.params.id);
    await db.query('UPDATE categories SET archived_at = NULL WHERE id = ?', [cat.id]);
    res.json({ message: "Kategori diaktifkan lagi" });
}));

// Gabungkan kategori ini ke kategori lain (tipe sama). Transaksi, jatah budget, favorit,
// dan tagihan pindah ke kategori tujuan; kategori ini dihapus.
router.post('/:id/merge', route(async (req, res) => {
    const source = await getOwned(db, req.spaceId, req.params.id);
    const target = await getOwned(db, req.spaceId, req.body.target_id);
    if (source.id === target.id) throw new HttpError(400, "Pilih kategori tujuan yang berbeda");
    if (source.type !== target.type) throw new HttpError(400, "Kategori pemasukan dan pengeluaran tidak bisa digabung");

    const moved = await withTransaction(async (conn) => {
        const [tx] = await conn.query('UPDATE transactions SET category_id = ? WHERE category_id = ? AND space_id = ?', [target.id, source.id, req.spaceId]);
        // Jatah budget: kalau periode yang sama sudah punya jatah tujuan, jumlahkan
        const [budgets] = await conn.query('SELECT * FROM category_budgets WHERE category_id = ?', [source.id]);
        for (const b of budgets) {
            const [existing] = await conn.query('SELECT id FROM category_budgets WHERE month_budget_id = ? AND category_id = ?', [b.month_budget_id, target.id]);
            if (existing[0]) {
                await conn.query('UPDATE category_budgets SET budget_amount = budget_amount + ? WHERE id = ?', [b.budget_amount, existing[0].id]);
                await conn.query('DELETE FROM category_budgets WHERE id = ?', [b.id]);
            } else {
                await conn.query('UPDATE category_budgets SET category_id = ?, name = ? WHERE id = ?', [target.id, target.name, b.id]);
            }
        }
        await conn.query('UPDATE transaction_templates SET category_id = ? WHERE category_id = ? AND space_id = ?', [target.id, source.id, req.spaceId]);
        await conn.query('UPDATE bills SET category_id = ? WHERE category_id = ? AND space_id = ?', [target.id, source.id, req.spaceId]);
        await conn.query('DELETE FROM categories WHERE id = ?', [source.id]);
        return tx.affectedRows;
    });
    res.json({ message: `"${source.name}" digabung ke "${target.name}" (${moved} transaksi dipindah)`, moved });
}));

module.exports = router;
