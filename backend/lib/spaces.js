// Ruang (space): "Pribadi" milik satu user, atau ruang bersama (Keluarga, Kos, dll.).
// Transaksi, kategori, budget, tagihan, tabungan & favorit milik ruang; dompet & utang-piutang milik user.
const crypto = require('crypto');
const { seedDefaultCategories } = require('./categoryDefaults');

const newInviteCode = () => crypto.randomBytes(5).toString('base64url').replace(/[-_]/g, 'x').slice(0, 7).toUpperCase();

// Ruang pribadi user (dibuat bila belum ada)
async function ensurePersonalSpace(conn, userId) {
    const [rows] = await conn.query("SELECT * FROM spaces WHERE owner_user_id = ? AND kind = 'personal' LIMIT 1", [userId]);
    if (rows[0]) return rows[0];
    const [r] = await conn.query("INSERT INTO spaces (name, kind, owner_user_id) VALUES ('Pribadi', 'personal', ?)", [userId]);
    await conn.query("INSERT IGNORE INTO space_members (space_id, user_id, role) VALUES (?, ?, 'owner')", [r.insertId, userId]);
    const [again] = await conn.query('SELECT * FROM spaces WHERE id = ?', [r.insertId]);
    return again[0];
}

async function createSharedSpace(conn, userId, name) {
    let code = newInviteCode();
    for (let i = 0; i < 5; i++) {
        const [dup] = await conn.query('SELECT id FROM spaces WHERE invite_code = ?', [code]);
        if (!dup[0]) break;
        code = newInviteCode();
    }
    const [r] = await conn.query("INSERT INTO spaces (name, kind, owner_user_id, invite_code, period_start_day) VALUES (?, 'shared', ?, ?, 1)", [name, userId, code]);
    await conn.query("INSERT INTO space_members (space_id, user_id, role) VALUES (?, ?, 'owner')", [r.insertId, userId]);
    await seedDefaultCategories(conn, userId, { spaceId: r.insertId });
    return r.insertId;
}

module.exports = { ensurePersonalSpace, createSharedSpace, newInviteCode };
