// Ringkasan sebuah periode (dipakai Dashboard, Budget, Transaksi, Statistik)
const { num, todayJakarta } = require('./helpers');
const { periodRange, ymKey, periodOfDate } = require('./period');

const diffDays = (a, b) => Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 86400000);

async function periodSummary(conn, spaceId, year, month, startDay, periodRow) {
    const range = periodRange(year, month, startDay);
    const today = todayJakarta();
    const cur = periodOfDate(today, startDay);
    const isCurrent = cur.year === year && cur.month === month;
    const isPast = today > range.end;
    const daysElapsed = isCurrent ? diffDays(range.start, today) + 1 : (isPast ? range.days : 0);
    const daysLeft = isCurrent ? diffDays(today, range.end) + 1 : (isPast ? 0 : range.days);

    const pid = periodRow?.id || 0;
    const maxBudget = num(periodRow?.max_budget);

    const [[t]] = await conn.query(`
        SELECT
            COALESCE(SUM(CASE WHEN type = 'income' THEN amount END), 0) AS income,
            COALESCE(SUM(CASE WHEN type = 'expense' AND is_savings = 0 THEN amount END), 0) AS expense,
            COALESCE(SUM(CASE WHEN type = 'expense' AND is_savings = 1 THEN amount END), 0) AS savings,
            COUNT(*) AS n
        FROM transactions WHERE space_id = ? AND month_budget_id = ?`, [spaceId, pid]);
    const income = num(t.income), expense = num(t.expense), savings = num(t.savings);

    const [cats] = await conn.query(`
        SELECT c.id, c.type, c.name, c.icon, c.color, c.sort_order, c.archived_at,
            COALESCE(cb.budget_amount, 0) AS budget_amount, cb.id AS budget_id,
            COALESCE(SUM(CASE WHEN tx.type = 'expense' AND tx.is_savings = 0 THEN tx.amount END), 0) AS spent,
            COALESCE(SUM(CASE WHEN tx.type = 'expense' AND tx.is_savings = 1 THEN tx.amount END), 0) AS saved,
            COALESCE(SUM(CASE WHEN tx.type = 'income' THEN tx.amount END), 0) AS income,
            COUNT(tx.id) AS tx_count
        FROM categories c
        LEFT JOIN category_budgets cb ON cb.category_id = c.id AND cb.month_budget_id = ?
        LEFT JOIN transactions tx ON tx.category_id = c.id AND tx.month_budget_id = ? AND tx.space_id = ?
        WHERE c.space_id = ?
        GROUP BY c.id, c.type, c.name, c.icon, c.color, c.sort_order, c.archived_at, cb.budget_amount, cb.id
        ORDER BY c.type DESC, c.sort_order ASC, c.id ASC`, [pid, pid, spaceId, spaceId]);

    const categories = cats
        // kategori arsip hanya tampil kalau punya aktivitas/jatah di periode ini
        .filter(c => !c.archived_at || Number(c.tx_count) > 0 || num(c.budget_amount) > 0)
        .map(c => {
            const budget = num(c.budget_amount), spent = num(c.spent), saved = num(c.saved);
            return {
                id: c.id, type: c.type, name: c.name, icon: c.icon, color: c.color, archived: !!c.archived_at,
                budget_amount: budget, spent, saved, income: num(c.income), tx_count: Number(c.tx_count),
                remaining: budget - spent - saved,
                used_pct: budget > 0 ? ((spent + saved) / budget) * 100 : null,
            };
        });

    const allocated = categories.filter(c => c.type === 'expense').reduce((a, c) => a + c.budget_amount, 0);
    const dana = maxBudget + income;
    const sisa = dana - expense;

    // Talangan (piutang dari transaksi) periode ini yang belum lunas
    const [[tal]] = await conn.query(`
        SELECT COUNT(*) AS n, COALESCE(SUM(d.amount - COALESCE(p.paid, 0)), 0) AS remaining
        FROM debts d
        JOIN transactions tx ON tx.id = d.source_transaction_id
        LEFT JOIN (SELECT debt_id, SUM(amount) AS paid FROM debt_payments GROUP BY debt_id) p ON p.debt_id = d.id
        WHERE tx.space_id = ? AND tx.month_budget_id = ? AND d.settled_at IS NULL`, [spaceId, pid]);

    return {
        period: {
            id: periodRow?.id || null, year, month, key: ymKey(year, month),
            start: range.start, end: range.end, days: range.days, start_day: startDay,
            is_current: isCurrent, is_past: isPast, days_elapsed: daysElapsed, days_left: daysLeft,
            max_budget: maxBudget,
        },
        totals: {
            income, expense, savings, tx_count: Number(t.n),
            dana, sisa, allocated,
            progress_pct: dana > 0 ? (expense / dana) * 100 : 0,
            // "Aman sampai gajian": jatah jajan per hari untuk sisa hari di periode
            per_day_left: isCurrent && daysLeft > 0 ? Math.max(sisa, 0) / daysLeft : null,
            avg_per_day: daysElapsed > 0 ? expense / daysElapsed : 0,
        },
        talangan: { open_count: Number(tal.n), open_amount: num(tal.remaining) },
        categories,
    };
}

module.exports = { periodSummary, diffDays };
