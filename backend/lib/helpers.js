// Helper umum backend
const db = require('../db');

// Tanggal hari ini (YYYY-MM-DD) dalam zona waktu WIB, bukan UTC,
// agar transaksi yang dibuat jam 00:00-07:00 tidak tercatat di hari/bulan sebelumnya.
const todayJakarta = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });

const isValidDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(new Date(s + 'T00:00:00Z').getTime());

// Angka dari DB (DECIMAL datang sebagai string)
const num = (v) => {
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : 0;
};

// Bungkus handler async: error tak terduga -> 500 dengan pesan yang seragam
const handle = (fn) => async (req, res, next) => {
    try {
        await fn(req, res, next);
    } catch (err) {
        console.error(`[${req.method} ${req.originalUrl}]`, err);
        if (!res.headersSent) res.status(500).json({ message: 'Terjadi kesalahan di server', error: err.message });
    }
};

class HttpError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

// Seperti handle, tapi HttpError dikirim sebagai status & pesannya sendiri
const route = (fn) => handle(async (req, res, next) => {
    try {
        await fn(req, res, next);
    } catch (err) {
        if (err instanceof HttpError) return res.status(err.status).json({ message: err.message });
        throw err;
    }
});

// Jalankan fn di dalam satu DB transaction
const withTransaction = async (fn) => {
    const conn = await db.getConnection();
    try {
        await conn.beginTransaction();
        const result = await fn(conn);
        await conn.commit();
        return result;
    } catch (err) {
        await conn.rollback().catch(() => {});
        throw err;
    } finally {
        conn.release();
    }
};

// Kembalikan saldo tabungan & hapus riwayat yang terhubung ke transaksi-transaksi ini
// (dipanggil sebelum transaksi dihapus)
const revertSavingsForTransactions = async (conn, transactionIds) => {
    if (!transactionIds || transactionIds.length === 0) return;
    const [histories] = await conn.query('SELECT * FROM savings_histories WHERE transaction_id IN (?)', [transactionIds]);
    for (const h of histories) {
        await conn.query('UPDATE savings_goals SET current_amount = current_amount - ? WHERE id = ?', [num(h.amount_added), h.savings_goal_id]);
    }
    await conn.query('DELETE FROM savings_histories WHERE transaction_id IN (?)', [transactionIds]);
};

const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// DATE dari mysql2 datang sebagai objek Date lokal -> "YYYY-MM-DD"
const toYmd = (v) => {
    if (!v) return null;
    if (typeof v === 'string') return v.slice(0, 10);
    return ymd(v);
};

module.exports = { todayJakarta, isValidDate, num, handle, route, HttpError, withTransaction, revertSavingsForTransactions, ymd, toYmd };
