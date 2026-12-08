// Dompet / sumber dana & saldo bersih
const express = require('express');
const db = require('../db');
const { authenticate } = require('../lib/auth');
const { route, HttpError, withTransaction, num } = require('../lib/helpers');

const router = express.Router();
router.use(authenticate);

const KINDS = ['cash', 'bank', 'ewallet', 'credit'];
const cleanKey = (v, fallback) => (/^[a-z0-9-]{1,50}$/.test(String(v || '')) ? String(v) : fallback);

// Saldo = saldo awal + pemasukan - pengeluaran - transfer keluar + transfer masuk
//         - piutang yang dipinjamkan (bukan talangan) + utang yang diterima
//         + pelunasan piutang yang masuk - pelunasan utang yang keluar
const BALANCE_SQL = `
    SELECT w.*,
        w.initial_balance
        + COALESCE((SELECT SUM(CASE WHEN t.type = 'income' THEN t.amount WHEN t.type IN ('expense', 'transfer') THEN -t.amount ELSE 0 END)
                    FROM transactions t WHERE t.wallet_id = w.id), 0)
        + COALESCE((SELECT SUM(t.amount) FROM transactions t WHERE t.to_wallet_id = w.id AND t.type = 'transfer'), 0)
        - COALESCE((SELECT SUM(d.amount) FROM debts d WHERE d.wallet_id = w.id AND d.direction = 'piutang' AND d.source_transaction_id IS NULL), 0)
        + COALESCE((SELECT SUM(d.amount) FROM debts d WHERE d.wallet_id = w.id AND d.direction = 'utang'), 0)
        + COALESCE((SELECT SUM(p.amount) FROM debt_payments p JOIN debts d ON d.id = p.debt_id WHERE p.wallet_id = w.id AND d.direction = 'piutang'), 0)
        - COALESCE((SELECT SUM(p.amount) FROM debt_payments p JOIN debts d ON d.id = p.debt_id WHERE p.wallet_id = w.id AND d.direction = 'utang'), 0)
        AS balance,
        (SELECT COUNT(*) FROM transactions t WHERE t.wallet_id = w.id OR t.to_wallet_id = w.id) AS tx_count
    FROM wallets w`;

const format = (w) => ({ ...w, initial_balance: num(w.initial_balance), balance: num(w.balance), tx_count: Number(w.tx_count), archived: !!w.archived_at });

const ownedWallet = async (conn, userId, id) => {
    const [rows] = await conn.query(`${BALANCE_SQL} WHERE w.id = ? AND w.user_id = ?`, [id, userId]);
    if (!rows[0]) throw new HttpError(404, "Dompet tidak ditemukan");
    return format(rows[0]);
};

router.get('/wallets', route(async (req, res) => {
    const includeArchived = req.query.include_archived === '1';
    const [rows] = await db.query(`${BALANCE_SQL} WHERE w.user_id = ? ${includeArchived ? '' : 'AND w.archived_at IS NULL'} ORDER BY w.sort_order, w.id`, [req.userId]);
    const wallets = rows.map(format);
    res.json({ wallets, total: wallets.filter(w => !w.archived).reduce((a, w) => a + w.balance, 0) });
}));

