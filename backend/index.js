const express = require('express');
const cors = require('cors');
const db = require('./db');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');

require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());

// Initialize table
const initDb = async () => {
    try {
        await db.query(`
            CREATE TABLE IF NOT EXISTS notes (
                id INT AUTO_INCREMENT PRIMARY KEY,
                title VARCHAR(255) NOT NULL,
                content TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);
        await db.query(`
            CREATE TABLE IF NOT EXISTS users (
                id INT AUTO_INCREMENT PRIMARY KEY,
                username VARCHAR(255) NOT NULL UNIQUE,
                password VARCHAR(255) NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);
        await db.query(`
            CREATE TABLE IF NOT EXISTS sessions (
                id VARCHAR(255) PRIMARY KEY,
                user_id INT NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            )
        `);
        await db.query(`
            CREATE TABLE IF NOT EXISTS month_budgets (
                id INT AUTO_INCREMENT PRIMARY KEY,
                user_id INT NOT NULL,
                month INT NOT NULL,
                year INT NOT NULL,
                max_budget DECIMAL(15,2) NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
                UNIQUE KEY unique_month_year_user (user_id, month, year)
            )
        `);
        await db.query(`
            CREATE TABLE IF NOT EXISTS category_budgets (
                id INT AUTO_INCREMENT PRIMARY KEY,
                month_budget_id INT NOT NULL,
                name VARCHAR(255) NOT NULL,
                budget_amount DECIMAL(15,2) NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (month_budget_id) REFERENCES month_budgets(id) ON DELETE CASCADE
            )
        `);
        await db.query(`
            CREATE TABLE IF NOT EXISTS transactions (
                id INT AUTO_INCREMENT PRIMARY KEY,
                user_id INT NOT NULL,
                month_budget_id INT NOT NULL,
                category_budget_id INT NOT NULL,
                type ENUM('income', 'expense') NOT NULL,
                amount DECIMAL(15,2) NOT NULL,
                transaction_date DATE NOT NULL,
                note TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
                FOREIGN KEY (month_budget_id) REFERENCES month_budgets(id) ON DELETE CASCADE,
                FOREIGN KEY (category_budget_id) REFERENCES category_budgets(id) ON DELETE CASCADE
            )
        `);
        await db.query(`
            CREATE TABLE IF NOT EXISTS savings_goals (
                id INT AUTO_INCREMENT PRIMARY KEY,
                user_id INT NOT NULL,
                name VARCHAR(255) NOT NULL,
                target_amount DECIMAL(15,2) NOT NULL,
                current_amount DECIMAL(15,2) DEFAULT 0,
                deadline DATE,
                is_completed BOOLEAN DEFAULT FALSE,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            )
        `);
        await db.query(`
            CREATE TABLE IF NOT EXISTS savings_histories (
                id INT AUTO_INCREMENT PRIMARY KEY,
                savings_goal_id INT NOT NULL,
                amount_added DECIMAL(15,2) NOT NULL,
                type ENUM('nabung', 'tarik') DEFAULT 'nabung',
                note TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (savings_goal_id) REFERENCES savings_goals(id) ON DELETE CASCADE
            )
        `);

        // Migration for existing tables
        const addColumnIfNotExist = async (tableName, columnName, columnDef) => {
            try {
                const [columns] = await db.query(`SHOW COLUMNS FROM ${tableName} LIKE '${columnName}'`);
                if (columns.length === 0) {
                    await db.query(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${columnDef}`);
                    console.log(`Added column ${columnName} to ${tableName}`);
                }
            } catch (err) {
                console.error(`Error adding column ${columnName} to ${tableName}:`, err.message);
            }
        };

        await addColumnIfNotExist('savings_histories', 'type', "ENUM('nabung', 'tarik') DEFAULT 'nabung'");
        await addColumnIfNotExist('savings_histories', 'note', "TEXT");
        await addColumnIfNotExist('transactions', 'is_reimbursed', "TINYINT(1) DEFAULT 0");
        await addColumnIfNotExist('savings_histories', 'transaction_id', "INT NULL");
        // Catatan sekarang milik masing-masing user (catatan lama tanpa pemilik tidak ditampilkan ke siapa pun)
        await addColumnIfNotExist('notes', 'user_id', "INT NULL");
        // Transaksi alokasi tabungan: tercatat & tersinkron, tapi tidak dihitung sebagai pengeluaran budget bulanan
        const [savCol] = await db.query("SHOW COLUMNS FROM transactions LIKE 'is_savings'");
        await addColumnIfNotExist('transactions', 'is_savings', "TINYINT(1) DEFAULT 0");
        if (savCol.length === 0) {
            await db.query('UPDATE transactions SET is_savings = 1 WHERE id IN (SELECT transaction_id FROM savings_histories WHERE transaction_id IS NOT NULL)');
        }
        // Talangan (kolom lama: is_reimbursed): reimburse_paid_at NULL -> "Belum lunas"; terisi -> "Lunas"
        await addColumnIfNotExist('transactions', 'reimburse_paid_at', "DATETIME NULL");
        // Tanggal mulai periode budget (1 = bulan kalender, 2-28 = mis. tanggal gajian). NULL = belum pernah diatur.
        await addColumnIfNotExist('users', 'period_start_day', "TINYINT NULL");


        console.log('Database tables initialized');
    } catch (err) {
        console.error('Error initializing database:', err.message);
    }
};

initDb();

// Lama sesi login sebelum harus login ulang
const SESSION_TTL_DAYS = parseInt(process.env.SESSION_TTL_DAYS, 10) || 30;

// Tanggal hari ini (YYYY-MM-DD) dalam zona waktu WIB, bukan UTC,
// agar transaksi yang dibuat jam 00:00-07:00 tidak tercatat di hari/bulan sebelumnya.
const todayJakarta = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });

// Pastikan month_budget milik user dan category_budget berada di month_budget tersebut
const verifyMonthAndCategory = async (userId, monthId, categoryId) => {
    const [rows] = await db.query(`
        SELECT cb.id FROM category_budgets cb
        JOIN month_budgets mb ON cb.month_budget_id = mb.id
        WHERE cb.id = ? AND mb.id = ? AND mb.user_id = ?
    `, [categoryId, monthId, userId]);
    return rows.length > 0;
};

// Kembalikan saldo tabungan & hapus riwayat yang terhubung ke transaksi-transaksi ini
// (dipanggil sebelum transaksi terhapus, termasuk yang terhapus lewat ON DELETE CASCADE)
const revertSavingsForTransactions = async (transactionIds) => {
    if (transactionIds.length === 0) return;
    const [histories] = await db.query('SELECT * FROM savings_histories WHERE transaction_id IN (?)', [transactionIds]);
    for (const history of histories) {
        await db.query('UPDATE savings_goals SET current_amount = current_amount - ? WHERE id = ?', [parseFloat(history.amount_added) || 0, history.savings_goal_id]);
    }
    await db.query('DELETE FROM savings_histories WHERE transaction_id IN (?)', [transactionIds]);
};

// Middleware
const authenticate = async (req, res, next) => {
    const token = req.headers.authorization;
    if (!token) {
        return res.status(401).json({ message: "Token tidak ditemukan" });
    }
    try {
        const [rows] = await db.query(
            'SELECT user_id FROM sessions WHERE id = ? AND created_at > NOW() - INTERVAL ? DAY',
            [token, SESSION_TTL_DAYS]
        );
        if (rows.length === 0) {
            await db.query('DELETE FROM sessions WHERE id = ?', [token]);
            return res.status(401).json({ message: "Sesi tidak valid atau telah kedaluwarsa" });
        }
        req.userId = rows[0].user_id;
        next();
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
};

// Routes
app.get('/api/notes', authenticate, async (req, res) => {
    try {
        const [rows] = await db.query('SELECT * FROM notes WHERE user_id = ? ORDER BY created_at DESC', [req.userId]);
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/notes', authenticate, async (req, res) => {
    const { title, content } = req.body;
    try {
        const [result] = await db.query('INSERT INTO notes (user_id, title, content) VALUES (?, ?, ?)', [req.userId, title, content]);
        res.status(201).json({ id: result.insertId, title, content });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.put('/api/notes/:id', authenticate, async (req, res) => {
    const { id } = req.params;
    const { title, content } = req.body;
    try {
        const [result] = await db.query('UPDATE notes SET title = ?, content = ? WHERE id = ? AND user_id = ?', [title, content, id, req.userId]);
        if (result.affectedRows === 0) {
            return res.status(404).json({ message: "Catatan tidak ditemukan atau bukan milik Anda" });
        }
        res.json({ message: 'Note updated' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.delete('/api/notes/:id', authenticate, async (req, res) => {
    const { id } = req.params;
    try {
        const [result] = await db.query('DELETE FROM notes WHERE id = ? AND user_id = ?', [id, req.userId]);
        if (result.affectedRows === 0) {
            return res.status(404).json({ message: "Catatan tidak ditemukan atau bukan milik Anda" });
        }
        res.json({ message: 'Note deleted' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/register', async (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) {
        return res.status(400).json({ message: "Username dan password wajib diisi" });
    }
    try {
        const saltRounds = 10;
        const hashedPassword = await bcrypt.hash(password, saltRounds);
        await db.query('INSERT INTO users (username, password) VALUES (?, ?)', [username, hashedPassword]);
        res.status(201).json({ message: "User berhasil ditambahkan" });
    } catch (err) {
        res.status(500).json({ message: "User gagal dibuat" });
    }
});

app.post('/api/users/login', async (req, res) => {
    const { username, password } = req.body;
    try {
        const [rows] = await db.query('SELECT * FROM users WHERE username = ?', [username]);
        if (rows.length === 0) {
            return res.status(401).json({ message: "Username atau password salah" });
        }

        const user = rows[0];
        const isPasswordMatch = await bcrypt.compare(password, user.password);
        
        if (!isPasswordMatch) {
            return res.status(401).json({ message: "Username atau password salah" });
        }

        const token = crypto.randomUUID();
        await db.query('INSERT INTO sessions (id, user_id) VALUES (?, ?)', [token, user.id]);

        res.json({
            message: "Login berhasil",
            token: token,
            period_start_day: user.period_start_day ?? null
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Pengaturan milik user (disimpan di DB supaya sama di semua perangkat)
const normalizeStartDay = (v) => {
    const n = parseInt(v, 10);
    return n >= 2 && n <= 28 ? n : 1;
};

app.get('/api/users/settings', authenticate, async (req, res) => {
    try {
        const [rows] = await db.query('SELECT period_start_day FROM users WHERE id = ?', [req.userId]);
        if (rows.length === 0) return res.status(404).json({ message: "User tidak ditemukan" });
        res.json({ period_start_day: rows[0].period_start_day ?? null });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.put('/api/users/settings', authenticate, async (req, res) => {
    if (req.body.period_start_day === undefined) {
        return res.status(400).json({ message: "Tidak ada pengaturan yang diubah" });
    }
    try {
        const day = normalizeStartDay(req.body.period_start_day);
        await db.query('UPDATE users SET period_start_day = ? WHERE id = ?', [day, req.userId]);
        res.json({ message: "Pengaturan disimpan", period_start_day: day });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/users/logout', async (req, res) => {
    const token = req.headers.authorization;
    if (!token) {
        return res.status(401).json({ message: "Token tidak ditemukan" });
    }

    try {
        await db.query('DELETE FROM sessions WHERE id = ?', [token]);
        res.json({ message: "Logout berhasil" });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.put('/api/users/change-password', authenticate, async (req, res) => {
    const { oldPassword, newPassword } = req.body;
    try {
        const [rows] = await db.query('SELECT password FROM users WHERE id = ?', [req.userId]);
        if (rows.length === 0) {
            return res.status(404).json({ message: "User tidak ditemukan" });
        }

        const user = rows[0];
        const isMatch = await bcrypt.compare(oldPassword, user.password);
        if (!isMatch) {
            return res.status(400).json({ message: "Password lama salah" });
        }

        const saltRounds = 10;
        const hashedPassword = await bcrypt.hash(newPassword, saltRounds);
        await db.query('UPDATE users SET password = ? WHERE id = ?', [hashedPassword, req.userId]);
        // Keluarkan sesi lain (perangkat lain) kecuali sesi yang sedang dipakai
        await db.query('DELETE FROM sessions WHERE user_id = ? AND id <> ?', [req.userId, req.headers.authorization]);

        res.json({ message: "Password berhasil diubah" });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Reset password hanya bisa dilakukan dengan kode reset rahasia (RESET_SECRET di .env).
// Tanpa kode ini, siapa pun yang tahu username bisa mengambil alih akun.
app.post('/api/users/reset-password', async (req, res) => {
    const { username, reset_key } = req.body;
    const secret = process.env.RESET_SECRET;
    if (!secret) {
        return res.status(403).json({ message: "Reset password dinonaktifkan. Hubungi admin." });
    }
    const keyBuf = Buffer.from(String(reset_key || ''));
    const secretBuf = Buffer.from(secret);
    if (keyBuf.length !== secretBuf.length || !crypto.timingSafeEqual(keyBuf, secretBuf)) {
        return res.status(403).json({ message: "Kode reset salah" });
    }
    try {
        const [rows] = await db.query('SELECT id FROM users WHERE username = ?', [username]);
        if (rows.length === 0) {
            return res.status(404).json({ message: "Username tidak ditemukan" });
        }

        // Password sementara acak, bukan password default yang sama untuk semua orang
        const tempPassword = crypto.randomBytes(6).toString('base64url');
        const saltRounds = 10;
        const hashedPassword = await bcrypt.hash(tempPassword, saltRounds);
        await db.query('UPDATE users SET password = ? WHERE id = ?', [hashedPassword, rows[0].id]);
        await db.query('DELETE FROM sessions WHERE user_id = ?', [rows[0].id]);

        res.json({ message: "Password berhasil direset", temp_password: tempPassword });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Month Budgets Routes
app.get('/api/months', authenticate, async (req, res) => {
    try {
        const [rows] = await db.query('SELECT * FROM month_budgets WHERE user_id = ? ORDER BY year DESC, month DESC', [req.userId]);
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/months', authenticate, async (req, res) => {
    const { month, year, max_budget } = req.body;
    try {
        await db.query('INSERT INTO month_budgets (user_id, month, year, max_budget) VALUES (?, ?, ?, ?)', [req.userId, month, year, max_budget]);
        res.status(201).json({ message: "Budget bulanan berhasil dibuat" });
    } catch (err) {
        res.status(500).json({ message: "Gagal membuat budget bulanan. Pastikan data belum ada." });
    }
});

// Buat budget bulan baru dengan menyalin budget & kategori dari bulan sumber.
// Yang disalin adalah budget asli (tanpa tambahan dari transaksi pemasukan).
app.post('/api/months/copy', authenticate, async (req, res) => {
    const { month, year, source_month_id } = req.body;
    const m = parseInt(month, 10);
    const y = parseInt(year, 10);
    if (!m || m < 1 || m > 12 || !y || !source_month_id) {
        return res.status(400).json({ message: "Data tidak valid" });
    }

    const conn = await db.getConnection();
    try {
        const [srcRows] = await conn.query('SELECT * FROM month_budgets WHERE id = ? AND user_id = ?', [source_month_id, req.userId]);
        if (srcRows.length === 0) {
            return res.status(404).json({ message: "Bulan sumber tidak ditemukan" });
        }
        const [exists] = await conn.query('SELECT id FROM month_budgets WHERE user_id = ? AND month = ? AND year = ?', [req.userId, m, y]);
        if (exists.length > 0) {
            return res.status(409).json({ message: "Budget bulan ini sudah ada" });
        }

        const [cats] = await conn.query('SELECT id, name, budget_amount FROM category_budgets WHERE month_budget_id = ? ORDER BY created_at ASC', [source_month_id]);
        const [incomes] = await conn.query(`
            SELECT category_budget_id, SUM(amount) AS total FROM transactions
            WHERE month_budget_id = ? AND user_id = ? AND type = 'income'
            GROUP BY category_budget_id
        `, [source_month_id, req.userId]);
        const incomeByCat = Object.fromEntries(incomes.map(r => [r.category_budget_id, parseFloat(r.total) || 0]));
        const totalIncome = Object.values(incomeByCat).reduce((a, b) => a + b, 0);
        const baseMax = Math.max((parseFloat(srcRows[0].max_budget) || 0) - totalIncome, 0);

        await conn.beginTransaction();
        const [ins] = await conn.query('INSERT INTO month_budgets (user_id, month, year, max_budget) VALUES (?, ?, ?, ?)', [req.userId, m, y, baseMax]);
        for (const c of cats) {
            const base = Math.max((parseFloat(c.budget_amount) || 0) - (incomeByCat[c.id] || 0), 0);
            await conn.query('INSERT INTO category_budgets (month_budget_id, name, budget_amount) VALUES (?, ?, ?)', [ins.insertId, c.name, base]);
        }
        await conn.commit();

        res.status(201).json({ message: `Budget dibuat dengan ${cats.length} kategori`, id: ins.insertId, categories: cats.length });
    } catch (err) {
        await conn.rollback().catch(() => {});
        res.status(500).json({ error: err.message });
    } finally {
        conn.release();
    }
});

app.put('/api/months/:id', authenticate, async (req, res) => {
    const { id } = req.params;
    const { month, year, max_budget } = req.body;
    try {
        const [result] = await db.query('UPDATE month_budgets SET month = ?, year = ?, max_budget = ? WHERE id = ? AND user_id = ?', [month, year, max_budget, id, req.userId]);
        if (result.affectedRows === 0) {
            return res.status(404).json({ message: "Budget tidak ditemukan atau bukan milik Anda" });
        }
        res.json({ message: "Budget bulanan berhasil diubah" });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.delete('/api/months/:id', authenticate, async (req, res) => {
    const { id } = req.params;
    try {
        const [monthRows] = await db.query('SELECT id FROM month_budgets WHERE id = ? AND user_id = ?', [id, req.userId]);
        if (monthRows.length === 0) {
            return res.status(404).json({ message: "Budget tidak ditemukan atau bukan milik Anda" });
        }

        // Transaksi bulan ini akan ikut terhapus (CASCADE) -> sinkronkan dulu tabungan yang terhubung
        const [transactions] = await db.query('SELECT id FROM transactions WHERE month_budget_id = ? AND user_id = ?', [id, req.userId]);
        await revertSavingsForTransactions(transactions.map(t => t.id));

        await db.query('DELETE FROM month_budgets WHERE id = ? AND user_id = ?', [id, req.userId]);
        res.json({ message: "Budget bulanan berhasil dihapus" });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Category Budgets Routes
app.get('/api/months/:monthId/categories', authenticate, async (req, res) => {
    const { monthId } = req.params;
    try {
        // Optional: Check if the month budget belongs to the user
        const [monthRows] = await db.query('SELECT * FROM month_budgets WHERE id = ? AND user_id = ?', [monthId, req.userId]);
        if (monthRows.length === 0) {
            return res.status(404).json({ message: "Bulan budget tidak ditemukan" });
        }

        const [rows] = await db.query('SELECT * FROM category_budgets WHERE month_budget_id = ? ORDER BY created_at ASC', [monthId]);
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/months/:monthId/categories', authenticate, async (req, res) => {
    const { monthId } = req.params;
    const { name, budget_amount, isAddToSavings, savings_goal_id } = req.body;
    try {
        const [monthRows] = await db.query('SELECT * FROM month_budgets WHERE id = ? AND user_id = ?', [monthId, req.userId]);
        if (monthRows.length === 0) {
            return res.status(404).json({ message: "Bulan budget tidak ditemukan" });
        }

        if (isAddToSavings && (!budget_amount || budget_amount <= 0)) {
            return res.status(400).json({ message: "Nominal budget tidak valid untuk dimasukkan ke savings" });
        }

        if (isAddToSavings && savings_goal_id) {
            const [goalRows] = await db.query('SELECT id FROM savings_goals WHERE id = ? AND user_id = ?', [savings_goal_id, req.userId]);
            if (goalRows.length === 0) {
                return res.status(404).json({ message: "Target tabungan tidak ditemukan" });
            }
        }

        const [catResult] = await db.query('INSERT INTO category_budgets (month_budget_id, name, budget_amount) VALUES (?, ?, ?)', [monthId, name, budget_amount]);

        if (isAddToSavings) {
            const categoryId = catResult.insertId;
            const transactionDate = todayJakarta();
            const note = `Alokasi savings dari : ${name}`;

            // Create expense transaction
            const [transResult] = await db.query(`
                INSERT INTO transactions (user_id, month_budget_id, category_budget_id, type, amount, transaction_date, note, is_reimbursed, is_savings)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
            `, [req.userId, monthId, categoryId, 'expense', budget_amount, transactionDate, note, 0]);
            const transId = transResult.insertId;

            // Update savings goal
            if (savings_goal_id) {
                // If savings_goal_id is provided, use it
                await db.query('INSERT INTO savings_histories (savings_goal_id, amount_added, type, note, transaction_id) VALUES (?, ?, ?, ?, ?)', [savings_goal_id, budget_amount, 'nabung', note, transId]);
                await db.query('UPDATE savings_goals SET current_amount = current_amount + ? WHERE id = ? AND user_id = ?', [budget_amount, savings_goal_id, req.userId]);
            } else {
                // Fallback: search by name only (don't create new automatically to avoid confusion)
                const [existingGoals] = await db.query('SELECT id FROM savings_goals WHERE user_id = ? AND name = ? LIMIT 1', [req.userId, name]);
                if (existingGoals.length > 0) {
                    const goalId = existingGoals[0].id;
                    await db.query('INSERT INTO savings_histories (savings_goal_id, amount_added, type, note, transaction_id) VALUES (?, ?, ?, ?, ?)', [goalId, budget_amount, 'nabung', note, transId]);
                    await db.query('UPDATE savings_goals SET current_amount = current_amount + ? WHERE id = ?', [budget_amount, goalId]);
                }
            }
        }

        res.status(201).json({ message: "Kategori budget berhasil ditambahkan" });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.put('/api/categories/:id', authenticate, async (req, res) => {
    const { id } = req.params;
    const { name, budget_amount, isAddToSavings, savings_goal_id } = req.body;
    try {
        // Verify ownership through month_budgets
        const [rows] = await db.query(`
            SELECT cb.* FROM category_budgets cb
            JOIN month_budgets mb ON cb.month_budget_id = mb.id
            WHERE cb.id = ? AND mb.user_id = ?
        `, [id, req.userId]);

        if (rows.length === 0) {
            return res.status(404).json({ message: "Kategori tidak ditemukan atau bukan milik Anda" });
        }

        const oldCat = rows[0];
        const newBudget = parseFloat(budget_amount) || 0;

        // Validasi savings dulu sebelum menyimpan apa pun, agar tidak terjadi update setengah jalan
        if (isAddToSavings) {
            if (!newBudget || newBudget <= 0) {
                return res.status(400).json({ message: "Nominal budget tidak valid untuk dimasukkan ke savings" });
            }
            if (!savings_goal_id) {
                return res.status(400).json({ message: "Pilih target tabungan terlebih dahulu" });
            }

            // Pastikan savings goal milik user
            const [goalRows] = await db.query('SELECT id FROM savings_goals WHERE id = ? AND user_id = ?', [savings_goal_id, req.userId]);
            if (goalRows.length === 0) {
                return res.status(404).json({ message: "Target tabungan tidak ditemukan" });
            }
        }

        await db.query('UPDATE category_budgets SET name = ?, budget_amount = ? WHERE id = ?', [name, budget_amount, id]);

        // Sinkronisasi savings saat checklist "Masukkan ke dalam Savings?" dicentang pada mode edit,
        // perilakunya disamakan seperti saat tambah kategori.
        if (isAddToSavings) {
            const note = `Alokasi savings dari : ${name}`;
            const [linkedTxs] = await db.query(
                "SELECT * FROM transactions WHERE category_budget_id = ? AND note LIKE 'Alokasi savings%' ORDER BY created_at ASC",
                [id]
            );

            if (linkedTxs.length === 0) {
                // Belum ada alokasi savings -> buatkan seperti flow tambah kategori
                const transactionDate = todayJakarta();
                const [transResult] = await db.query(`
                    INSERT INTO transactions (user_id, month_budget_id, category_budget_id, type, amount, transaction_date, note, is_reimbursed, is_savings)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
                `, [req.userId, oldCat.month_budget_id, id, 'expense', newBudget, transactionDate, note, 0]);
                const transId = transResult.insertId;
                await db.query('INSERT INTO savings_histories (savings_goal_id, amount_added, type, note, transaction_id) VALUES (?, ?, ?, ?, ?)', [savings_goal_id, newBudget, 'nabung', note, transId]);
                await db.query('UPDATE savings_goals SET current_amount = current_amount + ? WHERE id = ? AND user_id = ?', [newBudget, savings_goal_id, req.userId]);
            } else {
                // Sudah ada -> perbarui nominal & relasi agar selaras dengan budget terbaru
                const linkedTx = linkedTxs[0];
                const oldTxAmount = parseFloat(linkedTx.amount) || 0;
                const diff = newBudget - oldTxAmount;

                await db.query('UPDATE transactions SET amount = ?, note = ?, is_savings = 1 WHERE id = ?', [newBudget, note, linkedTx.id]);

                const [historyRows] = await db.query('SELECT * FROM savings_histories WHERE transaction_id = ?', [linkedTx.id]);
                if (historyRows.length > 0) {
                    const history = historyRows[0];
                    const oldGoalId = history.savings_goal_id;
                    if (String(oldGoalId) !== String(savings_goal_id)) {
                        const oldAmount = parseFloat(history.amount_added) || 0;
                        await db.query('UPDATE savings_goals SET current_amount = current_amount - ? WHERE id = ?', [oldAmount, oldGoalId]);
                        await db.query('UPDATE savings_goals SET current_amount = current_amount + ? WHERE id = ?', [newBudget, savings_goal_id]);
                        await db.query('UPDATE savings_histories SET savings_goal_id = ?, amount_added = ?, note = ? WHERE transaction_id = ?', [savings_goal_id, newBudget, note, linkedTx.id]);
                    } else if (diff !== 0) {
                        await db.query('UPDATE savings_histories SET amount_added = ?, note = ? WHERE transaction_id = ?', [newBudget, note, linkedTx.id]);
                        await db.query('UPDATE savings_goals SET current_amount = current_amount + ? WHERE id = ?', [diff, oldGoalId]);
                    } else {
                        await db.query('UPDATE savings_histories SET note = ? WHERE transaction_id = ?', [note, linkedTx.id]);
                    }
                } else {
                    // Transaksi alokasi ada tapi riwayatnya hilang -> buatkan ulang riwayatnya
                    await db.query('INSERT INTO savings_histories (savings_goal_id, amount_added, type, note, transaction_id) VALUES (?, ?, ?, ?, ?)', [savings_goal_id, newBudget, 'nabung', note, linkedTx.id]);
                    await db.query('UPDATE savings_goals SET current_amount = current_amount + ? WHERE id = ? AND user_id = ?', [newBudget, savings_goal_id, req.userId]);
                }
            }
        }

        res.json({ message: "Kategori budget berhasil diubah" });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.delete('/api/categories/:id', authenticate, async (req, res) => {
    const { id } = req.params;
    try {
        const [rows] = await db.query(`
            SELECT cb.* FROM category_budgets cb
            JOIN month_budgets mb ON cb.month_budget_id = mb.id
            WHERE cb.id = ? AND mb.user_id = ?
        `, [id, req.userId]);

        if (rows.length === 0) {
            return res.status(404).json({ message: "Kategori tidak ditemukan atau bukan milik Anda" });
        }

        // Transaksi kategori ini akan ikut terhapus (CASCADE) -> sinkronkan tabungan yang terhubung
        const [transactions] = await db.query('SELECT id, type, amount FROM transactions WHERE category_budget_id = ?', [id]);
        await revertSavingsForTransactions(transactions.map(t => t.id));

        // Pemasukan di kategori ini dulu menambah max_budget bulan -> kurangi kembali
        const totalIncome = transactions
            .filter(t => t.type === 'income')
            .reduce((acc, t) => acc + (parseFloat(t.amount) || 0), 0);
        if (totalIncome > 0) {
            await db.query('UPDATE month_budgets SET max_budget = max_budget - ? WHERE id = ? AND user_id = ?', [totalIncome, rows[0].month_budget_id, req.userId]);
        }

        await db.query('DELETE FROM category_budgets WHERE id = ?', [id]);
        res.json({ message: "Kategori budget berhasil dihapus" });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Transaction Routes
app.get('/api/transactions', authenticate, async (req, res) => {
    const { month_budget_id, category_budget_id, start_date, end_date } = req.query;
    let query = 'SELECT * FROM transactions WHERE user_id = ?';
    let params = [req.userId];

    if (month_budget_id) {
        query += ' AND month_budget_id = ?';
        params.push(month_budget_id);
    }
    if (category_budget_id) {
        query += ' AND category_budget_id = ?';
        params.push(category_budget_id);
    }
    if (start_date) {
        query += ' AND transaction_date >= ?';
        params.push(start_date);
    }
    if (end_date) {
        query += ' AND transaction_date <= ?';
        params.push(end_date);
    }

    query += ' ORDER BY transaction_date DESC, created_at DESC';

    try {
        const [rows] = await db.query(query, params);
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/transactions', authenticate, async (req, res) => {
    const { month_budget_id, category_budget_id, type, amount, transaction_date, note, is_reimbursed } = req.body;

    if (!amount || amount <= 0 || !['income', 'expense'].includes(type)) {
        return res.status(400).json({ message: "Data tidak valid" });
    }

    try {
        if (!(await verifyMonthAndCategory(req.userId, month_budget_id, category_budget_id))) {
            return res.status(404).json({ message: "Bulan atau kategori tidak ditemukan atau bukan milik Anda" });
        }

        await db.query(`
            INSERT INTO transactions (user_id, month_budget_id, category_budget_id, type, amount, transaction_date, note, is_reimbursed)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `, [req.userId, month_budget_id, category_budget_id, type, amount, transaction_date, note, is_reimbursed ? 1 : 0]);

        if (type === 'income') {
            await db.query(`
                UPDATE category_budgets 
                SET budget_amount = budget_amount + ? 
                WHERE id = ? AND month_budget_id = ?
            `, [amount, category_budget_id, month_budget_id]);

            await db.query(`
                UPDATE month_budgets 
                SET max_budget = max_budget + ? 
                WHERE id = ? AND user_id = ?
            `, [amount, month_budget_id, req.userId]);
        }

        res.status(201).json({ message: "Transaksi berhasil dicatat" });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Simpan banyak transaksi pengeluaran sekaligus (dipakai fitur Scan Nota).
// Semua item masuk atau tidak sama sekali (pakai DB transaction).
app.post('/api/transactions/bulk', authenticate, async (req, res) => {
    const { month_budget_id, transaction_date, is_reimbursed, items } = req.body;
    // Tipe untuk semua item (Scan bukti transfer bisa berupa pemasukan). Default: pengeluaran.
    const type = req.body.type === 'income' ? 'income' : 'expense';

    if (!month_budget_id || !transaction_date || !Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ message: "Data tidak valid" });
    }
    if (items.length > 200) {
        return res.status(400).json({ message: "Maksimal 200 item sekali simpan" });
    }
    for (const item of items) {
        const amount = parseFloat(item.amount);
        if (!item.category_budget_id || !amount || amount <= 0) {
            return res.status(400).json({ message: "Setiap item wajib punya kategori dan nominal lebih dari 0" });
        }
    }

    const conn = await db.getConnection();
    try {
        // Semua kategori harus milik user dan berada di bulan yang dipilih
        const categoryIds = [...new Set(items.map(i => Number(i.category_budget_id)))];
        const [validCats] = await conn.query(`
            SELECT cb.id FROM category_budgets cb
            JOIN month_budgets mb ON cb.month_budget_id = mb.id
            WHERE cb.id IN (?) AND mb.id = ? AND mb.user_id = ?
        `, [categoryIds, month_budget_id, req.userId]);
        if (validCats.length !== categoryIds.length) {
            return res.status(404).json({ message: "Bulan atau kategori tidak ditemukan atau bukan milik Anda" });
        }

        await conn.beginTransaction();
        for (const item of items) {
            const amount = parseFloat(item.amount);
            await conn.query(`
                INSERT INTO transactions (user_id, month_budget_id, category_budget_id, type, amount, transaction_date, note, is_reimbursed)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            `, [req.userId, month_budget_id, item.category_budget_id, type, amount, transaction_date, (item.note || '').slice(0, 1000), is_reimbursed ? 1 : 0]);
            // Pemasukan menambah budget kategori & bulan (sama seperti catat satu per satu)
            if (type === 'income') {
                await conn.query('UPDATE category_budgets SET budget_amount = budget_amount + ? WHERE id = ?', [amount, item.category_budget_id]);
                await conn.query('UPDATE month_budgets SET max_budget = max_budget + ? WHERE id = ? AND user_id = ?', [amount, month_budget_id, req.userId]);
            }
        }
        await conn.commit();

        res.status(201).json({ message: `${items.length} transaksi berhasil dicatat`, count: items.length });
    } catch (err) {
        await conn.rollback().catch(() => {});
        res.status(500).json({ error: err.message });
    } finally {
        conn.release();
    }
});

app.put('/api/transactions/clear-reimburse/:monthId', authenticate, async (req, res) => {
    const { monthId } = req.params;
    try {
        const [result] = await db.query(`
            UPDATE transactions
            SET reimburse_paid_at = NOW()
            WHERE user_id = ? AND month_budget_id = ? AND is_reimbursed = 1 AND reimburse_paid_at IS NULL
        `, [req.userId, monthId]);

        res.json({ message: "Semua talangan bulan ini ditandai lunas", count: result.affectedRows });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.put('/api/transactions/:id', authenticate, async (req, res) => {
    const { id } = req.params;
    const { month_budget_id, category_budget_id, type, amount, transaction_date, note, is_reimbursed, reimburse_paid } = req.body;

    if (!amount || amount <= 0 || !['income', 'expense'].includes(type)) {
        return res.status(400).json({ message: "Data tidak valid" });
    }

    try {
        // Find existing transaction to calculate difference for savings if needed
        const [oldTransRows] = await db.query('SELECT * FROM transactions WHERE id = ? AND user_id = ?', [id, req.userId]);
        if (oldTransRows.length === 0) {
            return res.status(404).json({ message: "Transaksi tidak ditemukan atau bukan milik Anda" });
        }
        const oldTrans = oldTransRows[0];

        if (!(await verifyMonthAndCategory(req.userId, month_budget_id, category_budget_id))) {
            return res.status(404).json({ message: "Bulan atau kategori tidak ditemukan atau bukan milik Anda" });
        }

        const [result] = await db.query(`
            UPDATE transactions
            SET month_budget_id = ?, category_budget_id = ?, type = ?, amount = ?, transaction_date = ?, note = ?, is_reimbursed = ?,
                reimburse_paid_at = CASE WHEN ? = 0 OR ? = 0 THEN NULL ELSE COALESCE(reimburse_paid_at, NOW()) END
            WHERE id = ? AND user_id = ?
        `, [month_budget_id, category_budget_id, type, amount, transaction_date, note, is_reimbursed ? 1 : 0,
            is_reimbursed ? 1 : 0, reimburse_paid ? 1 : 0, id, req.userId]);

        // Revert budgets of the old transaction if it was of type 'income'
        if (oldTrans.type === 'income') {
            await db.query(`
                UPDATE category_budgets 
                SET budget_amount = budget_amount - ? 
                WHERE id = ?
            `, [oldTrans.amount, oldTrans.category_budget_id]);

            await db.query(`
                UPDATE month_budgets 
                SET max_budget = max_budget - ? 
                WHERE id = ? AND user_id = ?
            `, [oldTrans.amount, oldTrans.month_budget_id, req.userId]);
        }

        // Apply budgets of the new transaction if it is of type 'income'
        if (type === 'income') {
            await db.query(`
                UPDATE category_budgets 
                SET budget_amount = budget_amount + ? 
                WHERE id = ?
            `, [amount, category_budget_id]);

            await db.query(`
                UPDATE month_budgets 
                SET max_budget = max_budget + ? 
                WHERE id = ? AND user_id = ?
            `, [amount, month_budget_id, req.userId]);
        }

        // Sync with savings if this transaction is linked
        const [historyRows] = await db.query('SELECT * FROM savings_histories WHERE transaction_id = ?', [id]);
        if (historyRows.length > 0) {
            const history = historyRows[0];
            const oldAmount = parseFloat(oldTrans.amount);
            const newAmount = parseFloat(amount);
            const selisih = newAmount - oldAmount;

            // Update savings history
            await db.query('UPDATE savings_histories SET amount_added = ?, note = ? WHERE transaction_id = ?', [newAmount, note, id]);

            // Update savings goal
            await db.query('UPDATE savings_goals SET current_amount = current_amount + ? WHERE id = ?', [selisih, history.savings_goal_id]);
        }

        res.json({ message: "Transaksi berhasil diperbarui" });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.delete('/api/transactions/:id', authenticate, async (req, res) => {
    const { id } = req.params;
    try {
        // Find existing transaction to check type, amount, category, and month
        const [oldTransRows] = await db.query('SELECT * FROM transactions WHERE id = ? AND user_id = ?', [id, req.userId]);
        if (oldTransRows.length === 0) {
            return res.status(404).json({ message: "Transaksi tidak ditemukan atau bukan milik Anda" });
        }
        const oldTrans = oldTransRows[0];

        // Check if there is a linked savings history
        const [historyRows] = await db.query('SELECT * FROM savings_histories WHERE transaction_id = ?', [id]);
        
        const [result] = await db.query('DELETE FROM transactions WHERE id = ? AND user_id = ?', [id, req.userId]);
        if (result.affectedRows === 0) {
            return res.status(404).json({ message: "Transaksi tidak ditemukan atau bukan milik Anda" });
        }

        if (historyRows.length > 0) {
            const history = historyRows[0];
            const amount = parseFloat(history.amount_added);

            // Delete savings history
            await db.query('DELETE FROM savings_histories WHERE transaction_id = ?', [id]);

            // Update savings goal
            await db.query('UPDATE savings_goals SET current_amount = current_amount - ? WHERE id = ?', [amount, history.savings_goal_id]);
        }

        // Subtract from budget if type was income
        if (oldTrans.type === 'income') {
            await db.query(`
                UPDATE category_budgets 
                SET budget_amount = budget_amount - ? 
                WHERE id = ?
            `, [oldTrans.amount, oldTrans.category_budget_id]);

            await db.query(`
                UPDATE month_budgets 
                SET max_budget = max_budget - ? 
                WHERE id = ? AND user_id = ?
            `, [oldTrans.amount, oldTrans.month_budget_id, req.userId]);
        }

        res.json({ message: "Transaksi berhasil dihapus" });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Dashboard Route
app.get('/api/dashboard/:monthId', authenticate, async (req, res) => {
    const { monthId } = req.params;

    try {
        // Langkah 1: Ambil Data Master Bulan Ini
        const [monthRows] = await db.query('SELECT max_budget FROM month_budgets WHERE id = ? AND user_id = ?', [monthId, req.userId]);
        if (monthRows.length === 0) {
            return res.status(404).json({ message: "Bulan budget tidak ditemukan" });
        }
        const max_budget = parseFloat(monthRows[0].max_budget);

        // Langkah 2: Hitung Total Pemasukan & Pengeluaran Sekaligus
        const [transSummary] = await db.query(`
            SELECT 
                SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END) AS total_income,
                SUM(CASE WHEN type = 'expense' AND is_savings = 0 THEN amount ELSE 0 END) AS total_expense,
                SUM(CASE WHEN type = 'expense' AND is_savings = 1 THEN amount ELSE 0 END) AS total_savings
            FROM transactions  
            WHERE month_budget_id = ? AND user_id = ?
        `, [monthId, req.userId]);

        const total_income = parseFloat(transSummary[0].total_income || 0);
        const total_expense = parseFloat(transSummary[0].total_expense || 0);
        // Alokasi ke tabungan dicatat terpisah dan tidak mengurangi sisa budget bulanan
        const total_savings = parseFloat(transSummary[0].total_savings || 0);

        // Langkah 3: Kalkulasi Sisa Budget & Progress
        const sisa_budget = max_budget - total_expense;
        const progress_percentage = max_budget > 0 ? (total_expense / max_budget) * 100 : 0;

        // Langkah 4: Hitung Pengeluaran per Kategori
        const [detail_kategori] = await db.query(`
            SELECT 
                cb.id, 
                cb.name, 
                cb.budget_amount,
                COALESCE(SUM(CASE WHEN t.is_savings = 0 THEN t.amount ELSE 0 END), 0) AS total_spent,
                COALESCE(SUM(CASE WHEN t.is_savings = 1 THEN t.amount ELSE 0 END), 0) AS total_saved
            FROM category_budgets cb
            LEFT JOIN transactions t ON cb.id = t.category_budget_id AND t.type = 'expense'
            WHERE cb.month_budget_id = ?
            GROUP BY cb.id, cb.name, cb.budget_amount
            ORDER BY total_spent DESC
        `, [monthId]);

        // Memproses hasil kategori
        const kategori_terboros = detail_kategori.length > 0 && parseFloat(detail_kategori[0].total_spent) > 0 
            ? { name: detail_kategori[0].name, total_spent: parseFloat(detail_kategori[0].total_spent) }
            : null;

        const kategori_over_budget = detail_kategori.filter(cat => parseFloat(cat.total_spent) > parseFloat(cat.budget_amount));

        // Langkah 5: Gabungkan dan Kembalikan Response JSON
        res.json({
            month_budget_id: parseInt(monthId),
            max_budget,
            total_income,
            total_expense,
            total_savings,
            sisa_budget,
            progress_percentage,
            kategori_terboros,
            kategori_over_budget,
            detail_kategori: detail_kategori.map(cat => ({
                ...cat,
                budget_amount: parseFloat(cat.budget_amount),
                total_spent: parseFloat(cat.total_spent),
                total_saved: parseFloat(cat.total_saved)
            }))
        });

    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Savings Goals Routes
app.get('/api/savings', authenticate, async (req, res) => {
    try {
        const [rows] = await db.query('SELECT * FROM savings_goals WHERE user_id = ? ORDER BY created_at DESC', [req.userId]);
        const savings = rows.map(item => ({
            ...item,
            target_amount: parseFloat(item.target_amount),
            current_amount: parseFloat(item.current_amount),
            progress_percentage: parseFloat(item.target_amount) > 0
                ? (parseFloat(item.current_amount) / parseFloat(item.target_amount)) * 100
                : 0
        }));
        res.json(savings);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/savings', authenticate, async (req, res) => {
    const { name, target_amount, deadline } = req.body;
    try {
        await db.query('INSERT INTO savings_goals (user_id, name, target_amount, deadline) VALUES (?, ?, ?, ?)', [req.userId, name, target_amount, deadline]);
        res.status(201).json({ message: "Savings goal berhasil dibuat" });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.put('/api/savings/:id', authenticate, async (req, res) => {
    const { id } = req.params;
    const { name, target_amount, deadline } = req.body;
    try {
        const [result] = await db.query('UPDATE savings_goals SET name = ?, target_amount = ?, deadline = ? WHERE id = ? AND user_id = ?', [name, target_amount, deadline, id, req.userId]);
        if (result.affectedRows === 0) {
            return res.status(404).json({ message: "Goal tidak ditemukan atau bukan milik Anda" });
        }
        res.json({ message: "Savings goal berhasil diperbarui" });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Tanggal riwayat tabungan (YYYY-MM-DD) dari user; jam diisi jam saat ini
const isValidDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(new Date(s).getTime());

app.post('/api/savings/:id/add', authenticate, async (req, res) => {
    const { id } = req.params;
    const { amount_added, note, history_date } = req.body;
    try {
        // 1. Validasi kepemilikan
        const [rows] = await db.query('SELECT * FROM savings_goals WHERE id = ? AND user_id = ?', [id, req.userId]);
        if (rows.length === 0) {
            return res.status(404).json({ message: "Goal tidak ditemukan atau bukan milik Anda" });
        }

        const type = amount_added >= 0 ? 'nabung' : 'tarik';

        // 2. Insert riwayat
        if (isValidDate(history_date)) {
            await db.query("INSERT INTO savings_histories (savings_goal_id, amount_added, type, note, created_at) VALUES (?, ?, ?, ?, TIMESTAMP(?, CURTIME()))", [id, amount_added, type, note, history_date]);
        } else {
            await db.query('INSERT INTO savings_histories (savings_goal_id, amount_added, type, note) VALUES (?, ?, ?, ?)', [id, amount_added, type, note]);
        }

        // 3. Update total di tabel utama (Atomic Update)
        await db.query('UPDATE savings_goals SET current_amount = current_amount + ? WHERE id = ?', [amount_added, id]);

        res.json({ message: amount_added >= 0 ? "Tabungan berhasil ditambahkan" : "Saldo berhasil ditarik" });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/savings/:id/history', authenticate, async (req, res) => {
    const { id } = req.params;
    try {
        // 1. Validasi kepemilikan
        const [goalRows] = await db.query('SELECT * FROM savings_goals WHERE id = ? AND user_id = ?', [id, req.userId]);
        if (goalRows.length === 0) {
            return res.status(404).json({ message: "Goal tidak ditemukan atau bukan milik Anda" });
        }

        // 2. Ambil riwayat
        const [rows] = await db.query('SELECT * FROM savings_histories WHERE savings_goal_id = ? ORDER BY created_at DESC', [id]);
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.put('/api/savings/:id/complete', authenticate, async (req, res) => {
    const { id } = req.params;
    try {
        const [result] = await db.query('UPDATE savings_goals SET is_completed = true WHERE id = ? AND user_id = ?', [id, req.userId]);
        if (result.affectedRows === 0) {
            return res.status(404).json({ message: "Goal tidak ditemukan atau bukan milik Anda" });
        }
        res.json({ message: "Goal berhasil diselesaikan" });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.delete('/api/savings/:id', authenticate, async (req, res) => {
    const { id } = req.params;
    try {
        const [goalRows] = await db.query('SELECT id FROM savings_goals WHERE id = ? AND user_id = ?', [id, req.userId]);
        if (goalRows.length === 0) {
            return res.status(404).json({ message: "Goal tidak ditemukan atau bukan milik Anda" });
        }

        // Transaksi "Alokasi savings" yang terhubung ke goal ini ikut dihapus,
        // supaya tidak tertinggal sebagai pengeluaran tanpa tujuan.
        const [linked] = await db.query('SELECT transaction_id FROM savings_histories WHERE savings_goal_id = ? AND transaction_id IS NOT NULL', [id]);
        const transactionIds = linked.map(h => h.transaction_id);
        if (transactionIds.length > 0) {
            await db.query('DELETE FROM transactions WHERE id IN (?) AND user_id = ?', [transactionIds, req.userId]);
        }

        await db.query('DELETE FROM savings_goals WHERE id = ? AND user_id = ?', [id, req.userId]);
        res.json({ message: "Goal berhasil dihapus", deleted_transactions: transactionIds.length });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Savings Histories Routes
app.put('/api/savings-history/:id', authenticate, async (req, res) => {
    const { id } = req.params;
    const { amount_added, note, type, history_date } = req.body;
    try {
        const [rows] = await db.query('SELECT * FROM savings_histories WHERE id = ?', [id]);
        if (rows.length === 0) {
            return res.status(404).json({ message: "Riwayat tidak ditemukan" });
        }
        const oldHistory = rows[0];

        const [goalRows] = await db.query('SELECT * FROM savings_goals WHERE id = ? AND user_id = ?', [oldHistory.savings_goal_id, req.userId]);
        if (goalRows.length === 0) {
            return res.status(403).json({ message: "Anda tidak berhak mengakses riwayat ini" });
        }

        const oldAmount = parseFloat(oldHistory.amount_added);
        const newAmount = parseFloat(amount_added);
        const selisih = newAmount - oldAmount;

        await db.query('UPDATE savings_histories SET amount_added = ?, note = ?, type = ? WHERE id = ?', [newAmount, note, type || oldHistory.type, id]);
        if (isValidDate(history_date)) {
            // ganti tanggalnya saja, jam tetap
            await db.query('UPDATE savings_histories SET created_at = TIMESTAMP(?, TIME(created_at)) WHERE id = ?', [history_date, id]);
            if (oldHistory.transaction_id) {
                await db.query('UPDATE transactions SET transaction_date = ? WHERE id = ? AND user_id = ?', [history_date, oldHistory.transaction_id, req.userId]);
            }
        }

        await db.query('UPDATE savings_goals SET current_amount = current_amount + ? WHERE id = ?', [selisih, oldHistory.savings_goal_id]);

        if (oldHistory.transaction_id) {
            await db.query('UPDATE transactions SET amount = ?, note = ? WHERE id = ? AND user_id = ?', [newAmount, note, oldHistory.transaction_id, req.userId]);
        }

        res.json({ message: "Riwayat tabungan berhasil diperbarui" });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.delete('/api/savings-history/:id', authenticate, async (req, res) => {
    const { id } = req.params;
    try {
        const [rows] = await db.query('SELECT * FROM savings_histories WHERE id = ?', [id]);
        if (rows.length === 0) {
            return res.status(404).json({ message: "Riwayat tidak ditemukan" });
        }
        const history = rows[0];

        const [goalRows] = await db.query('SELECT * FROM savings_goals WHERE id = ? AND user_id = ?', [history.savings_goal_id, req.userId]);
        if (goalRows.length === 0) {
            return res.status(403).json({ message: "Anda tidak berhak mengakses riwayat ini" });
        }

        await db.query('DELETE FROM savings_histories WHERE id = ?', [id]);

        const amount = parseFloat(history.amount_added);
        await db.query('UPDATE savings_goals SET current_amount = current_amount - ? WHERE id = ?', [amount, history.savings_goal_id]);

        if (history.transaction_id) {
            await db.query('DELETE FROM transactions WHERE id = ? AND user_id = ?', [history.transaction_id, req.userId]);
        }

        res.json({ message: "Riwayat tabungan berhasil dihapus" });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});
