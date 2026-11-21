// Seeder data contoh untuk pengembangan lokal.
// Membuat user "tes" (password "tes") beserta budget 3 bulan, kategori, transaksi,
// reimburse, tabungan, dan catatan. Data lama milik user "tes" dihapus dulu, jadi aman dijalankan ulang.
//
//   cd backend && npm run seed
//
// JANGAN dijalankan di database production.
require('dotenv').config();
const bcrypt = require('bcryptjs');
const db = require('./db');

const USERNAME = 'tes';
const PASSWORD = 'tes';

const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// Kategori & pola pengeluaran per bulan
const CATEGORIES = [
    { name: 'Makan', budget: 1500000, items: [['Makan siang', 25000, 45000], ['Kopi', 18000, 35000], ['Sarapan', 12000, 25000], ['Makan malam', 30000, 60000]], perMonth: 22 },
    { name: 'Transportasi', budget: 600000, items: [['Bensin', 40000, 80000], ['Parkir', 3000, 10000], ['Ojol', 15000, 40000]], perMonth: 10 },
    { name: 'Uang Belanja', budget: 1200000, items: [['Belanja Indomaret', 50000, 150000], ['Sayur & buah', 30000, 80000], ['Sabun & sampo', 25000, 60000]], perMonth: 7 },
    { name: 'Tagihan', budget: 900000, items: [['Listrik', 250000, 350000], ['Internet', 330000, 330000], ['Pulsa', 50000, 100000]], perMonth: 3 },
    { name: 'Hiburan', budget: 400000, items: [['Nonton bioskop', 50000, 100000], ['Langganan streaming', 54000, 54000], ['Jajan', 15000, 40000]], perMonth: 4 },
];

// Random yang bisa diulang (hasil seeder sama setiap dijalankan)
let seed = 20261121;
const rand = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const between = (min, max) => Math.round((min + rand() * (max - min)) / 500) * 500;

