// Transaksi: pemasukan, pengeluaran, transfer antar dompet.
// Periode (month_budgets) ditentukan otomatis dari tanggal transaksi & tanggal mulai periode user.
// Talangan = pengeluaran yang ditalangi dulu -> otomatis tercatat sebagai piutang (tabel debts).
const express = require('express');
const db = require('../db');
const { authSpace } = require('../lib/auth');
const { route, HttpError, withTransaction, num, isValidDate, toYmd } = require('../lib/helpers');
const { spaceStartDay, ensurePeriodForDate, parseYm, ymKey } = require('../lib/period');

const router = express.Router();
router.use(authSpace);

const TYPES = ['income', 'expense', 'transfer'];

// Validasi & normalisasi input satu transaksi.
// ctx: { spaceId, walletOwnerId } — kategori milik ruang, dompet milik pencatat transaksi.
async function normalizeInput(conn, ctx, body) {
    const type = body.type;
    if (!TYPES.includes(type)) throw new HttpError(400, "Tipe transaksi tidak valid");
    const amount = Number(body.amount);
    if (!amount || amount <= 0 || amount >= 1e13) throw new HttpError(400, "Nominal harus lebih dari 0");
    if (!isValidDate(body.transaction_date)) throw new HttpError(400, "Tanggal tidak valid");
    const note = body.note == null ? null : String(body.note).slice(0, 1000);

    const walletIds = [body.wallet_id, type === 'transfer' ? body.to_wallet_id : null].filter(v => v != null && v !== '');
    if (walletIds.length) {
        const [w] = await conn.query('SELECT id FROM wallets WHERE id IN (?) AND user_id = ?', [walletIds, ctx.walletOwnerId]);
        if (w.length !== new Set(walletIds.map(Number)).size) throw new HttpError(404, "Dompet tidak ditemukan (dompet hanya bisa dipakai pemiliknya)");
    }

    if (type === 'transfer') {
        if (!body.wallet_id || !body.to_wallet_id) throw new HttpError(400, "Transfer butuh dompet asal dan tujuan");
        if (Number(body.wallet_id) === Number(body.to_wallet_id)) throw new HttpError(400, "Dompet asal dan tujuan harus berbeda");
        return { type, amount, transaction_date: body.transaction_date, note, category_id: null, wallet_id: Number(body.wallet_id), to_wallet_id: Number(body.to_wallet_id), is_talangan: false };
    }

    const [cat] = await conn.query('SELECT id, type FROM categories WHERE id = ? AND space_id = ?', [body.category_id, ctx.spaceId]);
    if (!cat[0]) throw new HttpError(404, "Kategori tidak ditemukan");
    if (cat[0].type !== type) throw new HttpError(400, type === 'income' ? "Pilih kategori pemasukan" : "Pilih kategori pengeluaran");

    return {
        type, amount, transaction_date: body.transaction_date, note,
        category_id: cat[0].id,
        wallet_id: body.wallet_id ? Number(body.wallet_id) : null,
        to_wallet_id: null,
        is_talangan: type === 'expense' && !!(body.is_talangan ?? body.is_reimbursed),
        talangan_person: body.talangan_person ? String(body.talangan_person).trim().slice(0, 191) : null,
    };
}

async function createTalangan(conn, userId, txId, input) {
    const [r] = await conn.query(`
        INSERT INTO debts (user_id, direction, person, amount, note, debt_date, source_transaction_id)
        VALUES (?, 'piutang', ?, ?, ?, ?, ?)`,
        [userId, input.talangan_person || null, input.amount, input.note, input.transaction_date, txId]);
    await conn.query('UPDATE transactions SET debt_id = ?, is_reimbursed = 1 WHERE id = ?', [r.insertId, txId]);
    return r.insertId;
}

