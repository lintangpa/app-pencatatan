// Tagihan rutin: pengingat + catat 1 ketuk saat dibayar (tanpa cron)
const express = require('express');
const db = require('../db');
const { authSpace } = require('../lib/auth');
const { route, HttpError, withTransaction, num, isValidDate, todayJakarta, toYmd, ymd } = require('../lib/helpers');
const { spaceStartDay, parseYm } = require('../lib/period');
const { insertTransaction, normalizeInput } = require('./transactions');

const router = express.Router();
router.use(authSpace);

const lastDay = (y, m) => new Date(y, m, 0).getDate();
const pad = (n) => String(n).padStart(2, '0');

// Siklus: bulanan "YYYY-MM", tahunan "YYYY"
const cycleOf = (bill, y, m) => (bill.frequency === 'yearly' ? String(y) : `${y}-${pad(m)}`);
const dueDate = (bill, y, m) => {
    const month = bill.frequency === 'yearly' ? bill.month_of_year : m;
    return `${y}-${pad(month)}-${pad(Math.min(bill.day_of_month, lastDay(y, month)))}`;
};
const nextCycle = (bill, cycle) => {
    if (bill.frequency === 'yearly') return { y: Number(cycle) + 1, m: bill.month_of_year };
    const [y, m] = cycle.split('-').map(Number);
    return m === 12 ? { y: y + 1, m: 1 } : { y, m: m + 1 };
};
const firstCycle = (bill) => {
    const start = toYmd(bill.start_date);
    const [y, m] = start.split('-').map(Number);
    if (bill.frequency === 'yearly') {
        return dueDate(bill, y, bill.month_of_year) >= start ? { y, m: bill.month_of_year } : { y: y + 1, m: bill.month_of_year };
    }
    return dueDate(bill, y, m) >= start ? { y, m } : (m === 12 ? { y: y + 1, m: 1 } : { y, m: m + 1 });
};
// Siklus belum dibayar yang paling awal
const nextUnpaid = (bill) => (bill.last_paid_cycle ? nextCycle(bill, bill.last_paid_cycle) : firstCycle(bill));

const describe = (bill, today) => {
    const nu = nextUnpaid(bill);
    const due = dueDate(bill, nu.y, nu.m);
    const daysTo = Math.round((new Date(due + 'T00:00:00Z') - new Date(today + 'T00:00:00Z')) / 86400000);
    let status = 'upcoming';
    if (daysTo < 0) status = 'overdue';
    else if (daysTo === 0) status = 'today';
    else if (daysTo <= 3) status = 'soon';
    return {
        id: bill.id, name: bill.name, amount: num(bill.amount), note: bill.note,
        category_id: bill.category_id, category_name: bill.category_name, category_icon: bill.category_icon, category_color: bill.category_color,
        wallet_id: bill.wallet_id, wallet_name: bill.wallet_name,
        frequency: bill.frequency, day_of_month: bill.day_of_month, month_of_year: bill.month_of_year,
        start_date: toYmd(bill.start_date), active: !!bill.active,
        last_paid_cycle: bill.last_paid_cycle, last_paid_on: toYmd(bill.last_paid_on),
        next_due: due, next_cycle: cycleOf(bill, nu.y, nu.m), days_to_due: daysTo, status,
        monthly_estimate: bill.frequency === 'yearly' ? num(bill.amount) / 12 : num(bill.amount),
    };
};

const SELECT_BILLS = `
    SELECT b.*, c.name AS category_name, c.icon AS category_icon, c.color AS category_color, w.name AS wallet_name
    FROM bills b LEFT JOIN categories c ON c.id = b.category_id LEFT JOIN wallets w ON w.id = b.wallet_id`;

const ownedBill = async (conn, spaceId, id) => {
    const [rows] = await conn.query(`${SELECT_BILLS} WHERE b.id = ? AND b.space_id = ?`, [id, spaceId]);
    if (!rows[0]) throw new HttpError(404, "Tagihan tidak ditemukan");
    return rows[0];
};

async function normalize(req, body) {
    const name = String(body.name || '').trim().slice(0, 191);
    if (!name) throw new HttpError(400, "Nama tagihan wajib diisi");
    const amount = Number(body.amount);
    if (!(amount > 0)) throw new HttpError(400, "Nominal tagihan harus lebih dari 0");
    const frequency = body.frequency === 'yearly' ? 'yearly' : 'monthly';
    const day = parseInt(body.day_of_month, 10);
    if (!(day >= 1 && day <= 31)) throw new HttpError(400, "Tanggal jatuh tempo tidak valid");
    const moy = frequency === 'yearly' ? parseInt(body.month_of_year, 10) : null;
    if (frequency === 'yearly' && !(moy >= 1 && moy <= 12)) throw new HttpError(400, "Bulan jatuh tempo tidak valid");
    let categoryId = null;
    if (body.category_id) {
        const [c] = await db.query("SELECT id FROM categories WHERE id = ? AND space_id = ? AND type = 'expense'", [body.category_id, req.spaceId]);
        if (!c[0]) throw new HttpError(404, "Kategori tidak ditemukan");
        categoryId = c[0].id;
    }
    let walletId = null;
    if (body.wallet_id) {
        const [w] = await db.query('SELECT id FROM wallets WHERE id = ? AND user_id = ?', [body.wallet_id, req.userId]);
        if (!w[0]) throw new HttpError(404, "Dompet tidak ditemukan");
        walletId = w[0].id;
    }
    return {
        name, amount, frequency, day_of_month: day, month_of_year: moy, category_id: categoryId, wallet_id: walletId,
        start_date: isValidDate(body.start_date) ? body.start_date : todayJakarta(),
        active: body.active === undefined ? 1 : (body.active ? 1 : 0),
        note: body.note ? String(body.note).slice(0, 1000) : null,
    };
}

