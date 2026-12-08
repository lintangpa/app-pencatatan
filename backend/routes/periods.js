// Periode budget: ringkasan, jatah per kategori, salin dari bulan lalu, alokasi tabungan
const express = require('express');
const db = require('../db');
const { authSpace } = require('../lib/auth');
const { route, HttpError, withTransaction, num, todayJakarta, isValidDate } = require('../lib/helpers');
const { spaceStartDay, parseYm, ensurePeriod, findPeriod, periodRange, periodOfDate, ymKey } = require('../lib/period');
const { periodSummary } = require('../lib/summary');

const router = express.Router();
router.use(authSpace);

const ymParam = (req) => {
    const p = parseYm(req.params.ym);
    if (!p) throw new HttpError(400, "Periode tidak valid (format YYYY-MM)");
    return p;
};

// Daftar periode yang punya data, ditambah periode aktif
router.get('/', route(async (req, res) => {
    const startDay = await spaceStartDay(db, req);
    const [rows] = await db.query(`
        SELECT mb.id, mb.year, mb.month, mb.max_budget,
            (SELECT COUNT(*) FROM transactions t WHERE t.month_budget_id = mb.id) AS tx_count,
            (SELECT COUNT(*) FROM category_budgets cb WHERE cb.month_budget_id = mb.id AND cb.budget_amount > 0) AS budget_count
        FROM month_budgets mb WHERE mb.space_id = ?
        ORDER BY mb.year DESC, mb.month DESC`, [req.spaceId]);
    const cur = periodOfDate(todayJakarta(), startDay);
    const list = rows
        .filter(r => Number(r.tx_count) > 0 || Number(r.budget_count) > 0 || num(r.max_budget) > 0 || (r.year === cur.year && r.month === cur.month))
        .map(r => ({
            id: r.id, year: r.year, month: r.month, key: ymKey(r.year, r.month), max_budget: num(r.max_budget),
            tx_count: Number(r.tx_count), budget_count: Number(r.budget_count),
        }));
    if (!list.some(r => r.year === cur.year && r.month === cur.month)) {
        list.unshift({ id: null, year: cur.year, month: cur.month, key: ymKey(cur.year, cur.month), max_budget: 0, tx_count: 0, budget_count: 0 });
        list.sort((a, b) => b.year - a.year || b.month - a.month);
    }
    res.json({ start_day: startDay, current: ymKey(cur.year, cur.month), periods: list });
}));

router.get('/:ym', route(async (req, res) => {
    const { year, month } = ymParam(req);
    const startDay = await spaceStartDay(db, req);
    const row = await findPeriod(db, req.spaceId, year, month);
    const summary = await periodSummary(db, req.spaceId, year, month, startDay, row);

    // Ada periode sebelumnya yang punya jatah? (untuk tombol "Salin dari bulan lalu")
    const [prev] = await db.query(`
        SELECT mb.year, mb.month FROM month_budgets mb
        WHERE mb.space_id = ? AND (mb.year * 12 + mb.month) < ?
          AND (mb.max_budget > 0 OR EXISTS (SELECT 1 FROM category_budgets cb WHERE cb.month_budget_id = mb.id AND cb.budget_amount > 0))
        ORDER BY mb.year DESC, mb.month DESC LIMIT 1`, [req.spaceId, year * 12 + month]);
    summary.copy_source = prev[0] ? ymKey(prev[0].year, prev[0].month) : null;
    res.json(summary);
}));

// Simpan dana bulan dan/atau jatah per kategori. budgets: [{category_id, amount}] (amount 0 = hapus jatah)
router.put('/:ym', route(async (req, res) => {
    const { year, month } = ymParam(req);
    const { max_budget, budgets } = req.body;
    if (max_budget !== undefined && (isNaN(Number(max_budget)) || Number(max_budget) < 0)) throw new HttpError(400, "Dana bulan tidak valid");
    if (budgets !== undefined && !Array.isArray(budgets)) throw new HttpError(400, "Format jatah tidak valid");

    await withTransaction(async (conn) => {
        const period = await ensurePeriod(conn, req.spaceId, req.userId, year, month);
        if (max_budget !== undefined) {
            await conn.query('UPDATE month_budgets SET max_budget = ? WHERE id = ?', [Number(max_budget), period.id]);
        }
        if (budgets?.length) {
            const ids = [...new Set(budgets.map(b => Number(b.category_id)))];
            const [owned] = await conn.query("SELECT id, name FROM categories WHERE id IN (?) AND space_id = ? AND type = 'expense'", [ids, req.spaceId]);
            if (owned.length !== ids.length) throw new HttpError(404, "Kategori tidak ditemukan");
            const nameOf = Object.fromEntries(owned.map(c => [c.id, c.name]));
            for (const b of budgets) {
                const amount = Number(b.amount) || 0;
                if (amount < 0) throw new HttpError(400, "Jatah tidak boleh negatif");
                if (amount === 0) {
                    await conn.query('DELETE FROM category_budgets WHERE month_budget_id = ? AND category_id = ?', [period.id, b.category_id]);
                } else {
                    await conn.query(`
                        INSERT INTO category_budgets (month_budget_id, category_id, name, budget_amount) VALUES (?, ?, ?, ?)
                        ON DUPLICATE KEY UPDATE budget_amount = VALUES(budget_amount)`,
                        [period.id, b.category_id, nameOf[b.category_id], amount]);
                }
            }
        }
    });
    res.json({ message: "Budget disimpan" });
}));

