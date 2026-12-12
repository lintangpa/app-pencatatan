// Favorit transaksi (template)
const express = require('express');
const db = require('../db');
const { authSpace } = require('../lib/auth');
const { route, HttpError, withTransaction, num } = require('../lib/helpers');

const router = express.Router();
router.use(authSpace);

async function normalize(req, body) {
    const name = String(body.name || '').trim().slice(0, 191);
    if (!name) throw new HttpError(400, "Nama favorit wajib diisi");
    const type = body.type === 'income' ? 'income' : 'expense';
    const amount = body.amount === '' || body.amount == null ? null : Number(body.amount);
    if (amount !== null && !(amount > 0)) throw new HttpError(400, "Nominal tidak valid");
    let categoryId = null;
    if (body.category_id) {
        const [c] = await db.query('SELECT id, type FROM categories WHERE id = ? AND space_id = ?', [body.category_id, req.spaceId]);
        if (!c[0]) throw new HttpError(404, "Kategori tidak ditemukan");
        if (c[0].type !== type) throw new HttpError(400, "Kategori tidak sesuai tipe");
        categoryId = c[0].id;
    }
    let walletId = null;
    if (body.wallet_id) {
        const [w] = await db.query('SELECT id FROM wallets WHERE id = ? AND user_id = ?', [body.wallet_id, req.userId]);
        if (!w[0]) throw new HttpError(404, "Dompet tidak ditemukan");
        walletId = w[0].id;
    }
    return { name, type, amount, category_id: categoryId, wallet_id: walletId };
}

router.get('/', route(async (req, res) => {
    const [rows] = await db.query(`
        SELECT tt.*, c.name AS category_name, c.icon AS category_icon, c.color AS category_color, w.name AS wallet_name
        FROM transaction_templates tt
        LEFT JOIN categories c ON c.id = tt.category_id
        LEFT JOIN wallets w ON w.id = tt.wallet_id
        WHERE tt.space_id = ? AND tt.user_id = ? ORDER BY tt.sort_order ASC, tt.id ASC`, [req.spaceId, req.userId]);
    res.json(rows.map(r => ({ ...r, amount: r.amount == null ? null : num(r.amount) })));
}));

router.post('/', route(async (req, res) => {
    const t = await normalize(req, req.body);
    const [[{ next }]] = await db.query('SELECT COALESCE(MAX(sort_order), -1) + 1 AS next FROM transaction_templates WHERE space_id = ? AND user_id = ?', [req.spaceId, req.userId]);
    const [r] = await db.query(
        'INSERT INTO transaction_templates (user_id, space_id, name, type, amount, category_id, wallet_id, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [req.userId, req.spaceId, t.name, t.type, t.amount, t.category_id, t.wallet_id, next]);
    res.status(201).json({ message: `"${t.name}" disimpan jadi favorit`, id: r.insertId });
}));

router.put('/reorder', route(async (req, res) => {
    const ids = Array.isArray(req.body.ids) ? req.body.ids.map(Number).filter(Boolean) : [];
    await withTransaction(async (conn) => {
        for (let i = 0; i < ids.length; i++) {
            await conn.query('UPDATE transaction_templates SET sort_order = ? WHERE id = ? AND user_id = ?', [i, ids[i], req.userId]);
        }
    });
    res.json({ message: "Urutan favorit disimpan" });
}));

router.put('/:id', route(async (req, res) => {
    const t = await normalize(req, req.body);
    const [r] = await db.query(
        'UPDATE transaction_templates SET name = ?, type = ?, amount = ?, category_id = ?, wallet_id = ? WHERE id = ? AND user_id = ?',
        [t.name, t.type, t.amount, t.category_id, t.wallet_id, req.params.id, req.userId]);
    if (r.affectedRows === 0) throw new HttpError(404, "Favorit tidak ditemukan");
    res.json({ message: "Favorit diperbarui" });
}));

router.delete('/:id', route(async (req, res) => {
    const [r] = await db.query('DELETE FROM transaction_templates WHERE id = ? AND user_id = ?', [req.params.id, req.userId]);
    if (r.affectedRows === 0) throw new HttpError(404, "Favorit tidak ditemukan");
    res.json({ message: "Favorit dihapus" });
}));

module.exports = router;
