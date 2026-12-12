// Statistik periode: rapor, perbandingan dengan bulan lalu, pola hari, tren 6 bulan
const express = require('express');
const db = require('../db');
const { authSpace } = require('../lib/auth');
const { route, HttpError, num, toYmd, ymd } = require('../lib/helpers');
const { spaceStartDay, parseYm, findPeriod, periodRange, shiftMonth, ymKey, periodOfDate } = require('../lib/period');
const { periodSummary } = require('../lib/summary');
const { todayJakarta } = require('../lib/helpers');

const router = express.Router();
router.use(authSpace);

const addDays = (s, n) => {
    const d = new Date(s + 'T00:00:00');
    d.setDate(d.getDate() + n);
    return ymd(d);
};

router.get('/', route(async (req, res) => {
    const startDay = await spaceStartDay(db, req);
    const p = req.query.period ? parseYm(req.query.period) : periodOfDate(todayJakarta(), startDay);
    if (!p) throw new HttpError(400, "Periode tidak valid");
    const compare = req.query.compare === 'full' ? 'full' : 'same';

    const row = await findPeriod(db, req.spaceId, p.year, p.month);
    const summary = await periodSummary(db, req.spaceId, p.year, p.month, startDay, row);
    const pid = row?.id || 0;

    // ---- periode sebelumnya ----
    const prevYm = shiftMonth(p.year, p.month, -1);
    const prevRow = await findPeriod(db, req.spaceId, prevYm.year, prevYm.month);
    const prevRange = periodRange(prevYm.year, prevYm.month, startDay);
    const sameSpan = compare === 'same' && summary.period.is_current;
    const prevEnd = sameSpan ? addDays(prevRange.start, Math.max(summary.period.days_elapsed - 1, 0)) : prevRange.end;
    const [[prevTot]] = await db.query(`
        SELECT COALESCE(SUM(CASE WHEN type = 'expense' AND is_savings = 0 THEN amount END), 0) AS expense,
               COALESCE(SUM(CASE WHEN type = 'income' THEN amount END), 0) AS income
        FROM transactions WHERE space_id = ? AND month_budget_id = ? AND transaction_date <= ?`,
        [req.spaceId, prevRow?.id || 0, prevEnd]);
    const [prevCats] = await db.query(`
        SELECT category_id, SUM(amount) AS total FROM transactions
        WHERE space_id = ? AND month_budget_id = ? AND type = 'expense' AND is_savings = 0 AND transaction_date <= ?
        GROUP BY category_id`, [req.spaceId, prevRow?.id || 0, prevEnd]);
    const prevByCat = Object.fromEntries(prevCats.map(r => [r.category_id, num(r.total)]));

    const expense = summary.totals.expense;
    const prevExpense = num(prevTot.expense);

    // ---- harian & pola hari ----
    const [daily] = await db.query(`
        SELECT transaction_date AS d, SUM(amount) AS total FROM transactions
        WHERE space_id = ? AND month_budget_id = ? AND type = 'expense' AND is_savings = 0
        GROUP BY transaction_date ORDER BY transaction_date`, [req.spaceId, pid]);
    const dailyList = daily.map(r => ({ date: toYmd(r.d), expense: num(r.total) }));
    const highest = dailyList.reduce((best, d) => (!best || d.expense > best.expense ? d : best), null);

    // Pola per hari dalam seminggu (rata-rata 3 periode terakhir supaya stabil)
    const threeAgo = shiftMonth(p.year, p.month, -2);
    const [dow] = await db.query(`
        SELECT DAYOFWEEK(t.transaction_date) AS dow, SUM(t.amount) AS total, COUNT(DISTINCT t.transaction_date) AS days
        FROM transactions t JOIN month_budgets mb ON mb.id = t.month_budget_id
        WHERE t.space_id = ? AND t.type = 'expense' AND t.is_savings = 0
          AND (mb.year * 12 + mb.month) BETWEEN ? AND ?
        GROUP BY DAYOFWEEK(t.transaction_date)`,
        [req.spaceId, threeAgo.year * 12 + threeAgo.month, p.year * 12 + p.month]);
    // DAYOFWEEK: 1 = Minggu ... 7 = Sabtu -> 0..6 mulai Senin
    const weekday = Array.from({ length: 7 }, (_, i) => ({ day: i, total: 0, avg: 0 }));
    for (const r of dow) {
        const idx = (Number(r.dow) + 5) % 7;
        weekday[idx].total = num(r.total);
        weekday[idx].avg = Number(r.days) > 0 ? num(r.total) / Number(r.days) : 0;
    }

    // ---- tren 6 periode ----
    const sixAgo = shiftMonth(p.year, p.month, -5);
    const [trendRows] = await db.query(`
        SELECT mb.year, mb.month, t.category_id, t.type, SUM(t.amount) AS total
        FROM transactions t JOIN month_budgets mb ON mb.id = t.month_budget_id
        WHERE t.space_id = ? AND t.type IN ('expense', 'income') AND t.is_savings = 0
          AND (mb.year * 12 + mb.month) BETWEEN ? AND ?
        GROUP BY mb.year, mb.month, t.category_id, t.type`,
        [req.spaceId, sixAgo.year * 12 + sixAgo.month, p.year * 12 + p.month]);
    const trend = [];
    for (let i = 5; i >= 0; i--) {
        const m = shiftMonth(p.year, p.month, -i);
        trend.push({ key: ymKey(m.year, m.month), year: m.year, month: m.month, expense: 0, income: 0, by_category: {} });
    }
    for (const r of trendRows) {
        const item = trend.find(x => x.year === r.year && x.month === r.month);
        if (!item) continue;
        if (r.type === 'expense') {
            item.expense += num(r.total);
            item.by_category[r.category_id] = num(r.total);
        } else {
            item.income += num(r.total);
        }
    }

    const isCurrent = summary.period.is_current;
    const estimateEnd = isCurrent ? summary.totals.avg_per_day * summary.period.days : expense;

    res.json({
        ...summary,
        compare: {
            mode: sameSpan ? 'same' : 'full',
            key: ymKey(prevYm.year, prevYm.month),
            range: { start: prevRange.start, end: prevEnd },
            expense: prevExpense,
            income: num(prevTot.income),
            change_pct: prevExpense > 0 ? ((expense - prevExpense) / prevExpense) * 100 : null,
            by_category: prevByCat,
        },
        estimate_end: estimateEnd,
        highest_day: highest,
        daily: dailyList,
        weekday,
        trend,
    });
}));

module.exports = router;
