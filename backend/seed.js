// Seeder data contoh untuk pengembangan lokal (model v2: kategori permanen).
// Membuat user "tes" (password "tes") beserta 3 periode transaksi, kategori, dompet, transfer,
// talangan, utang & piutang, favorit, tagihan rutin, tabungan, dan catatan.
// Data lama milik user "tes" dihapus dulu, jadi aman dijalankan ulang.
//
//   cd backend && npm run seed
//
// JANGAN dijalankan di database production.
require('dotenv').config({ quiet: true });
const bcrypt = require('bcryptjs');
const db = require('./db');
const { runMigrations } = require('./migrations');
const { ensurePeriod } = require('./lib/period');
const { ensurePersonalSpace, createSharedSpace } = require('./lib/spaces');
const { ymd } = require('./lib/helpers');

const USERNAME = 'tes';
const PASSWORD = 'tes';
// Anggota kedua untuk menguji ruang bersama "Keluarga Tes"
const USERNAME2 = 'tes2';
const PASSWORD2 = 'tes2';

// [nama, ikon, warna, jatah per bulan, [catatan, min, max][], kali per bulan, dompet]
const EXPENSE = [
    ['Makan', 'utensils', 'orange', 1500000, [['Makan siang', 25000, 45000], ['Sarapan', 12000, 25000], ['Makan malam', 30000, 60000]], 20, 'GoPay'],
    ['Kopi & Jajan', 'coffee', 'amber', 400000, [['Kopi susu', 18000, 18000], ['Jajan sore', 10000, 25000]], 10, 'GoPay'],
    ['Transportasi', 'bike', 'blue', 600000, [['Bensin', 40000, 80000], ['Parkir', 2000, 2000], ['Ojol', 15000, 40000]], 10, 'Tunai'],
    ['Belanja', 'shopping-basket', 'green', 1200000, [['Belanja Indomaret', 50000, 150000], ['Sayur & buah', 30000, 80000], ['Sabun & sampo', 25000, 60000]], 7, 'BCA'],
    ['Tagihan', 'receipt', 'purple', 900000, [], 0, 'BCA'],
    ['Hiburan', 'clapperboard', 'pink', 400000, [['Nonton bioskop', 50000, 100000], ['Langganan streaming', 54000, 54000]], 3, 'BCA'],
    ['Kesehatan', 'heart-pulse', 'red', 200000, [['Obat flu', 25000, 60000]], 1, 'Tunai'],
    ['Tabungan', 'piggy-bank', 'purple', 1000000, [], 0, 'BCA'],
];
const INCOME = [['Gaji', 'wallet', 'green'], ['Bonus', 'gift', 'purple'], ['Pemasukan lain', 'circle-plus', 'teal']];
const WALLETS = [['Tunai', 'cash', 'banknote', 'green', 300000], ['BCA', 'bank', 'landmark', 'blue', 2500000], ['GoPay', 'ewallet', 'smartphone', 'teal', 150000]];

// Random yang bisa diulang (hasil seeder sama setiap dijalankan)
let seed = 20261208;
const rand = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const between = (min, max) => Math.round((min + rand() * (max - min)) / 500) * 500;