// Daftar tagihan + kejadian di bulan kalender tertentu (untuk tampilan kalender)
router.get('/', route(async (req, res) => {
    const today = todayJakarta();
    const cal = parseYm(req.query.month) || { year: +today.slice(0, 4), month: +today.slice(5, 7) };
    const [rows] = await db.query(`${SELECT_BILLS} WHERE b.space_id = ? ORDER BY b.active DESC, b.day_of_month ASC, b.id ASC`, [req.spaceId]);
    const bills = rows.map(b => {
        const d = describe(b, today);
        const occurs = b.active && (b.frequency === 'monthly' || b.month_of_year === cal.month);
        const due = occurs ? dueDate(b, cal.year, cal.month) : null;
        const cycle = cycleOf(b, cal.year, cal.month);
        const startOk = due && due >= toYmd(b.start_date);
        d.calendar = startOk ? { date: due, paid: !!b.last_paid_cycle && cycle <= b.last_paid_cycle } : null;
        return d;
    });
    const active = bills.filter(b => b.active);
    res.json({
        month: `${cal.year}-${pad(cal.month)}`,
        monthly_estimate: active.reduce((a, b) => a + b.monthly_estimate, 0),
        bills,
    });
}));

router.post('/', route(async (req, res) => {
    const b = await normalize(req, req.body);
    const [r] = await db.query(`
        INSERT INTO bills (user_id, space_id, name, amount, category_id, wallet_id, frequency, day_of_month, month_of_year, start_date, active, note)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [req.userId, req.spaceId, b.name, b.amount, b.category_id, b.wallet_id, b.frequency, b.day_of_month, b.month_of_year, b.start_date, b.active, b.note]);
    res.status(201).json({ message: "Tagihan ditambahkan", id: r.insertId });
}));

router.put('/:id', route(async (req, res) => {
    await ownedBill(db, req.spaceId, req.params.id);
    const b = await normalize(req, req.body);
    await db.query(`
        UPDATE bills SET name = ?, amount = ?, category_id = ?, wallet_id = ?, frequency = ?, day_of_month = ?, month_of_year = ?,
            start_date = ?, active = ?, note = ? WHERE id = ? AND space_id = ?`,
        [b.name, b.amount, b.category_id, b.wallet_id, b.frequency, b.day_of_month, b.month_of_year, b.start_date, b.active, b.note, req.params.id, req.spaceId]);
    res.json({ message: "Tagihan diperbarui" });
}));

router.delete('/:id', route(async (req, res) => {
    const [r] = await db.query('DELETE FROM bills WHERE id = ? AND space_id = ?', [req.params.id, req.spaceId]);
    if (r.affectedRows === 0) throw new HttpError(404, "Tagihan tidak ditemukan");
    res.json({ message: "Tagihan dihapus" });
}));

// "Sudah bayar": catat pengeluaran untuk siklus berikutnya yang belum dibayar
router.post('/:id/pay', route(async (req, res) => {
    const startDay = await spaceStartDay(db, req);
    const result = await withTransaction(async (conn) => {
        const bill = await ownedBill(conn, req.spaceId, req.params.id);
        const categoryId = req.body.category_id || bill.category_id;
        if (!categoryId) throw new HttpError(400, "Pilih kategori untuk tagihan ini dulu");
        const date = isValidDate(req.body.date) ? req.body.date : todayJakarta();
        // Dompet tagihan hanya dipakai bila milik yang membayar (anggota lain memilih dompetnya sendiri)
        let walletId = req.body.wallet_id !== undefined ? req.body.wallet_id : bill.wallet_id;
        if (req.body.wallet_id === undefined && walletId) {
            const [own] = await conn.query('SELECT id FROM wallets WHERE id = ? AND user_id = ?', [walletId, req.userId]);
            if (!own[0]) walletId = null;
        }
        const input = await normalizeInput(conn, { spaceId: req.spaceId, walletOwnerId: req.userId }, {
            type: 'expense', amount: req.body.amount || bill.amount, transaction_date: date,
            note: req.body.note || bill.name, category_id: categoryId, wallet_id: walletId,
        });
        const tx = await insertTransaction(conn, { spaceId: req.spaceId, userId: req.userId }, input, startDay);
        const nu = nextUnpaid(bill);
        await conn.query('UPDATE bills SET last_paid_cycle = ?, last_paid_on = ? WHERE id = ?', [cycleOf(bill, nu.y, nu.m), date, bill.id]);
        return { transaction_id: tx.id, period: tx.period };
    });
    res.status(201).json({ message: "Tagihan dicatat sudah dibayar", ...result });
}));

// Tandai siklus berikutnya selesai tanpa mencatat transaksi (mis. sudah dicatat manual)
router.post('/:id/skip', route(async (req, res) => {
    const bill = await ownedBill(db, req.spaceId, req.params.id);
    const nu = nextUnpaid(bill);
    await db.query('UPDATE bills SET last_paid_cycle = ? WHERE id = ?', [cycleOf(bill, nu.y, nu.m), bill.id]);
    res.json({ message: "Siklus tagihan ditandai selesai" });
}));

module.exports = router;
