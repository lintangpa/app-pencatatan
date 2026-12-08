// Utang & piutang (termasuk talangan = piutang yang berasal dari transaksi pengeluaran)
const express = require('express');
const db = require('../db');
const { authenticate, withSpace } = require('../lib/auth');
const { route, HttpError, withTransaction, num, isValidDate, todayJakarta, toYmd } = require('../lib/helpers');
const { parseYm, ymKey } = require('../lib/period');

const router = express.Router();
router.use(authenticate);

const SELECT_DEBTS = `
    SELECT d.*, COALESCE(p.paid, 0) AS paid, COALESCE(p.n, 0) AS payment_count,
        w.name AS wallet_name,
        t.transaction_date AS tx_date, t.note AS tx_note, c.name AS category_name, c.icon AS category_icon, c.color AS category_color,
        mb.year AS period_year, mb.month AS period_month
    FROM debts d
    LEFT JOIN (SELECT debt_id, SUM(amount) AS paid, COUNT(*) AS n FROM debt_payments GROUP BY debt_id) p ON p.debt_id = d.id
    LEFT JOIN wallets w ON w.id = d.wallet_id
    LEFT JOIN transactions t ON t.id = d.source_transaction_id
    LEFT JOIN categories c ON c.id = t.category_id
    LEFT JOIN month_budgets mb ON mb.id = t.month_budget_id`;

const format = (d) => {
    const amount = num(d.amount), paid = num(d.paid);
    return {
        id: d.id, direction: d.direction, person: d.person, amount, paid,
        remaining: d.settled_at ? 0 : Math.max(amount - paid, 0),
        note: d.note, debt_date: toYmd(d.debt_date), due_date: toYmd(d.due_date),
        wallet_id: d.wallet_id, wallet_name: d.wallet_name,
        settled: !!d.settled_at, settled_at: d.settled_at, payment_count: Number(d.payment_count),
        is_talangan: !!d.source_transaction_id, source_transaction_id: d.source_transaction_id,
        category_name: d.category_name, category_icon: d.category_icon, category_color: d.category_color,
        period: d.period_year ? ymKey(d.period_year, d.period_month) : null,
        overdue: !d.settled_at && d.due_date && toYmd(d.due_date) < todayJakarta(),
        created_at: d.created_at,
    };
};

const ownedDebt = async (conn, userId, id) => {
    const [rows] = await conn.query(`${SELECT_DEBTS} WHERE d.id = ? AND d.user_id = ?`, [id, userId]);
    if (!rows[0]) throw new HttpError(404, "Data utang/piutang tidak ditemukan");
    return rows[0];
};

const checkWallet = async (conn, userId, walletId) => {
    if (!walletId) return null;
    const [w] = await conn.query('SELECT id FROM wallets WHERE id = ? AND user_id = ?', [walletId, userId]);
    if (!w[0]) throw new HttpError(404, "Dompet tidak ditemukan");
    return w[0].id;
};

// Lunas otomatis kalau total pelunasan sudah menutup nominal
const recomputeSettled = async (conn, debtId) => {
    const [[r]] = await conn.query(`
        SELECT d.amount, COALESCE(SUM(p.amount), 0) AS paid FROM debts d
        LEFT JOIN debt_payments p ON p.debt_id = d.id WHERE d.id = ? GROUP BY d.id, d.amount`, [debtId]);
    if (!r) return;
    if (num(r.paid) >= num(r.amount)) await conn.query('UPDATE debts SET settled_at = COALESCE(settled_at, NOW()) WHERE id = ?', [debtId]);
    else await conn.query('UPDATE debts SET settled_at = NULL WHERE id = ?', [debtId]);
};

router.get('/', route(async (req, res) => {
    const where = ['d.user_id = ?'];
    const params = [req.userId];
    if (['piutang', 'utang'].includes(req.query.direction)) { where.push('d.direction = ?'); params.push(req.query.direction); }
    if (req.query.status === 'open') where.push('d.settled_at IS NULL');
    if (req.query.status === 'settled') where.push('d.settled_at IS NOT NULL');
    if (req.query.talangan === '1') where.push('d.source_transaction_id IS NOT NULL');
    if (req.query.talangan === '0') where.push('d.source_transaction_id IS NULL');
    const [rows] = await db.query(`${SELECT_DEBTS} WHERE ${where.join(' AND ')}
        ORDER BY (d.settled_at IS NULL) DESC, COALESCE(d.due_date, '9999-12-31') ASC, d.debt_date DESC, d.id DESC`, params);
    res.json(rows.map(format));
}));

