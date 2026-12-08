// Kategori bawaan & tebakan ikon/warna dari nama kategori.
// Ikon = nama ikon lucide (kebab-case), warna = kunci palet di frontend/src/lib/categories.js.

const DEFAULT_EXPENSE = [
    ['Makan', 'utensils', 'orange'],
    ['Kopi & Jajan', 'coffee', 'amber'],
    ['Transportasi', 'bike', 'blue'],
    ['Belanja', 'shopping-basket', 'green'],
    ['Tagihan', 'receipt', 'purple'],
    ['Pulsa & Internet', 'wifi', 'teal'],
    ['Kesehatan', 'heart-pulse', 'red'],
    ['Hiburan', 'clapperboard', 'pink'],
    ['Pendidikan', 'graduation-cap', 'indigo'],
    ['Rumah', 'house', 'slate'],
    ['Sedekah', 'hand-heart', 'green'],
    ['Lainnya', 'ellipsis', 'slate'],
];

const DEFAULT_INCOME = [
    ['Gaji', 'wallet', 'green'],
    ['Bonus', 'gift', 'purple'],
    ['Pemasukan lain', 'circle-plus', 'teal'],
];

// [pola, ikon, warna] — dicek berurutan
const GUESS = [
    [/makan|food|resto|warteg|nasi|kuliner/i, 'utensils', 'orange'],
    [/kopi|coffee|jajan|snack|cemil/i, 'coffee', 'amber'],
    [/bensin|bbm|fuel/i, 'fuel', 'red'],
    [/transport|ojol|ojek|grab|gojek|parkir|tol|kendaraan|motor|mobil/i, 'bike', 'blue'],
    [/belanja|groceries|indomaret|alfamart|minimarket|pasar|dapur/i, 'shopping-basket', 'green'],
    [/tagihan|listrik|pln|air|pdam|bill/i, 'receipt', 'purple'],
    [/pulsa|internet|wifi|kuota|data/i, 'wifi', 'teal'],
    [/sehat|obat|dokter|apotek|rumah sakit|klinik/i, 'heart-pulse', 'red'],
    [/hiburan|nonton|film|bioskop|game|streaming|netflix|spotify/i, 'clapperboard', 'pink'],
    [/didik|sekolah|kuliah|kursus|buku/i, 'graduation-cap', 'indigo'],
    [/rumah|kos|kontrakan|sewa/i, 'house', 'slate'],
    [/tabung|saving|invest|emas|reksa/i, 'piggy-bank', 'purple'],
    [/sedekah|zakat|infak|amal|donasi/i, 'hand-heart', 'green'],
    [/baju|fashion|pakaian|sepatu/i, 'shirt', 'pink'],
    [/hadiah|kado|gift/i, 'gift', 'purple'],
    [/anak|bayi|keluarga|ortu|orang tua/i, 'baby', 'amber'],
    [/hewan|kucing|anjing|anabul|pet/i, 'paw-print', 'amber'],
    [/olahraga|gym|fitness|futsal|badminton/i, 'dumbbell', 'teal'],
    [/cicil|kredit|hutang|utang|pinjam/i, 'credit-card', 'red'],
    [/gaji|salary|payroll/i, 'wallet', 'green'],
    [/bonus|thr/i, 'gift', 'purple'],
];

const guessStyle = (name, type = 'expense') => {
    for (const [re, icon, color] of GUESS) if (re.test(name)) return { icon, color };
    return type === 'income' ? { icon: 'circle-plus', color: 'teal' } : { icon: 'tag', color: 'slate' };
};

// Isi kategori bawaan untuk user (yang belum ada saja)
// Isi kategori bawaan untuk sebuah ruang (yang belum ada saja). Tanpa spaceId: sebelum migrasi ruang (v2_002).
const seedDefaultCategories = async (conn, userId, { expense = true, income = true, spaceId = null } = {}) => {
    const rows = [];
    if (expense) DEFAULT_EXPENSE.forEach(([n, i, c], idx) => rows.push([userId, 'expense', n, i, c, idx]));
    if (income) DEFAULT_INCOME.forEach(([n, i, c], idx) => rows.push([userId, 'income', n, i, c, idx]));
    if (rows.length === 0) return;
    if (spaceId) {
        await conn.query('INSERT IGNORE INTO categories (user_id, type, name, icon, color, sort_order, space_id) VALUES ?', [rows.map((r) => [...r, spaceId])]);
    } else {
        await conn.query('INSERT IGNORE INTO categories (user_id, type, name, icon, color, sort_order) VALUES ?', [rows]);
    }
};

module.exports = { DEFAULT_EXPENSE, DEFAULT_INCOME, guessStyle, seedDefaultCategories };