router.post('/wallets', route(async (req, res) => {
    const name = String(req.body.name || '').trim().slice(0, 100);
    if (!name) throw new HttpError(400, "Nama dompet wajib diisi");
    const kind = KINDS.includes(req.body.kind) ? req.body.kind : 'cash';
    const initial = Number(req.body.initial_balance) || 0;
    const [[{ next }]] = await db.query('SELECT COALESCE(MAX(sort_order), -1) + 1 AS next FROM wallets WHERE user_id = ?', [req.userId]);
    const [r] = await db.query(
        'INSERT INTO wallets (user_id, name, kind, initial_balance, icon, color, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [req.userId, name, kind, initial, cleanKey(req.body.icon, 'wallet'), cleanKey(req.body.color, 'green'), next]);
    res.status(201).json({ message: "Dompet ditambahkan", wallet: await ownedWallet(db, req.userId, r.insertId) });
}));

router.put('/wallets/reorder', route(async (req, res) => {
    const ids = Array.isArray(req.body.ids) ? req.body.ids.map(Number).filter(Boolean) : [];
    await withTransaction(async (conn) => {
        for (let i = 0; i < ids.length; i++) await conn.query('UPDATE wallets SET sort_order = ? WHERE id = ? AND user_id = ?', [i, ids[i], req.userId]);
    });
    res.json({ message: "Urutan dompet disimpan" });
}));

router.put('/wallets/:id', route(async (req, res) => {
    const w = await ownedWallet(db, req.userId, req.params.id);
    const name = req.body.name !== undefined ? String(req.body.name).trim().slice(0, 100) : w.name;
    if (!name) throw new HttpError(400, "Nama dompet wajib diisi");
    await db.query('UPDATE wallets SET name = ?, kind = ?, initial_balance = ?, icon = ?, color = ? WHERE id = ?', [
        name, KINDS.includes(req.body.kind) ? req.body.kind : w.kind,
        req.body.initial_balance !== undefined ? Number(req.body.initial_balance) || 0 : w.initial_balance,
        cleanKey(req.body.icon, w.icon), cleanKey(req.body.color, w.color), w.id,
    ]);
    res.json({ message: "Dompet diperbarui", wallet: await ownedWallet(db, req.userId, w.id) });
}));

// Sesuaikan saldo dengan saldo sebenarnya (mengubah saldo awal, tanpa membuat transaksi)
router.post('/wallets/:id/adjust', route(async (req, res) => {
    const w = await ownedWallet(db, req.userId, req.params.id);
    const actual = Number(req.body.actual_balance);
    if (!Number.isFinite(actual)) throw new HttpError(400, "Saldo tidak valid");
    await db.query('UPDATE wallets SET initial_balance = initial_balance + ? WHERE id = ?', [actual - w.balance, w.id]);
    res.json({ message: "Saldo disesuaikan", wallet: await ownedWallet(db, req.userId, w.id) });
}));

router.delete('/wallets/:id', route(async (req, res) => {
    const w = await ownedWallet(db, req.userId, req.params.id);
    const [[{ n }]] = await db.query(`
        SELECT (SELECT COUNT(*) FROM transactions WHERE wallet_id = ? OR to_wallet_id = ?)
             + (SELECT COUNT(*) FROM debts WHERE wallet_id = ?)
             + (SELECT COUNT(*) FROM debt_payments WHERE wallet_id = ?) AS n`, [w.id, w.id, w.id, w.id]);
    if (Number(n) > 0) {
        await db.query('UPDATE wallets SET archived_at = NOW() WHERE id = ?', [w.id]);
        await db.query('UPDATE users SET default_wallet_id = NULL WHERE id = ? AND default_wallet_id = ?', [req.userId, w.id]);
        return res.json({ message: "Dompet diarsipkan (riwayatnya tetap tersimpan)", archived: true });
    }
    await withTransaction(async (conn) => {
        await conn.query('UPDATE transaction_templates SET wallet_id = NULL WHERE wallet_id = ? AND user_id = ?', [w.id, req.userId]);
        await conn.query('UPDATE bills SET wallet_id = NULL WHERE wallet_id = ? AND user_id = ?', [w.id, req.userId]);
        await conn.query('UPDATE users SET default_wallet_id = NULL WHERE id = ? AND default_wallet_id = ?', [req.userId, w.id]);
        await conn.query('DELETE FROM wallets WHERE id = ?', [w.id]);
    });
    res.json({ message: "Dompet dihapus", archived: false });
}));

router.post('/wallets/:id/restore', route(async (req, res) => {
    const w = await ownedWallet(db, req.userId, req.params.id);
    await db.query('UPDATE wallets SET archived_at = NULL WHERE id = ?', [w.id]);
    res.json({ message: "Dompet diaktifkan lagi" });
}));

// Saldo bersih: total dompet + piutang belum kembali - utang belum lunas
router.get('/networth', route(async (req, res) => {
    const [wallets] = await db.query(`${BALANCE_SQL} WHERE w.user_id = ? AND w.archived_at IS NULL ORDER BY w.sort_order, w.id`, [req.userId]);
    const [debts] = await db.query(`
        SELECT d.direction, SUM(GREATEST(d.amount - COALESCE(p.paid, 0), 0)) AS remaining, COUNT(*) AS n
        FROM debts d LEFT JOIN (SELECT debt_id, SUM(amount) AS paid FROM debt_payments GROUP BY debt_id) p ON p.debt_id = d.id
        WHERE d.user_id = ? AND d.settled_at IS NULL GROUP BY d.direction`, [req.userId]);
    const [[sav]] = await db.query(`SELECT COALESCE(SUM(current_amount), 0) AS total FROM savings_goals
        WHERE space_id = (SELECT id FROM spaces WHERE owner_user_id = ? AND kind = 'personal' LIMIT 1)`, [req.userId]);
    const by = Object.fromEntries(debts.map(d => [d.direction, { remaining: num(d.remaining), count: Number(d.n) }]));
    const walletsTotal = wallets.reduce((a, w) => a + num(w.balance), 0);
    const piutang = by.piutang?.remaining || 0;
    const utang = by.utang?.remaining || 0;
    res.json({
        wallets: wallets.map(format),
        wallets_total: walletsTotal,
        piutang, piutang_count: by.piutang?.count || 0,
        utang, utang_count: by.utang?.count || 0,
        savings_total: num(sav.total),
        net: walletsTotal + piutang - utang,
    });
}));

module.exports = router;