async function main() {
    const conn = await db.getConnection();
    try {
        await conn.beginTransaction();

        // 1. reset user tes
        const [existing] = await conn.query('SELECT id FROM users WHERE username = ?', [USERNAME]);
        if (existing.length > 0) {
            const uid = existing[0].id;
            // savings_histories ikut terhapus lewat CASCADE dari savings_goals; transaksi lewat CASCADE dari users
            await conn.query('DELETE FROM notes WHERE user_id = ?', [uid]);
            await conn.query('DELETE FROM users WHERE id = ?', [uid]);
        }
        const hash = await bcrypt.hash(PASSWORD, 10);
        const [userRes] = await conn.query('INSERT INTO users (username, password) VALUES (?, ?)', [USERNAME, hash]);
        const userId = userRes.insertId;

        // 2. tabungan
        const goals = [
            { name: 'Dana Darurat', target: 10000000, deadline: null },
            { name: 'Liburan ke Bali', target: 5000000, deadline: '2027-06-30' },
            { name: 'Laptop Baru', target: 12000000, deadline: '2027-03-31' },
        ];
        const goalIds = {};
        for (const g of goals) {
            const [r] = await conn.query('INSERT INTO savings_goals (user_id, name, target_amount, deadline) VALUES (?, ?, ?, ?)', [userId, g.name, g.target, g.deadline]);
            goalIds[g.name] = r.insertId;
        }
        const addSaving = async (goal, amount, note, date, transactionId = null) => {
            await conn.query(
                "INSERT INTO savings_histories (savings_goal_id, amount_added, type, note, transaction_id, created_at) VALUES (?, ?, ?, ?, ?, TIMESTAMP(?, '10:00:00'))",
                [goalIds[goal], amount, amount >= 0 ? 'nabung' : 'tarik', note, transactionId, date]
            );
            await conn.query('UPDATE savings_goals SET current_amount = current_amount + ? WHERE id = ?', [amount, goalIds[goal]]);
        };

        // 3. budget 3 bulan terakhir (2 bulan lalu, bulan lalu, bulan ini)
        const today = new Date();
        for (let offset = -2; offset <= 0; offset++) {
            const first = new Date(today.getFullYear(), today.getMonth() + offset, 1);
            const month = first.getMonth() + 1;
            const year = first.getFullYear();
            const lastDay = offset === 0 ? today.getDate() : new Date(year, month, 0).getDate();
            const scale = offset === 0 ? lastDay / new Date(year, month, 0).getDate() : 1;

            const savingsBudget = 1000000;
            const maxBudget = CATEGORIES.reduce((a, c) => a + c.budget, 0) + savingsBudget;
            const [mRes] = await conn.query('INSERT INTO month_budgets (user_id, month, year, max_budget) VALUES (?, ?, ?, ?)', [userId, month, year, maxBudget]);
            const monthId = mRes.insertId;

            const addTx = async (catId, type, amount, day, note, opts = {}) => {
                const [t] = await conn.query(
                    `INSERT INTO transactions (user_id, month_budget_id, category_budget_id, type, amount, transaction_date, note, is_reimbursed, reimburse_paid_at, is_savings)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                    [userId, monthId, catId, type, amount, ymd(new Date(year, month - 1, day)), note,
                        opts.reimburse ? 1 : 0, opts.paidAt || null, opts.savings ? 1 : 0]
                );
                return t.insertId;
            };

            // kategori + pengeluaran acak
            for (const c of CATEGORIES) {
                const [cRes] = await conn.query('INSERT INTO category_budgets (month_budget_id, name, budget_amount) VALUES (?, ?, ?)', [monthId, c.name, c.budget]);
                const count = Math.max(1, Math.round(c.perMonth * scale));
                for (let i = 0; i < count; i++) {
                    const [label, min, max] = c.items[Math.floor(rand() * c.items.length)];
                    const day = 1 + Math.floor(rand() * lastDay);
                    await addTx(cRes.insertId, 'expense', between(min, max), day, label);
                }
                // reimburse kantor di kategori Makan
                if (c.name === 'Makan') {
                    const paid = offset < 0; // bulan-bulan lalu sudah lunas, bulan ini masih perlu dibayar
                    await addTx(cRes.insertId, 'expense', 185000, Math.min(8, lastDay), 'Makan dengan klien', {
                        reimburse: true,
                        paidAt: paid ? `${ymd(new Date(year, month, 5))} 09:00:00` : null,
                    });
                    if (lastDay >= 15) {
                        await addTx(cRes.insertId, 'expense', 96000, 15, 'Konsumsi rapat', { reimburse: true, paidAt: paid ? `${ymd(new Date(year, month, 5))} 09:00:00` : null });
                    }
                }
                // pemasukan tambahan (menambah budget kategori & bulan)
                if (c.name === 'Uang Belanja' && offset === -1) {
                    await addTx(cRes.insertId, 'income', 250000, 20, 'Cashback belanja');
                    await conn.query('UPDATE category_budgets SET budget_amount = budget_amount + 250000 WHERE id = ?', [cRes.insertId]);
                    await conn.query('UPDATE month_budgets SET max_budget = max_budget + 250000 WHERE id = ?', [monthId]);
                }
            }

            // kategori tabungan: alokasi bulanan ke "Dana Darurat" (di luar budget pengeluaran)
            const [sRes] = await conn.query('INSERT INTO category_budgets (month_budget_id, name, budget_amount) VALUES (?, ?, ?)', [monthId, 'Tabungan', savingsBudget]);
            const allocNote = 'Alokasi savings dari : Tabungan';
            const allocTx = await addTx(sRes.insertId, 'expense', savingsBudget, 1, allocNote, { savings: true });
            await addSaving('Dana Darurat', savingsBudget, allocNote, ymd(new Date(year, month - 1, 1)), allocTx);

            // tabungan manual
            await addSaving('Liburan ke Bali', 750000, 'Sisa gaji', ymd(new Date(year, month - 1, Math.min(10, lastDay))));
            if (offset === -1) await addSaving('Laptop Baru', 2000000, 'Bonus proyek', ymd(new Date(year, month - 1, 18)));
            if (offset === 0) await addSaving('Liburan ke Bali', -200000, 'Bayar DP tiket', ymd(new Date(year, month - 1, Math.min(3, lastDay))));
        }

        // Dana Darurat dibuat hampir tercapai supaya Kalin bisa terlihat "kagum"
        await addSaving('Dana Darurat', 5000000, 'Saldo awal', ymd(new Date(today.getFullYear(), today.getMonth() - 3, 28)));

        // 4. catatan
        await conn.query('INSERT INTO notes (user_id, title, content) VALUES (?, ?, ?), (?, ?, ?)', [
            userId, 'Ingat bayar BPJS', 'Tanggal 10 setiap bulan',
            userId, 'Rencana liburan', 'Cek harga tiket pesawat ke Bali bulan depan',
        ]);

        await conn.commit();
        console.log(`Seeder selesai. Login dengan username "${USERNAME}" dan password "${PASSWORD}".`);
    } catch (err) {
        await conn.rollback().catch(() => {});
        console.error('Seeder gagal:', err.message);
        process.exitCode = 1;
    } finally {
        conn.release();
        await db.end();
    }
}

main();
