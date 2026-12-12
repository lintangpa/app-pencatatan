const express = require('express');
const cors = require('cors');
require('dotenv').config();

const { runMigrations } = require('./migrations');

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json({ limit: '1mb' }));

// Request ditahan sampai migrasi database selesai; kalau migrasi gagal, jawab 503 (bukan data rusak)
let dbReady = false;
let dbError = null;
app.use('/api', (req, res, next) => {
    if (dbReady) return next();
    if (dbError) return res.status(503).json({ message: "Server sedang bermasalah dengan database. Coba lagi nanti.", error: dbError });
    return res.status(503).json({ message: "Server sedang menyiapkan database, coba lagi sebentar." });
});

app.use('/api', require('./routes/users'));
app.use('/api/notes', require('./routes/notes'));
app.use('/api/spaces', require('./routes/spaces'));
app.use('/api/categories', require('./routes/categories'));
app.use('/api/periods', require('./routes/periods'));
app.use('/api/transactions', require('./routes/transactions'));
app.use('/api/stats', require('./routes/stats'));
app.use('/api/templates', require('./routes/templates'));
app.use('/api/bills', require('./routes/bills'));
app.use('/api/debts', require('./routes/debts'));
app.use('/api', require('./routes/savings'));
app.use('/api', require('./routes/wallets'));

app.use('/api', (req, res) => res.status(404).json({ message: "Endpoint tidak ditemukan" }));

runMigrations()
    .then(() => {
        dbReady = true;
        console.log('Database siap');
    })
    .catch((err) => {
        dbError = err.message || String(err);
        console.error('Migrasi database GAGAL:', err);
    });

app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});
