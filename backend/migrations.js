// Skema database & migrasi.
// Dipanggil sekali saat server start. Setiap migrasi v2 dicatat di tabel schema_migrations,
// jadi aman dijalankan berulang (tidak ada langkah yang jalan dua kali).
const db = require('./db');
const { guessStyle, seedDefaultCategories } = require('./lib/categoryDefaults');
const { ensurePersonalSpace } = require('./lib/spaces');

const columnExists = async (table, column) => {
    const [rows] = await db.query(`SHOW COLUMNS FROM \`${table}\` LIKE ?`, [column]);
    return rows.length > 0;
};

const indexExists = async (table, indexName) => {
    const [rows] = await db.query(`SHOW INDEX FROM \`${table}\` WHERE Key_name = ?`, [indexName]);
    return rows.length > 0;
};

const addColumnIfNotExist = async (table, column, def) => {
    if (!(await columnExists(table, column))) {
        await db.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${def}`);
        console.log(`[migrasi] kolom ${table}.${column} ditambahkan`);
    }
};

const addIndexIfNotExist = async (table, indexName, ddl) => {
    if (!(await indexExists(table, indexName))) {
        await db.query(`ALTER TABLE \`${table}\` ADD ${ddl}`);
    }
};

// ---------------- Skema v1 (sebelum kategori permanen) ----------------
async function baseSchema() {
    await db.query(`
        CREATE TABLE IF NOT EXISTS notes (
            id INT AUTO_INCREMENT PRIMARY KEY,
            title VARCHAR(255) NOT NULL,
            content TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )`);
    await db.query(`
        CREATE TABLE IF NOT EXISTS users (
            id INT AUTO_INCREMENT PRIMARY KEY,
            username VARCHAR(255) NOT NULL UNIQUE,
            password VARCHAR(255) NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )`);
    await db.query(`
        CREATE TABLE IF NOT EXISTS sessions (
            id VARCHAR(255) PRIMARY KEY,
            user_id INT NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )`);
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
        )`);
    await db.query(`
        CREATE TABLE IF NOT EXISTS category_budgets (
            id INT AUTO_INCREMENT PRIMARY KEY,
            month_budget_id INT NOT NULL,
            name VARCHAR(255) NOT NULL,
            budget_amount DECIMAL(15,2) NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (month_budget_id) REFERENCES month_budgets(id) ON DELETE CASCADE
        )`);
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
        )`);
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
        )`);
    await db.query(`
        CREATE TABLE IF NOT EXISTS savings_histories (
            id INT AUTO_INCREMENT PRIMARY KEY,
            savings_goal_id INT NOT NULL,
            amount_added DECIMAL(15,2) NOT NULL,
            type ENUM('nabung', 'tarik') DEFAULT 'nabung',
            note TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (savings_goal_id) REFERENCES savings_goals(id) ON DELETE CASCADE
        )`);

    // Kolom-kolom yang ditambahkan selama v1
    await addColumnIfNotExist('savings_histories', 'type', "ENUM('nabung', 'tarik') DEFAULT 'nabung'");
    await addColumnIfNotExist('savings_histories', 'note', 'TEXT');
    await addColumnIfNotExist('transactions', 'is_reimbursed', 'TINYINT(1) DEFAULT 0');
    await addColumnIfNotExist('savings_histories', 'transaction_id', 'INT NULL');
    await addColumnIfNotExist('notes', 'user_id', 'INT NULL');
    const hadSavingsFlag = await columnExists('transactions', 'is_savings');
    await addColumnIfNotExist('transactions', 'is_savings', 'TINYINT(1) DEFAULT 0');
    if (!hadSavingsFlag) {
        await db.query('UPDATE transactions SET is_savings = 1 WHERE id IN (SELECT transaction_id FROM savings_histories WHERE transaction_id IS NOT NULL)');
    }
    await addColumnIfNotExist('transactions', 'reimburse_paid_at', 'DATETIME NULL');
    await addColumnIfNotExist('users', 'period_start_day', 'TINYINT NULL');
}

// ---------------- Migrasi v2 ----------------
const applied = async (name) => {
    const [rows] = await db.query('SELECT name FROM schema_migrations WHERE name = ?', [name]);
    return rows.length > 0;
};
const markApplied = (name) => db.query('INSERT INTO schema_migrations (name) VALUES (?)', [name]);

// Tabel & kolom baru. Semua langkah idempotent (dicek dulu), karena DDL MySQL tidak bisa di-rollback.
async function v2Schema() {
    await db.query(`
        CREATE TABLE IF NOT EXISTS categories (
            id INT AUTO_INCREMENT PRIMARY KEY,
            user_id INT NOT NULL,
            type ENUM('expense', 'income') NOT NULL DEFAULT 'expense',
            name VARCHAR(100) NOT NULL,
            icon VARCHAR(50) NOT NULL DEFAULT 'tag',
            color VARCHAR(20) NOT NULL DEFAULT 'slate',
            sort_order INT NOT NULL DEFAULT 0,
            archived_at DATETIME NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY uniq_user_type_name (user_id, type, name),
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )`);
    await db.query(`
        CREATE TABLE IF NOT EXISTS wallets (
            id INT AUTO_INCREMENT PRIMARY KEY,
            user_id INT NOT NULL,
            name VARCHAR(100) NOT NULL,
            kind ENUM('cash', 'bank', 'ewallet', 'credit') NOT NULL DEFAULT 'cash',
            initial_balance DECIMAL(15,2) NOT NULL DEFAULT 0,
            icon VARCHAR(50) NOT NULL DEFAULT 'wallet',
            color VARCHAR(20) NOT NULL DEFAULT 'green',
            sort_order INT NOT NULL DEFAULT 0,
            archived_at DATETIME NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )`);
    await db.query(`
        CREATE TABLE IF NOT EXISTS debts (
            id INT AUTO_INCREMENT PRIMARY KEY,
            user_id INT NOT NULL,
            direction ENUM('piutang', 'utang') NOT NULL,
            person VARCHAR(191) NULL,
            amount DECIMAL(15,2) NOT NULL,
            note TEXT,
            debt_date DATE NOT NULL,
            due_date DATE NULL,
            wallet_id INT NULL,
            source_transaction_id INT NULL,
            settled_at DATETIME NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY uniq_source_tx (source_transaction_id),
            KEY idx_user_dir (user_id, direction),
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )`);
    await db.query(`
        CREATE TABLE IF NOT EXISTS debt_payments (
            id INT AUTO_INCREMENT PRIMARY KEY,
            debt_id INT NOT NULL,
            amount DECIMAL(15,2) NOT NULL,
            pay_date DATE NOT NULL,
            wallet_id INT NULL,
            note TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (debt_id) REFERENCES debts(id) ON DELETE CASCADE
        )`);
    await db.query(`
        CREATE TABLE IF NOT EXISTS transaction_templates (
            id INT AUTO_INCREMENT PRIMARY KEY,
            user_id INT NOT NULL,
            name VARCHAR(191) NOT NULL,
            type ENUM('expense', 'income') NOT NULL DEFAULT 'expense',
            amount DECIMAL(15,2) NULL,
            category_id INT NULL,
            wallet_id INT NULL,
            sort_order INT NOT NULL DEFAULT 0,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )`);
    await db.query(`
        CREATE TABLE IF NOT EXISTS bills (
            id INT AUTO_INCREMENT PRIMARY KEY,
            user_id INT NOT NULL,
            name VARCHAR(191) NOT NULL,
            amount DECIMAL(15,2) NOT NULL,
            category_id INT NULL,
            wallet_id INT NULL,
            frequency ENUM('monthly', 'yearly') NOT NULL DEFAULT 'monthly',
            day_of_month TINYINT NOT NULL,
            month_of_year TINYINT NULL,
            start_date DATE NOT NULL,
            last_paid_cycle VARCHAR(7) NULL,
            last_paid_on DATE NULL,
            active TINYINT(1) NOT NULL DEFAULT 1,
            note TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )`);

    await addColumnIfNotExist('category_budgets', 'category_id', 'INT NULL');
    await addIndexIfNotExist('category_budgets', 'idx_cb_category', 'INDEX idx_cb_category (category_id)');

    await addColumnIfNotExist('transactions', 'category_id', 'INT NULL');
    await addColumnIfNotExist('transactions', 'wallet_id', 'INT NULL');
    await addColumnIfNotExist('transactions', 'to_wallet_id', 'INT NULL');
    await addColumnIfNotExist('transactions', 'debt_id', 'INT NULL');
    await addIndexIfNotExist('transactions', 'idx_tx_category', 'INDEX idx_tx_category (category_id)');
    await addIndexIfNotExist('transactions', 'idx_tx_user_date', 'INDEX idx_tx_user_date (user_id, transaction_date)');
    await addIndexIfNotExist('transactions', 'idx_tx_wallet', 'INDEX idx_tx_wallet (wallet_id)');

    // Tipe transfer antar dompet
    const [typeCol] = await db.query("SHOW COLUMNS FROM transactions LIKE 'type'");
    if (!/transfer/.test(typeCol[0].Type)) {
        await db.query("ALTER TABLE transactions MODIFY type ENUM('income', 'expense', 'transfer') NOT NULL");
    }

    // category_budget_id lama tidak dipakai lagi: lepas FK CASCADE-nya (supaya menghapus jatah budget
    // tidak ikut menghapus transaksi) dan izinkan NULL.
    const [fks] = await db.query(`
        SELECT CONSTRAINT_NAME FROM information_schema.KEY_COLUMN_USAGE
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'transactions'
          AND COLUMN_NAME = 'category_budget_id' AND REFERENCED_TABLE_NAME IS NOT NULL`);
    for (const fk of fks) {
        await db.query(`ALTER TABLE transactions DROP FOREIGN KEY \`${fk.CONSTRAINT_NAME}\``);
    }
    const [cbCol] = await db.query("SHOW COLUMNS FROM transactions LIKE 'category_budget_id'");
    if (cbCol[0].Null === 'NO') {
        await db.query('ALTER TABLE transactions MODIFY category_budget_id INT NULL');
    }

    await addColumnIfNotExist('users', 'quick_chips', 'TEXT NULL');
    await addColumnIfNotExist('users', 'default_wallet_id', 'INT NULL');
}

