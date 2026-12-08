// Periode budget.
// User bisa memulai periode di tanggal tertentu (mis. tanggal gajian 25). Mulai tanggal itu,
// transaksi masuk ke periode BULAN BERIKUTNYA (25 Nov s/d 24 Des = periode Desember).
// Logika ini sama dengan activePeriodMonth() di frontend/src/lib/utils.js.
const db = require('../db');
const { ymd } = require('./helpers');

const normalizeStartDay = (v) => {
    const n = parseInt(v, 10);
    return n >= 2 && n <= 28 ? n : 1;
};

const getStartDay = async (conn, userId) => {
    const [rows] = await conn.query('SELECT period_start_day FROM users WHERE id = ?', [userId]);
    return normalizeStartDay(rows[0]?.period_start_day);
};

// "YYYY-MM-DD" -> { year, month } periode
const periodOfDate = (dateStr, startDay) => {
    const [y, m, d] = String(dateStr).slice(0, 10).split('-').map(Number);
    const dt = new Date(y, m - 1, 1);
    if (startDay > 1 && d >= startDay) dt.setMonth(dt.getMonth() + 1);
    return { year: dt.getFullYear(), month: dt.getMonth() + 1 };
};

// Rentang tanggal periode { start, end, days } ("YYYY-MM-DD")
const periodRange = (year, month, startDay) => {
    if (startDay <= 1) {
        const start = new Date(year, month - 1, 1);
        const end = new Date(year, month, 0);
        return { start: ymd(start), end: ymd(end), days: end.getDate() };
    }
    const start = new Date(year, month - 2, startDay);
    const end = new Date(year, month - 1, startDay - 1);
    const days = Math.round((end - start) / 86400000) + 1;
    return { start: ymd(start), end: ymd(end), days };
};

const shiftMonth = (year, month, delta) => {
    const d = new Date(year, month - 1 + delta, 1);
    return { year: d.getFullYear(), month: d.getMonth() + 1 };
};

const parseYm = (ym) => {
    const m = /^(\d{4})-(\d{1,2})$/.exec(String(ym || ''));
    if (!m) return null;
    const year = +m[1], month = +m[2];
    if (month < 1 || month > 12) return null;
    return { year, month };
};

const ymKey = (year, month) => `${year}-${String(month).padStart(2, '0')}`;

// Ambil periode; buat bila belum ada. Mengembalikan baris month_budgets.
const ensurePeriod = async (conn, userId, year, month) => {
    await conn.query('INSERT IGNORE INTO month_budgets (user_id, month, year, max_budget) VALUES (?, ?, ?, 0)', [userId, month, year]);
    const [rows] = await conn.query('SELECT * FROM month_budgets WHERE user_id = ? AND month = ? AND year = ?', [userId, month, year]);
    return rows[0];
};

const findPeriod = async (conn, userId, year, month) => {
    const [rows] = await conn.query('SELECT * FROM month_budgets WHERE user_id = ? AND month = ? AND year = ?', [userId, month, year]);
    return rows[0] || null;
};

// Periode untuk sebuah tanggal transaksi (dibuat bila belum ada)
const ensurePeriodForDate = async (conn, userId, dateStr, startDay) => {
    const sd = startDay ?? await getStartDay(conn, userId);
    const { year, month } = periodOfDate(dateStr, sd);
    return ensurePeriod(conn, userId, year, month);
};

module.exports = { normalizeStartDay, getStartDay, periodOfDate, periodRange, shiftMonth, parseYm, ymKey, ensurePeriod, findPeriod, ensurePeriodForDate, db };