// Salin dana & jatah dari periode terakhir yang punya budget
router.post('/:ym/copy-previous', route(async (req, res) => {
    const { year, month } = ymParam(req);
    const overwrite = !!req.body.overwrite;
    const result = await withTransaction(async (conn) => {
        const period = await ensurePeriod(conn, req.spaceId, req.userId, year, month);
        const [[{ n }]] = await conn.query('SELECT COUNT(*) AS n FROM category_budgets WHERE month_budget_id = ? AND budget_amount > 0', [period.id]);
        if (Number(n) > 0 && !overwrite) throw new HttpError(409, "Periode ini sudah punya budget. Timpa dengan budget bulan lalu?");

        const [src] = await conn.query(`
            SELECT mb.* FROM month_budgets mb
            WHERE mb.space_id = ? AND (mb.year * 12 + mb.month) < ?
              AND (mb.max_budget > 0 OR EXISTS (SELECT 1 FROM category_budgets cb WHERE cb.month_budget_id = mb.id AND cb.budget_amount > 0))
            ORDER BY mb.year DESC, mb.month DESC LIMIT 1`, [req.spaceId, year * 12 + month]);
        if (!src[0]) throw new HttpError(404, "Belum ada budget bulan sebelumnya untuk disalin");

        const [budgets] = await conn.query(`
            SELECT cb.category_id, cb.name, cb.budget_amount FROM category_budgets cb
            JOIN categories c ON c.id = cb.category_id AND c.archived_at IS NULL
            WHERE cb.month_budget_id = ? AND cb.budget_amount > 0`, [src[0].id]);
        await conn.query('DELETE FROM category_budgets WHERE month_budget_id = ?', [period.id]);
        for (const b of budgets) {
            await conn.query('INSERT INTO category_budgets (month_budget_id, category_id, name, budget_amount) VALUES (?, ?, ?, ?)', [period.id, b.category_id, b.name, b.budget_amount]);
        }
        await conn.query('UPDATE month_budgets SET max_budget = ? WHERE id = ?', [src[0].max_budget, period.id]);
        return { from: ymKey(src[0].year, src[0].month), count: budgets.length };
    });
    res.json({ message: `Budget disalin dari ${result.from} (${result.count} kategori)`, ...result });
}));

// Kosongkan budget periode (transaksi tetap ada)
router.delete('/:ym/budgets', route(async (req, res) => {
    const { year, month } = ymParam(req);
    const period = await findPeriod(db, req.spaceId, year, month);
    if (period) {
        await db.query('DELETE FROM category_budgets WHERE month_budget_id = ?', [period.id]);
        await db.query('UPDATE month_budgets SET max_budget = 0 WHERE id = ?', [period.id]);
    }
    res.json({ message: "Budget periode dikosongkan" });
}));

// Sisihkan sebagian jatah kategori ke target tabungan.
// Dicatat sebagai transaksi "ditabung" (is_savings) yang tidak mengurangi sisa budget bulanan.
router.post('/:ym/allocate-savings', route(async (req, res) => {
    const { year, month } = ymParam(req);
    const amount = Number(req.body.amount);
    const { category_id, savings_goal_id } = req.body;
    if (!amount || amount <= 0) throw new HttpError(400, "Nominal tidak valid");
    if (!savings_goal_id) throw new HttpError(400, "Pilih target tabungan terlebih dahulu");

    const startDay = await spaceStartDay(db, req);
    const range = periodRange(year, month, startDay);
    let date = isValidDate(req.body.date) ? req.body.date : todayJakarta();
    if (date < range.start) date = range.start;
    if (date > range.end) date = range.end;

    await withTransaction(async (conn) => {
        const [cat] = await conn.query("SELECT id, name FROM categories WHERE id = ? AND space_id = ? AND type = 'expense'", [category_id, req.spaceId]);
        if (!cat[0]) throw new HttpError(404, "Kategori tidak ditemukan");
        const [goal] = await conn.query('SELECT id, name FROM savings_goals WHERE id = ? AND space_id = ?', [savings_goal_id, req.spaceId]);
        if (!goal[0]) throw new HttpError(404, "Target tabungan tidak ditemukan");

        const period = await ensurePeriod(conn, req.spaceId, req.userId, year, month);
        const note = String(req.body.note || `Ditabung ke ${goal[0].name}`).slice(0, 1000);
        const [tx] = await conn.query(`
            INSERT INTO transactions (user_id, space_id, month_budget_id, category_id, type, amount, transaction_date, note, is_savings)
            VALUES (?, ?, ?, ?, 'expense', ?, ?, ?, 1)`, [req.userId, req.spaceId, period.id, cat[0].id, amount, date, note]);
        await conn.query(`
            INSERT INTO savings_histories (savings_goal_id, amount_added, type, note, transaction_id, created_at)
            VALUES (?, ?, 'nabung', ?, ?, TIMESTAMP(?, CURTIME()))`, [goal[0].id, amount, note, tx.insertId, date]);
        await conn.query('UPDATE savings_goals SET current_amount = current_amount + ? WHERE id = ?', [amount, goal[0].id]);
    });
    res.status(201).json({ message: "Berhasil disisihkan ke tabungan" });
}));

module.exports = router;