// Pindahkan data lama ke model kategori permanen. Dijalankan dalam satu DB transaction.
async function v2Data() {
    const conn = await db.getConnection();
    const summary = { users: 0, expense_categories: 0, income_categories: 0, transactions: 0, debts: 0 };
    try {
        await conn.beginTransaction();
        const [users] = await conn.query('SELECT id FROM users');

        for (const { id: userId } of users) {
            summary.users++;
            const [existingCats] = await conn.query('SELECT id, type, name FROM categories WHERE user_id = ?', [userId]);
            const catKey = (type, name) => `${type}|${String(name).trim().toLowerCase()}`;
            const catMap = new Map(existingCats.map(c => [catKey(c.type, c.name), c.id]));
            let order = existingCats.length;

            const getOrCreateCategory = async (type, rawName) => {
                const name = String(rawName || '').trim().slice(0, 100) || 'Lainnya';
                const key = catKey(type, name);
                if (catMap.has(key)) return catMap.get(key);
                const { icon, color } = guessStyle(name, type);
                const [r] = await conn.query(
                    'INSERT INTO categories (user_id, type, name, icon, color, sort_order) VALUES (?, ?, ?, ?, ?, ?)',
                    [userId, type, name, icon, color, order++]
                );
                catMap.set(key, r.insertId);
                summary[type === 'income' ? 'income_categories' : 'expense_categories']++;
                return r.insertId;
            };

            // 1. Kategori pengeluaran permanen dari nama kategori lama (urut kemunculan pertama;
            //    nama tampilan diambil dari kemunculan terbaru)
            const [cbs] = await conn.query(`
                SELECT cb.id, cb.name, cb.month_budget_id, cb.created_at FROM category_budgets cb
                JOIN month_budgets mb ON mb.id = cb.month_budget_id
                WHERE mb.user_id = ? ORDER BY cb.created_at ASC, cb.id ASC`, [userId]);
            const latestName = new Map();
            for (const cb of cbs) latestName.set(String(cb.name).trim().toLowerCase(), cb.name);
            const cbToCat = new Map();
            for (const cb of cbs) {
                const catId = await getOrCreateCategory('expense', latestName.get(String(cb.name).trim().toLowerCase()));
                cbToCat.set(cb.id, catId);
            }

            // 2. Kembalikan angka budget ke rencana asli: dulu pemasukan menambah budget kategori & bulan.
            const [incByCb] = await conn.query(`
                SELECT category_budget_id AS cb, SUM(amount) AS total FROM transactions
                WHERE user_id = ? AND type = 'income' AND category_budget_id IS NOT NULL AND category_id IS NULL
                GROUP BY category_budget_id`, [userId]);
            for (const r of incByCb) {
                await conn.query('UPDATE category_budgets SET budget_amount = GREATEST(budget_amount - ?, 0) WHERE id = ?', [r.total, r.cb]);
            }
            const [incByMonth] = await conn.query(`
                SELECT month_budget_id AS mb, SUM(amount) AS total FROM transactions
                WHERE user_id = ? AND type = 'income' AND category_id IS NULL
                GROUP BY month_budget_id`, [userId]);
            for (const r of incByMonth) {
                await conn.query('UPDATE month_budgets SET max_budget = GREATEST(max_budget - ?, 0) WHERE id = ? AND user_id = ?', [r.total, r.mb, userId]);
            }

            // 3. Hubungkan jatah budget lama ke kategori permanen
            for (const [cbId, catId] of cbToCat) {
                await conn.query('UPDATE category_budgets SET category_id = ? WHERE id = ?', [catId, cbId]);
            }

            // 4. Transaksi pengeluaran -> kategori permanen
            const [expTx] = await conn.query(`
                SELECT id, category_budget_id FROM transactions
                WHERE user_id = ? AND type = 'expense' AND category_id IS NULL`, [userId]);
            for (const t of expTx) {
                const catId = cbToCat.get(t.category_budget_id) || await getOrCreateCategory('expense', 'Lainnya');
                await conn.query('UPDATE transactions SET category_id = ? WHERE id = ?', [catId, t.id]);
                summary.transactions++;
            }

            // 5. Transaksi pemasukan -> kategori pemasukan dengan nama yang sama
            const [incTx] = await conn.query(`
                SELECT t.id, cb.name FROM transactions t
                LEFT JOIN category_budgets cb ON cb.id = t.category_budget_id
                WHERE t.user_id = ? AND t.type = 'income' AND t.category_id IS NULL`, [userId]);
            for (const t of incTx) {
                const name = t.name ? latestName.get(String(t.name).trim().toLowerCase()) || t.name : 'Pemasukan lain';
                const catId = await getOrCreateCategory('income', name);
                await conn.query('UPDATE transactions SET category_id = ? WHERE id = ?', [catId, t.id]);
                summary.transactions++;
            }

            // 6. Gabungkan jatah ganda (nama sama di bulan yang sama) jadi satu baris
            const [dups] = await conn.query(`
                SELECT cb.month_budget_id, cb.category_id, MIN(cb.id) AS keep_id, SUM(cb.budget_amount) AS total, COUNT(*) AS n
                FROM category_budgets cb JOIN month_budgets mb ON mb.id = cb.month_budget_id
                WHERE mb.user_id = ? AND cb.category_id IS NOT NULL
                GROUP BY cb.month_budget_id, cb.category_id HAVING COUNT(*) > 1`, [userId]);
            for (const d of dups) {
                await conn.query('UPDATE category_budgets SET budget_amount = ? WHERE id = ?', [d.total, d.keep_id]);
                await conn.query('DELETE FROM category_budgets WHERE month_budget_id = ? AND category_id = ? AND id <> ?', [d.month_budget_id, d.category_id, d.keep_id]);
            }

            // 7. Talangan lama -> piutang
            const [talangan] = await conn.query(`
                SELECT id, amount, transaction_date, note, reimburse_paid_at FROM transactions
                WHERE user_id = ? AND is_reimbursed = 1 AND debt_id IS NULL`, [userId]);
            for (const t of talangan) {
                const [r] = await conn.query(`
                    INSERT INTO debts (user_id, direction, person, amount, note, debt_date, source_transaction_id, settled_at)
                    VALUES (?, 'piutang', NULL, ?, ?, ?, ?, ?)`,
                    [userId, t.amount, t.note, t.transaction_date, t.id, t.reimburse_paid_at]);
                await conn.query('UPDATE transactions SET debt_id = ? WHERE id = ?', [r.insertId, t.id]);
                summary.debts++;
            }

            // 8. Kategori bawaan untuk yang belum punya
            const [[counts]] = await conn.query(`
                SELECT SUM(type = 'expense') AS exp, SUM(type = 'income') AS inc FROM categories WHERE user_id = ?`, [userId]);
            await seedDefaultCategories(conn, userId, { expense: !Number(counts.exp), income: !Number(counts.inc) });
        }

        await conn.commit();
    } catch (err) {
        await conn.rollback().catch(() => {});
        throw err;
    } finally {
        conn.release();
    }

    // Setelah data rapi: satu jatah per kategori per periode
    await addIndexIfNotExist('category_budgets', 'uniq_period_category', 'UNIQUE KEY uniq_period_category (month_budget_id, category_id)');
    return summary;
}

