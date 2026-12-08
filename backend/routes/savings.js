// Target tabungan & riwayatnya (logika sama seperti v1)
const express = require('express');
const db = require('../db');
const { authSpace } = require('../lib/auth');
const { route, HttpError, num, isValidDate, withTransaction } = require('../lib/helpers');

const router = express.Router();
router.use(authSpace);

const ownedGoal = async (conn, spaceId, id) => {
    const [rows] = await conn.query('SELECT * FROM savings_goals WHERE id = ? AND space_id = ?', [id, spaceId]);
    if (!rows[0]) throw new HttpError(404, "Goal tidak ditemukan atau bukan milik Anda");
    return rows[0];
};

const ownedHistory = async (conn, spaceId, id) => {
    const [rows] = await conn.query(`
        SELECT sh.* FROM savings_histories sh JOIN savings_goals sg ON sg.id = sh.savings_goal_id
        WHERE sh.id = ? AND sg.space_id = ?`, [id, spaceId]);
    if (!rows[0]) throw new HttpError(404, "Riwayat tidak ditemukan");
    return rows[0];
};

router.get('/savings', route(async (req, res) => {
    const [rows] = await db.query('SELECT * FROM savings_goals WHERE space_id = ? ORDER BY created_at DESC', [req.spaceId]);
    res.json(rows.map(g => ({
        ...g,
        target_amount: num(g.target_amount),
        current_amount: num(g.current_amount),
        progress_percentage: num(g.target_amount) > 0 ? (num(g.current_amount) / num(g.target_amount)) * 100 : 0,
    })));
}));

router.post('/savings', route(async (req, res) => {
    const { name, target_amount, deadline } = req.body;
    if (!name || !(Number(target_amount) > 0)) throw new HttpError(400, "Nama dan target wajib diisi");
    await db.query('INSERT INTO savings_goals (user_id, space_id, name, target_amount, deadline) VALUES (?, ?, ?, ?, ?)', [req.userId, req.spaceId, name, target_amount, deadline || null]);
    res.status(201).json({ message: "Savings goal berhasil dibuat" });
}));

router.put('/savings/:id', route(async (req, res) => {
    const { name, target_amount, deadline } = req.body;
    const [r] = await db.query('UPDATE savings_goals SET name = ?, target_amount = ?, deadline = ? WHERE id = ? AND space_id = ?', [name, target_amount, deadline || null, req.params.id, req.spaceId]);
    if (r.affectedRows === 0) throw new HttpError(404, "Goal tidak ditemukan atau bukan milik Anda");
    res.json({ message: "Savings goal berhasil diperbarui" });
}));

router.post('/savings/:id/add', route(async (req, res) => {
    const goal = await ownedGoal(db, req.spaceId, req.params.id);
    const amount = Number(req.body.amount_added);
    if (!amount) throw new HttpError(400, "Nominal tidak valid");
    const type = amount >= 0 ? 'nabung' : 'tarik';
    const note = req.body.note || null;
    if (isValidDate(req.body.history_date)) {
        await db.query('INSERT INTO savings_histories (savings_goal_id, amount_added, type, note, created_at) VALUES (?, ?, ?, ?, TIMESTAMP(?, CURTIME()))', [goal.id, amount, type, note, req.body.history_date]);
    } else {
        await db.query('INSERT INTO savings_histories (savings_goal_id, amount_added, type, note) VALUES (?, ?, ?, ?)', [goal.id, amount, type, note]);
    }
    await db.query('UPDATE savings_goals SET current_amount = current_amount + ? WHERE id = ?', [amount, goal.id]);
    res.json({ message: amount >= 0 ? "Tabungan berhasil ditambahkan" : "Saldo berhasil ditarik" });
}));

router.get('/savings/:id/history', route(async (req, res) => {
    const goal = await ownedGoal(db, req.spaceId, req.params.id);
    const [rows] = await db.query('SELECT * FROM savings_histories WHERE savings_goal_id = ? ORDER BY created_at DESC', [goal.id]);
    res.json(rows);
}));

router.put('/savings/:id/complete', route(async (req, res) => {
    const [r] = await db.query('UPDATE savings_goals SET is_completed = true WHERE id = ? AND space_id = ?', [req.params.id, req.spaceId]);
    if (r.affectedRows === 0) throw new HttpError(404, "Goal tidak ditemukan atau bukan milik Anda");
    res.json({ message: "Goal berhasil diselesaikan" });
}));

router.delete('/savings/:id', route(async (req, res) => {
    const goal = await ownedGoal(db, req.spaceId, req.params.id);
    // Transaksi "ditabung" yang terhubung ke goal ini ikut dihapus, supaya tidak tertinggal tanpa tujuan
    const deleted = await withTransaction(async (conn) => {
        const [linked] = await conn.query('SELECT transaction_id FROM savings_histories WHERE savings_goal_id = ? AND transaction_id IS NOT NULL', [goal.id]);
        const ids = linked.map(h => h.transaction_id);
        if (ids.length) await conn.query('DELETE FROM transactions WHERE id IN (?) AND space_id = ?', [ids, req.spaceId]);
        await conn.query('DELETE FROM savings_goals WHERE id = ?', [goal.id]);
        return ids.length;
    });
    res.json({ message: "Goal berhasil dihapus", deleted_transactions: deleted });
}));

router.put('/savings-history/:id', route(async (req, res) => {
    const h = await ownedHistory(db, req.spaceId, req.params.id);
    const { note, type, history_date } = req.body;
    const newAmount = Number(req.body.amount_added);
    if (!newAmount) throw new HttpError(400, "Nominal tidak valid");
    await withTransaction(async (conn) => {
        await conn.query('UPDATE savings_histories SET amount_added = ?, note = ?, type = ? WHERE id = ?', [newAmount, note, type || h.type, h.id]);
        if (isValidDate(history_date)) {
            await conn.query('UPDATE savings_histories SET created_at = TIMESTAMP(?, TIME(created_at)) WHERE id = ?', [history_date, h.id]);
            if (h.transaction_id) await conn.query('UPDATE transactions SET transaction_date = ? WHERE id = ? AND space_id = ?', [history_date, h.transaction_id, req.spaceId]);
        }
        await conn.query('UPDATE savings_goals SET current_amount = current_amount + ? WHERE id = ?', [newAmount - num(h.amount_added), h.savings_goal_id]);
        if (h.transaction_id) {
            await conn.query('UPDATE transactions SET amount = ?, note = ? WHERE id = ? AND space_id = ?', [newAmount, note, h.transaction_id, req.spaceId]);
        }
    });
    res.json({ message: "Riwayat tabungan berhasil diperbarui" });
}));

router.delete('/savings-history/:id', route(async (req, res) => {
    const h = await ownedHistory(db, req.spaceId, req.params.id);
    await withTransaction(async (conn) => {
        await conn.query('DELETE FROM savings_histories WHERE id = ?', [h.id]);
        await conn.query('UPDATE savings_goals SET current_amount = current_amount - ? WHERE id = ?', [num(h.amount_added), h.savings_goal_id]);
        if (h.transaction_id) await conn.query('DELETE FROM transactions WHERE id = ? AND space_id = ?', [h.transaction_id, req.spaceId]);
    });
    res.json({ message: "Riwayat tabungan berhasil dihapus" });
}));

module.exports = router;