router.get('/summary', route(async (req, res) => {
    const [rows] = await db.query(`
        SELECT d.direction, (d.source_transaction_id IS NOT NULL) AS talangan,
            COUNT(*) AS n, SUM(GREATEST(d.amount - COALESCE(p.paid, 0), 0)) AS remaining
        FROM debts d LEFT JOIN (SELECT debt_id, SUM(amount) AS paid FROM debt_payments GROUP BY debt_id) p ON p.debt_id = d.id
        WHERE d.user_id = ? AND d.settled_at IS NULL GROUP BY d.direction, talangan`, [req.userId]);
    const out = { piutang: 0, piutang_count: 0, utang: 0, utang_count: 0, talangan: 0, talangan_count: 0 };
    for (const r of rows) {
        out[r.direction] += num(r.remaining);
        out[`${r.direction}_count`] += Number(r.n);
        if (Number(r.talangan)) { out.talangan += num(r.remaining); out.talangan_count += Number(r.n); }
    }
    res.json(out);
}));

router.post('/', route(async (req, res) => {
    const direction = req.body.direction === 'utang' ? 'utang' : 'piutang';
    const amount = Number(req.body.amount);
    if (!(amount > 0)) throw new HttpError(400, "Nominal harus lebih dari 0");
    const person = String(req.body.person || '').trim().slice(0, 191);
    if (!person) throw new HttpError(400, direction === 'utang' ? "Isi nama pemberi pinjaman" : "Isi nama peminjam");
    const walletId = await checkWallet(db, req.userId, req.body.wallet_id);
    const [r] = await db.query(`
        INSERT INTO debts (user_id, direction, person, amount, note, debt_date, due_date, wallet_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [req.userId, direction, person, amount, req.body.note || null,
            isValidDate(req.body.debt_date) ? req.body.debt_date : todayJakarta(),
            isValidDate(req.body.due_date) ? req.body.due_date : null, walletId]);
    res.status(201).json({ message: direction === 'utang' ? "Utang dicatat" : "Piutang dicatat", id: r.insertId });
}));

router.put('/:id', route(async (req, res) => {
    const d = await ownedDebt(db, req.userId, req.params.id);
    const person = req.body.person !== undefined ? String(req.body.person || '').trim().slice(0, 191) || null : d.person;
    const due = req.body.due_date !== undefined ? (isValidDate(req.body.due_date) ? req.body.due_date : null) : d.due_date;
    const note = req.body.note !== undefined ? req.body.note || null : d.note;
    if (d.source_transaction_id) {
        // Talangan: nominal & tanggal mengikuti transaksinya
        await db.query('UPDATE debts SET person = ?, due_date = ?, note = ? WHERE id = ?', [person, due, note, d.id]);
    } else {
        const amount = req.body.amount !== undefined ? Number(req.body.amount) : num(d.amount);
        if (!(amount > 0)) throw new HttpError(400, "Nominal harus lebih dari 0");
        if (!person) throw new HttpError(400, "Nama wajib diisi");
        const walletId = req.body.wallet_id !== undefined ? await checkWallet(db, req.userId, req.body.wallet_id) : d.wallet_id;
        await withTransaction(async (conn) => {
            await conn.query('UPDATE debts SET person = ?, amount = ?, due_date = ?, note = ?, debt_date = ?, wallet_id = ? WHERE id = ?',
                [person, amount, due, note, isValidDate(req.body.debt_date) ? req.body.debt_date : d.debt_date, walletId, d.id]);
            await recomputeSettled(conn, d.id);
        });
    }
    res.json({ message: "Data diperbarui" });
}));

router.delete('/:id', route(async (req, res) => {
    const d = await ownedDebt(db, req.userId, req.params.id);
    await withTransaction(async (conn) => {
        if (d.source_transaction_id) {
            // transaksinya tetap ada, hanya status talangannya yang dilepas
            await conn.query('UPDATE transactions SET debt_id = NULL, is_reimbursed = 0 WHERE id = ? AND user_id = ?', [d.source_transaction_id, req.userId]);
        }
        await conn.query('DELETE FROM debts WHERE id = ?', [d.id]);
    });
    res.json({ message: d.source_transaction_id ? "Status talangan dilepas dari transaksi" : "Data dihapus" });
}));

router.get('/:id/payments', route(async (req, res) => {
    const d = await ownedDebt(db, req.userId, req.params.id);
    const [rows] = await db.query(`
        SELECT p.*, w.name AS wallet_name FROM debt_payments p LEFT JOIN wallets w ON w.id = p.wallet_id
        WHERE p.debt_id = ? ORDER BY p.pay_date DESC, p.id DESC`, [d.id]);
    res.json(rows.map(p => ({ ...p, amount: num(p.amount), pay_date: toYmd(p.pay_date) })));
}));

router.post('/:id/payments', route(async (req, res) => {
    const d = await ownedDebt(db, req.userId, req.params.id);
    const amount = Number(req.body.amount);
    if (!(amount > 0)) throw new HttpError(400, "Nominal pelunasan harus lebih dari 0");
    const walletId = await checkWallet(db, req.userId, req.body.wallet_id);
    await withTransaction(async (conn) => {
        await conn.query('INSERT INTO debt_payments (debt_id, amount, pay_date, wallet_id, note) VALUES (?, ?, ?, ?, ?)',
            [d.id, amount, isValidDate(req.body.pay_date) ? req.body.pay_date : todayJakarta(), walletId, req.body.note || null]);
        await recomputeSettled(conn, d.id);
    });
    const updated = format(await ownedDebt(db, req.userId, d.id));
    res.status(201).json({ message: updated.settled ? "Lunas! 🎉" : "Pelunasan dicatat", debt: updated });
}));

router.delete('/payments/:pid', route(async (req, res) => {
    const [rows] = await db.query(`
        SELECT p.* FROM debt_payments p JOIN debts d ON d.id = p.debt_id WHERE p.id = ? AND d.user_id = ?`, [req.params.pid, req.userId]);
    if (!rows[0]) throw new HttpError(404, "Pelunasan tidak ditemukan");
    await withTransaction(async (conn) => {
        await conn.query('DELETE FROM debt_payments WHERE id = ?', [rows[0].id]);
        await recomputeSettled(conn, rows[0].debt_id);
    });
    res.json({ message: "Pelunasan dihapus" });
}));

// Tandai lunas: sisa nominal dicatat sebagai satu pelunasan
router.post('/:id/settle', route(async (req, res) => {
    const d = format(await ownedDebt(db, req.userId, req.params.id));
    const walletId = await checkWallet(db, req.userId, req.body.wallet_id);
    await withTransaction(async (conn) => {
        if (d.remaining > 0) {
            await conn.query('INSERT INTO debt_payments (debt_id, amount, pay_date, wallet_id, note) VALUES (?, ?, ?, ?, ?)',
                [d.id, d.remaining, isValidDate(req.body.pay_date) ? req.body.pay_date : todayJakarta(), walletId, 'Pelunasan']);
        }
        await conn.query('UPDATE debts SET settled_at = COALESCE(settled_at, NOW()) WHERE id = ?', [d.id]);
    });
    res.json({ message: "Ditandai lunas" });
}));

router.post('/:id/reopen', route(async (req, res) => {
    const d = await ownedDebt(db, req.userId, req.params.id);
    await withTransaction(async (conn) => {
        // hapus pelunasan otomatis terakhir supaya statusnya benar-benar belum lunas
        await conn.query("DELETE FROM debt_payments WHERE debt_id = ? AND note = 'Pelunasan'", [d.id]);
        await conn.query('UPDATE debts SET settled_at = NULL WHERE id = ?', [d.id]);
    });
    res.json({ message: "Ditandai belum lunas" });
}));

// Tandai lunas semua talangan di satu periode (pengganti tombol "Tandai Lunas" v1)
router.post('/settle-talangan', withSpace, route(async (req, res) => {
    const p = parseYm(req.body.period);
    if (!p) throw new HttpError(400, "Periode tidak valid");
    const count = await withTransaction(async (conn) => {
        const [rows] = await conn.query(`${SELECT_DEBTS}
            WHERE t.space_id = ? AND d.settled_at IS NULL AND d.source_transaction_id IS NOT NULL AND mb.year = ? AND mb.month = ?`,
            [req.spaceId, p.year, p.month]);
        for (const r of rows.map(format)) {
            if (r.remaining > 0) {
                await conn.query('INSERT INTO debt_payments (debt_id, amount, pay_date, note) VALUES (?, ?, ?, ?)', [r.id, r.remaining, todayJakarta(), 'Pelunasan']);
            }
            await conn.query('UPDATE debts SET settled_at = NOW() WHERE id = ?', [r.id]);
        }
        return rows.length;
    });
    res.json({ message: count ? `${count} talangan ditandai lunas` : "Tidak ada talangan yang belum lunas", count });
}));

module.exports = router;