async function main() {
    await runMigrations();
    const conn = await db.getConnection();
    try {
        await conn.beginTransaction();

        // 1. reset user tes (kategori, dompet, transaksi, utang, tagihan, tabungan ikut terhapus lewat CASCADE)
        const [existing] = await conn.query('SELECT id FROM users WHERE username IN (?, ?)', [USERNAME, USERNAME2]);
        for (const e of existing) {
            // ruang bersama milik user tes ikut dihapus (isinya dulu, supaya tidak ada sisa)
            const [owned] = await conn.query("SELECT id FROM spaces WHERE owner_user_id = ?", [e.id]);
            for (const o of owned) {
                for (const t of ['transactions', 'month_budgets', 'savings_goals', 'bills', 'transaction_templates', 'categories']) {
                    await conn.query(`DELETE FROM \`${t}\` WHERE space_id = ?`, [o.id]);
                }
            }
            await conn.query('DELETE FROM notes WHERE user_id = ?', [e.id]);
            await conn.query('DELETE FROM users WHERE id = ?', [e.id]);
        }
        const [u] = await conn.query('INSERT INTO users (username, password, period_start_day) VALUES (?, ?, 1)', [USERNAME, await bcrypt.hash(PASSWORD, 10)]);
        const userId = u.insertId;
        const spaceId = (await ensurePersonalSpace(conn, userId)).id;

        // 2. kategori, dompet
        const cat = {};
        for (const [i, [name, icon, color]] of EXPENSE.entries()) {
            const [r] = await conn.query('INSERT INTO categories (user_id, space_id, type, name, icon, color, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)', [userId, spaceId, 'expense', name, icon, color, i]);
            cat[name] = r.insertId;
        }
        for (const [i, [name, icon, color]] of INCOME.entries()) {
            const [r] = await conn.query('INSERT INTO categories (user_id, space_id, type, name, icon, color, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)', [userId, spaceId, 'income', name, icon, color, i]);
            cat[name] = r.insertId;
        }
        const wallet = {};
        for (const [i, [name, kind, icon, color, initial]] of WALLETS.entries()) {
            const [r] = await conn.query('INSERT INTO wallets (user_id, name, kind, icon, color, initial_balance, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)', [userId, name, kind, icon, color, initial, i]);
            wallet[name] = r.insertId;
        }
        await conn.query('UPDATE users SET default_wallet_id = ? WHERE id = ?', [wallet.GoPay, userId]);

        // 3. tabungan
        const goals = [['Dana Darurat', 10000000, null], ['Liburan ke Bali', 5000000, '2027-06-30'], ['Laptop Baru', 12000000, '2027-03-31']];
        const goalId = {};
        for (const [name, target, deadline] of goals) {
            const [r] = await conn.query('INSERT INTO savings_goals (user_id, space_id, name, target_amount, deadline) VALUES (?, ?, ?, ?, ?)', [userId, spaceId, name, target, deadline]);
            goalId[name] = r.insertId;
        }
        const addSaving = async (goal, amount, note, date, transactionId = null) => {
            await conn.query("INSERT INTO savings_histories (savings_goal_id, amount_added, type, note, transaction_id, created_at) VALUES (?, ?, ?, ?, ?, TIMESTAMP(?, '10:00:00'))",
                [goalId[goal], amount, amount >= 0 ? 'nabung' : 'tarik', note, transactionId, date]);
            await conn.query('UPDATE savings_goals SET current_amount = current_amount + ? WHERE id = ?', [amount, goalId[goal]]);
        };

        // 4. tiga periode: 2 bulan lalu, bulan lalu, bulan ini
        const today = new Date();
        for (let offset = -2; offset <= 0; offset++) {
            const first = new Date(today.getFullYear(), today.getMonth() + offset, 1);
            const year = first.getFullYear(), month = first.getMonth() + 1;
            const lastDay = offset === 0 ? today.getDate() : new Date(year, month, 0).getDate();
            const scale = offset === 0 ? lastDay / new Date(year, month, 0).getDate() : 1;
            const period = await ensurePeriod(conn, spaceId, userId, year, month);
            const date = (day) => ymd(new Date(year, month - 1, Math.min(day, lastDay)));

            const addTx = async (type, categoryName, amount, day, note, opts = {}) => {
                const [t] = await conn.query(`
                    INSERT INTO transactions (user_id, space_id, month_budget_id, category_id, type, amount, transaction_date, note, wallet_id, to_wallet_id, is_savings)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                    [userId, spaceId, period.id, categoryName ? cat[categoryName] : null, type, amount, date(day), note,
                        opts.wallet ? wallet[opts.wallet] : null, opts.toWallet ? wallet[opts.toWallet] : null, opts.savings ? 1 : 0]);
                return t.insertId;
            };

            // dana bulan & jatah kategori
            await conn.query('UPDATE month_budgets SET max_budget = 0 WHERE id = ?', [period.id]);
            for (const [name, , , budget] of EXPENSE) {
                await conn.query('INSERT INTO category_budgets (month_budget_id, category_id, name, budget_amount) VALUES (?, ?, ?, ?)', [period.id, cat[name], name, budget]);
            }

            // pemasukan
            await addTx('income', 'Gaji', 7500000, 1, 'Gaji bulanan', { wallet: 'BCA' });
            if (offset === -1) await addTx('income', 'Bonus', 1000000, 20, 'Bonus proyek', { wallet: 'BCA' });
            if (offset === -2) await addTx('income', 'Pemasukan lain', 250000, 12, 'Cashback belanja', { wallet: 'GoPay' });

            // isi saldo dompet
            await addTx('transfer', null, 500000, 2, 'Top up GoPay', { wallet: 'BCA', toWallet: 'GoPay' });
            await addTx('transfer', null, 300000, 3, 'Tarik tunai', { wallet: 'BCA', toWallet: 'Tunai' });

            // pengeluaran acak
            for (const [name, , , , items, perMonth, w] of EXPENSE) {
                const count = items.length ? Math.max(1, Math.round(perMonth * scale)) : 0;
                for (let i = 0; i < count; i++) {
                    const [label, min, max] = items[Math.floor(rand() * items.length)];
                    await addTx('expense', name, between(min, max), 1 + Math.floor(rand() * lastDay), label, { wallet: w });
                }
            }

            // tagihan (dicatat dari fitur Tagihan, kecuali bulan ini yang belum lewat)
            if (offset < 0 || lastDay >= 5) await addTx('expense', 'Tagihan', 330000, 5, 'Internet', { wallet: 'BCA' });
            if (offset < 0 || lastDay >= 20) await addTx('expense', 'Tagihan', between(250000, 350000), 20, 'Listrik', { wallet: 'BCA' });

            // talangan: bulan-bulan lalu sudah lunas, bulan ini belum
            const talangan = [[185000, 8, 'Makan dengan klien', 'Kantor'], [96000, 15, 'Konsumsi rapat', 'Kantor']];
            for (const [amount, day, note, person] of talangan) {
                if (day > lastDay) continue;
                const txId = await addTx('expense', 'Makan', amount, day, note, { wallet: 'BCA' });
                const settled = offset < 0 ? `${ymd(new Date(year, month, 5))} 09:00:00` : null;
                const [d] = await conn.query(`
                    INSERT INTO debts (user_id, direction, person, amount, note, debt_date, source_transaction_id, settled_at)
                    VALUES (?, 'piutang', ?, ?, ?, ?, ?, ?)`, [userId, person, amount, note, date(day), txId, settled]);
                await conn.query('UPDATE transactions SET debt_id = ?, is_reimbursed = 1 WHERE id = ?', [d.insertId, txId]);
                if (settled) await conn.query('INSERT INTO debt_payments (debt_id, amount, pay_date, wallet_id, note) VALUES (?, ?, ?, ?, ?)', [d.insertId, amount, ymd(new Date(year, month, 5)), wallet.BCA, 'Pelunasan']);
            }

            // sisihkan ke Dana Darurat (tidak mengurangi sisa budget bulanan)
            const allocTx = await addTx('expense', 'Tabungan', 1000000, 1, 'Ditabung ke Dana Darurat', { savings: true, wallet: 'BCA' });
            await addSaving('Dana Darurat', 1000000, 'Ditabung ke Dana Darurat', date(1), allocTx);
            await addSaving('Liburan ke Bali', 750000, 'Sisa gaji', date(10));
            if (offset === -1) await addSaving('Laptop Baru', 2000000, 'Bonus proyek', date(18));
            if (offset === 0) await addSaving('Liburan ke Bali', -200000, 'Bayar DP tiket', date(3));
        }
        // Dana Darurat hampir tercapai supaya Kalin bisa terlihat "kagum"
        await addSaving('Dana Darurat', 5000000, 'Saldo awal', ymd(new Date(today.getFullYear(), today.getMonth() - 3, 28)));

        // 5. utang & piutang biasa
        const todayStr = ymd(today);
        const [p1] = await conn.query(`INSERT INTO debts (user_id, direction, person, amount, note, debt_date, due_date, wallet_id) VALUES (?, 'piutang', 'Budi', 500000, 'Pinjam buat servis motor', ?, ?, ?)`,
            [userId, ymd(new Date(today.getFullYear(), today.getMonth() - 1, 12)), ymd(new Date(today.getFullYear(), today.getMonth() + 1, 1)), wallet.BCA]);
        await conn.query('INSERT INTO debt_payments (debt_id, amount, pay_date, wallet_id, note) VALUES (?, 200000, ?, ?, ?)', [p1.insertId, todayStr, wallet.BCA, 'Cicilan pertama']);
        await conn.query(`INSERT INTO debts (user_id, direction, person, amount, note, debt_date, due_date, wallet_id) VALUES (?, 'utang', 'Kak Rina', 300000, 'Patungan kado', ?, NULL, ?)`,
            [userId, todayStr, wallet.Tunai]);

        // 6. favorit & tagihan rutin
        const templates = [['Kopi susu', 'expense', 18000, 'Kopi & Jajan', 'GoPay'], ['Parkir', 'expense', 2000, 'Transportasi', 'Tunai'], ['Bensin', 'expense', 50000, 'Transportasi', 'Tunai'], ['Belanja Indomaret', 'expense', null, 'Belanja', 'BCA']];
        for (const [i, [name, type, amount, c, w]] of templates.entries()) {
            await conn.query('INSERT INTO transaction_templates (user_id, space_id, name, type, amount, category_id, wallet_id, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [userId, spaceId, name, type, amount, cat[c], wallet[w], i]);
        }
        const startBills = ymd(new Date(today.getFullYear(), today.getMonth() - 2, 1));
        const curCycle = (offsetMonths) => { const d = new Date(today.getFullYear(), today.getMonth() + offsetMonths, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
        const bills = [
            ['Internet', 330000, 5, today.getDate() >= 5 ? curCycle(0) : curCycle(-1)],
            ['Listrik', 300000, 20, today.getDate() >= 20 ? curCycle(0) : curCycle(-1)],
            ['Kos', 1500000, Math.min(today.getDate() + 2, 28), curCycle(-1)],
            ['Spotify', 54990, 25, null],
        ];
        for (const [name, amount, day, paidCycle] of bills) {
            await conn.query(`
                INSERT INTO bills (user_id, space_id, name, amount, category_id, wallet_id, frequency, day_of_month, start_date, last_paid_cycle)
                VALUES (?, ?, ?, ?, ?, ?, 'monthly', ?, ?, ?)`,
                [userId, spaceId, name, amount, cat[name === 'Spotify' ? 'Hiburan' : 'Tagihan'], wallet.BCA, day, name === 'Spotify' ? todayStr : startBills, paidCycle]);
        }

        // 7. ruang bersama "Keluarga Tes": tes (pemilik) + tes2 (anggota)
        const [u2] = await conn.query('INSERT INTO users (username, password, period_start_day) VALUES (?, ?, 1)', [USERNAME2, await bcrypt.hash(PASSWORD2, 10)]);
        const user2 = u2.insertId;
        await ensurePersonalSpace(conn, user2);
        const familyId = await createSharedSpace(conn, userId, 'Keluarga Tes');
        await conn.query("INSERT INTO space_members (space_id, user_id, role) VALUES (?, ?, 'member')", [familyId, user2]);
        const [famCats] = await conn.query('SELECT id, name FROM categories WHERE space_id = ?', [familyId]);
        const fcat = Object.fromEntries(famCats.map((c) => [c.name, c.id]));
        const famPeriod = await ensurePeriod(conn, familyId, userId, today.getFullYear(), today.getMonth() + 1);
        await conn.query('UPDATE month_budgets SET max_budget = 4000000 WHERE id = ?', [famPeriod.id]);
        for (const [name, amount] of [['Belanja', 1500000], ['Makan', 1200000], ['Tagihan', 800000]]) {
            await conn.query('INSERT INTO category_budgets (month_budget_id, category_id, name, budget_amount) VALUES (?, ?, ?, ?)', [famPeriod.id, fcat[name], name, amount]);
        }
        const famTx = [
            [userId, 'Belanja', 245000, 2, 'Belanja bulanan Superindo', wallet.BCA],
            [user2, 'Makan', 85000, 3, 'Martabak keluarga', null],
            [userId, 'Tagihan', 330000, 5, 'Internet rumah', wallet.BCA],
            [user2, 'Belanja', 120000, 6, 'Sayur & lauk', null],
            [user2, 'Makan', 64000, Math.min(today.getDate(), 7), 'Bakso malam', null],
        ];
        for (const [by, c, amount, day, note, w] of famTx) {
            if (day > today.getDate()) continue;
            await conn.query(`
                INSERT INTO transactions (user_id, space_id, month_budget_id, category_id, type, amount, transaction_date, note, wallet_id)
                VALUES (?, ?, ?, ?, 'expense', ?, ?, ?, ?)`,
                [by, familyId, famPeriod.id, fcat[c], amount, ymd(new Date(today.getFullYear(), today.getMonth(), day)), note, w]);
        }

        // 8. catatan
        await conn.query('INSERT INTO notes (user_id, title, content) VALUES (?, ?, ?), (?, ?, ?)', [
            userId, 'Ingat bayar BPJS', 'Tanggal 10 setiap bulan',
            userId, 'Rencana liburan', 'Cek harga tiket pesawat ke Bali bulan depan',
        ]);

        await conn.commit();
        console.log(`Seeder selesai. Login dengan username "${USERNAME}" / "${PASSWORD}" (anggota kedua ruang "Keluarga Tes": "${USERNAME2}" / "${PASSWORD2}").`);
    } catch (err) {
        await conn.rollback().catch(() => {});
        console.error('Seeder gagal:', err);
        process.exitCode = 1;
    } finally {
        conn.release();
        await db.end();
    }
}

main();