// ctx: { spaceId, userId } — userId = pencatat
async function insertTransaction(conn, ctx, input, startDay, extra = {}) {
    const period = await ensurePeriodForDate(conn, ctx.spaceId, ctx.userId, input.transaction_date, startDay);
    const [r] = await conn.query(`
        INSERT INTO transactions (user_id, space_id, month_budget_id, category_id, type, amount, transaction_date, note, wallet_id, to_wallet_id, is_savings)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [ctx.userId, ctx.spaceId, period.id, input.category_id, input.type, input.amount, input.transaction_date, input.note,
            input.wallet_id, input.to_wallet_id, extra.is_savings ? 1 : 0]);
    if (input.is_talangan) await createTalangan(conn, ctx.userId, r.insertId, input);
    return { id: r.insertId, period: ymKey(period.year, period.month) };
}

// Hapus transaksi beserta keterkaitannya (riwayat tabungan, piutang talangan)
async function deleteTransaction(conn, tx) {
    const [hist] = await conn.query('SELECT * FROM savings_histories WHERE transaction_id = ?', [tx.id]);
    for (const h of hist) {
        await conn.query('UPDATE savings_goals SET current_amount = current_amount - ? WHERE id = ?', [num(h.amount_added), h.savings_goal_id]);
    }
    await conn.query('DELETE FROM savings_histories WHERE transaction_id = ?', [tx.id]);
    await conn.query('DELETE FROM debts WHERE source_transaction_id = ?', [tx.id]);
    await conn.query('DELETE FROM transactions WHERE id = ?', [tx.id]);
}

const SELECT_TX = `
    SELECT t.id, t.type, t.amount, t.transaction_date, t.note, t.created_at, t.is_savings,
        t.category_id, c.name AS category_name, c.icon AS category_icon, c.color AS category_color,
        t.wallet_id, w.name AS wallet_name, t.to_wallet_id, w2.name AS to_wallet_name,
        mb.year AS period_year, mb.month AS period_month,
        t.debt_id, d.person AS talangan_person, d.settled_at AS talangan_settled_at,
        COALESCE(dp.paid, 0) AS talangan_paid,
        sh.savings_goal_id, sg.name AS savings_goal_name,
        t.user_id AS recorded_by_id, u.username AS recorded_by
    FROM transactions t
    LEFT JOIN users u ON u.id = t.user_id
    LEFT JOIN categories c ON c.id = t.category_id
    LEFT JOIN wallets w ON w.id = t.wallet_id
    LEFT JOIN wallets w2 ON w2.id = t.to_wallet_id
    LEFT JOIN month_budgets mb ON mb.id = t.month_budget_id
    LEFT JOIN debts d ON d.id = t.debt_id
    LEFT JOIN (SELECT debt_id, SUM(amount) AS paid FROM debt_payments GROUP BY debt_id) dp ON dp.debt_id = t.debt_id
    LEFT JOIN savings_histories sh ON sh.transaction_id = t.id
    LEFT JOIN savings_goals sg ON sg.id = sh.savings_goal_id`;

const formatTx = (r) => ({
    id: r.id, type: r.type, amount: num(r.amount), transaction_date: toYmd(r.transaction_date), note: r.note,
    created_at: r.created_at, is_savings: !!r.is_savings,
    category_id: r.category_id, category_name: r.category_name, category_icon: r.category_icon, category_color: r.category_color,
    wallet_id: r.wallet_id, wallet_name: r.wallet_name, to_wallet_id: r.to_wallet_id, to_wallet_name: r.to_wallet_name,
    period: r.period_year ? ymKey(r.period_year, r.period_month) : null,
    is_talangan: !!r.debt_id, debt_id: r.debt_id, talangan_person: r.talangan_person,
    talangan_settled: !!r.talangan_settled_at, talangan_paid: num(r.talangan_paid),
    savings_goal_id: r.savings_goal_id || null, savings_goal_name: r.savings_goal_name || null,
    recorded_by_id: r.recorded_by_id, recorded_by: r.recorded_by,
});

router.get('/', route(async (req, res) => {
    const { period, type, category_id, wallet_id, start_date, end_date, q, talangan } = req.query;
    const where = ['t.space_id = ?'];
    const params = [req.spaceId];
    if (period) {
        const p = parseYm(period);
        if (!p) throw new HttpError(400, "Periode tidak valid");
        where.push('mb.year = ? AND mb.month = ?');
        params.push(p.year, p.month);
    }
    if (TYPES.includes(type)) { where.push('t.type = ?'); params.push(type); }
    if (category_id) { where.push('t.category_id = ?'); params.push(category_id); }
    if (wallet_id) { where.push('(t.wallet_id = ? OR t.to_wallet_id = ?)'); params.push(wallet_id, wallet_id); }
    if (isValidDate(start_date)) { where.push('t.transaction_date >= ?'); params.push(start_date); }
    if (isValidDate(end_date)) { where.push('t.transaction_date <= ?'); params.push(end_date); }
    if (q) { where.push('t.note LIKE ?'); params.push(`%${String(q).slice(0, 100)}%`); }
    if (talangan === 'any') where.push('t.debt_id IS NOT NULL');
    if (talangan === 'open') where.push('t.debt_id IS NOT NULL AND d.settled_at IS NULL');
    if (talangan === 'settled') where.push('t.debt_id IS NOT NULL AND d.settled_at IS NOT NULL');
    if (talangan === 'none') where.push('t.debt_id IS NULL');
    const limit = Math.min(parseInt(req.query.limit, 10) || 2000, 5000);

    const [rows] = await db.query(
        `${SELECT_TX} WHERE ${where.join(' AND ')} ORDER BY t.transaction_date DESC, t.created_at DESC, t.id DESC LIMIT ?`,
        [...params, limit]
    );
    res.json(rows.map(formatTx));
}));

// Saran catatan saat mengetik: catatan yang pernah dipakai + nominal & kategori terakhirnya
router.get('/suggestions', route(async (req, res) => {
    const q = String(req.query.q || '').trim().slice(0, 100);
    const type = ['income', 'expense'].includes(req.query.type) ? req.query.type : null;
    if (q.length < 2) return res.json([]);
    const [rows] = await db.query(`
        SELECT t.note, t.type, t.amount, t.category_id, t.wallet_id, c.name AS category_name, c.icon AS category_icon, c.color AS category_color,
            agg.n, agg.last_date
        FROM (
            SELECT note, type, COUNT(*) AS n, MAX(transaction_date) AS last_date, MAX(id) AS last_id
            FROM transactions
            WHERE space_id = ? AND note IS NOT NULL AND note <> '' AND note LIKE ? AND type <> 'transfer' AND is_savings = 0 ${type ? 'AND type = ?' : ''}
            GROUP BY note, type
        ) agg
        JOIN transactions t ON t.id = agg.last_id
        LEFT JOIN categories c ON c.id = t.category_id
        WHERE c.archived_at IS NULL
        ORDER BY (agg.note LIKE ?) DESC, agg.n DESC, agg.last_date DESC
        LIMIT 6`, type ? [req.spaceId, `%${q}%`, type, `${q}%`] : [req.spaceId, `%${q}%`, `${q}%`]);
    res.json(rows.map(r => ({ ...r, amount: num(r.amount), n: Number(r.n), last_date: toYmd(r.last_date) })));
}));

// Transaksi yang sering dicatat (60 hari terakhir) -> chip "Sering dicatat"
router.get('/frequent', route(async (req, res) => {
    const [rows] = await db.query(`
        SELECT t.note, t.type, t.amount, t.category_id, t.wallet_id, c.name AS category_name, c.icon AS category_icon, c.color AS category_color, agg.n
        FROM (
            SELECT note, type, category_id, amount, COUNT(*) AS n, MAX(id) AS last_id
            FROM transactions
            WHERE space_id = ? AND user_id = ? AND note IS NOT NULL AND note <> '' AND type <> 'transfer' AND is_savings = 0
              AND transaction_date >= CURDATE() - INTERVAL 60 DAY
            GROUP BY note, type, category_id, amount
            HAVING COUNT(*) >= 2
        ) agg
        JOIN transactions t ON t.id = agg.last_id
        JOIN categories c ON c.id = t.category_id AND c.archived_at IS NULL
        ORDER BY agg.n DESC, agg.last_id DESC
        LIMIT 8`, [req.spaceId, req.userId]);
    res.json(rows.map(r => ({ ...r, amount: num(r.amount), n: Number(r.n) })));
}));

router.get('/:id', route(async (req, res) => {
    const [rows] = await db.query(`${SELECT_TX} WHERE t.id = ? AND t.space_id = ?`, [req.params.id, req.spaceId]);
    if (!rows[0]) throw new HttpError(404, "Transaksi tidak ditemukan");
    res.json(formatTx(rows[0]));
}));

router.post('/', route(async (req, res) => {
    const startDay = await spaceStartDay(db, req);
    const result = await withTransaction(async (conn) => {
        const input = await normalizeInput(conn, { spaceId: req.spaceId, walletOwnerId: req.userId }, req.body);
        return insertTransaction(conn, { spaceId: req.spaceId, userId: req.userId }, input, startDay);
    });
    res.status(201).json({ message: "Transaksi berhasil dicatat", ...result });
}));

// Simpan banyak transaksi sekaligus (Scan Nota). Semua item masuk atau tidak sama sekali.
router.post('/bulk', route(async (req, res) => {
    const { transaction_date, items } = req.body;
    const type = req.body.type === 'income' ? 'income' : 'expense';
    if (!Array.isArray(items) || items.length === 0) throw new HttpError(400, "Tidak ada item untuk disimpan");
    if (items.length > 200) throw new HttpError(400, "Maksimal 200 item sekali simpan");
    const startDay = await spaceStartDay(db, req);

    const result = await withTransaction(async (conn) => {
        let period = null;
        for (const item of items) {
            const input = await normalizeInput(conn, { spaceId: req.spaceId, walletOwnerId: req.userId }, {
                type, amount: item.amount, transaction_date, note: item.note, category_id: item.category_id,
                wallet_id: req.body.wallet_id, is_talangan: req.body.is_talangan ?? req.body.is_reimbursed,
            });
            ({ period } = await insertTransaction(conn, { spaceId: req.spaceId, userId: req.userId }, input, startDay));
        }
        return { period };
    });
    res.status(201).json({ message: `${items.length} transaksi berhasil dicatat`, count: items.length, ...result });
}));

router.put('/:id', route(async (req, res) => {
    const startDay = await spaceStartDay(db, req);
    await withTransaction(async (conn) => {
        const [oldRows] = await conn.query('SELECT * FROM transactions WHERE id = ? AND space_id = ? FOR UPDATE', [req.params.id, req.spaceId]);
        const old = oldRows[0];
        if (!old) throw new HttpError(404, "Transaksi tidak ditemukan atau bukan milik Anda");
        // Semua anggota ruang boleh mengubah; dompet tetap harus milik pencatat aslinya
        const input = await normalizeInput(conn, { spaceId: req.spaceId, walletOwnerId: old.user_id }, req.body);
        if (old.is_savings && input.type !== 'expense') throw new HttpError(400, "Transaksi tabungan harus tetap pengeluaran");

        const period = await ensurePeriodForDate(conn, req.spaceId, req.userId, input.transaction_date, startDay);
        await conn.query(`
            UPDATE transactions SET month_budget_id = ?, category_id = ?, type = ?, amount = ?, transaction_date = ?, note = ?,
                wallet_id = ?, to_wallet_id = ?
            WHERE id = ?`,
            [period.id, input.category_id, input.type, input.amount, input.transaction_date, input.note,
                input.wallet_id, input.to_wallet_id, old.id]);

        // Talangan / piutang
        const [debtRows] = await conn.query('SELECT * FROM debts WHERE source_transaction_id = ?', [old.id]);
        const debt = debtRows[0];
        if (input.is_talangan && !debt) {
            await createTalangan(conn, old.user_id, old.id, input);
        } else if (!input.is_talangan && debt) {
            await conn.query('DELETE FROM debts WHERE id = ?', [debt.id]);
            await conn.query('UPDATE transactions SET debt_id = NULL, is_reimbursed = 0 WHERE id = ?', [old.id]);
        } else if (debt) {
            const person = req.body.talangan_person !== undefined ? input.talangan_person : debt.person;
            await conn.query('UPDATE debts SET amount = ?, note = ?, debt_date = ?, person = ? WHERE id = ?',
                [input.amount, input.note, input.transaction_date, person, debt.id]);
            if (req.body.talangan_settled !== undefined) {
                await conn.query(`UPDATE debts SET settled_at = ${req.body.talangan_settled ? 'COALESCE(settled_at, NOW())' : 'NULL'} WHERE id = ?`, [debt.id]);
            }
        }

        // Transaksi yang terhubung ke tabungan: samakan riwayat & saldo target
        const [hist] = await conn.query('SELECT * FROM savings_histories WHERE transaction_id = ?', [old.id]);
        if (hist[0]) {
            const diff = input.amount - num(old.amount);
            await conn.query('UPDATE savings_histories SET amount_added = ?, note = ?, created_at = TIMESTAMP(?, TIME(created_at)) WHERE id = ?',
                [input.amount, input.note, input.transaction_date, hist[0].id]);
            if (diff !== 0) await conn.query('UPDATE savings_goals SET current_amount = current_amount + ? WHERE id = ?', [diff, hist[0].savings_goal_id]);
        }
    });
    res.json({ message: "Transaksi berhasil diperbarui" });
}));

router.delete('/:id', route(async (req, res) => {
    await withTransaction(async (conn) => {
        const [rows] = await conn.query('SELECT * FROM transactions WHERE id = ? AND space_id = ? FOR UPDATE', [req.params.id, req.spaceId]);
        if (!rows[0]) throw new HttpError(404, "Transaksi tidak ditemukan atau bukan milik Anda");
        await deleteTransaction(conn, rows[0]);
    });
    res.json({ message: "Transaksi berhasil dihapus" });
}));

module.exports = router;
module.exports.insertTransaction = insertTransaction;
module.exports.normalizeInput = normalizeInput;
module.exports.deleteTransaction = deleteTransaction;