// Ruang bersama (Keluarga). Semua data lama masuk ke ruang "Pribadi" pemiliknya.
const SPACE_TABLES = ['categories', 'month_budgets', 'transactions', 'savings_goals', 'bills', 'transaction_templates'];

async function v3Spaces() {
    await db.query(`
        CREATE TABLE IF NOT EXISTS spaces (
            id INT AUTO_INCREMENT PRIMARY KEY,
            name VARCHAR(100) NOT NULL,
            kind ENUM('personal', 'shared') NOT NULL DEFAULT 'shared',
            owner_user_id INT NOT NULL,
            invite_code VARCHAR(16) NULL,
            period_start_day TINYINT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY uniq_invite (invite_code),
            KEY idx_owner_kind (owner_user_id, kind),
            FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE
        )`);
    await db.query(`
        CREATE TABLE IF NOT EXISTS space_members (
            space_id INT NOT NULL,
            user_id INT NOT NULL,
            role ENUM('owner', 'member') NOT NULL DEFAULT 'member',
            joined_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (space_id, user_id),
            KEY idx_member_user (user_id),
            FOREIGN KEY (space_id) REFERENCES spaces(id) ON DELETE CASCADE,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )`);
    await addColumnIfNotExist('users', 'last_space_id', 'INT NULL');
    for (const t of SPACE_TABLES) {
        await addColumnIfNotExist(t, 'space_id', 'INT NULL');
        await addIndexIfNotExist(t, `idx_${t}_space`, `INDEX idx_${t}_space (space_id)`);
    }

    // Ruang pribadi untuk setiap user & isi space_id data lama
    const [users] = await db.query('SELECT id FROM users');
    for (const { id } of users) {
        const space = await ensurePersonalSpace(db, id);
        for (const t of SPACE_TABLES) {
            await db.query(`UPDATE \`${t}\` SET space_id = ? WHERE user_id = ? AND space_id IS NULL`, [space.id, id]);
        }
    }

    // Kunci unik pindah dari per-user ke per-ruang (indeks user_id dibuat dulu karena dipakai foreign key)
    await addIndexIfNotExist('month_budgets', 'idx_mb_user', 'INDEX idx_mb_user (user_id)');
    if (await indexExists('month_budgets', 'unique_month_year_user')) await db.query('ALTER TABLE month_budgets DROP INDEX unique_month_year_user');
    await addIndexIfNotExist('month_budgets', 'uniq_space_month', 'UNIQUE KEY uniq_space_month (space_id, month, year)');
    await addIndexIfNotExist('categories', 'idx_cat_user', 'INDEX idx_cat_user (user_id)');
    if (await indexExists('categories', 'uniq_user_type_name')) await db.query('ALTER TABLE categories DROP INDEX uniq_user_type_name');
    await addIndexIfNotExist('categories', 'uniq_space_type_name', 'UNIQUE KEY uniq_space_type_name (space_id, type, name)');
    return { users: users.length };
}

async function runMigrations() {
    await baseSchema();
    await db.query(`
        CREATE TABLE IF NOT EXISTS schema_migrations (
            name VARCHAR(100) PRIMARY KEY,
            applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )`);

    if (!(await applied('v2_001_schema'))) {
        await v2Schema();
        await markApplied('v2_001_schema');
        console.log('[migrasi] v2_001_schema selesai');
    }
    if (!(await applied('v2_002_data'))) {
        const summary = await v2Data();
        await markApplied('v2_002_data');
        console.log('[migrasi] v2_002_data selesai:', JSON.stringify(summary));
    }
    if (!(await applied('v2_003_spaces'))) {
        const summary = await v3Spaces();
        await markApplied('v2_003_spaces');
        console.log('[migrasi] v2_003_spaces selesai:', JSON.stringify(summary));
    }
}

module.exports = { runMigrations };
