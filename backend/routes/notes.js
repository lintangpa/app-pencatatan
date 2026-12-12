const express = require('express');
const db = require('../db');
const { authenticate } = require('../lib/auth');
const { route, HttpError } = require('../lib/helpers');

const router = express.Router();
router.use(authenticate);

router.get('/', route(async (req, res) => {
    const [rows] = await db.query('SELECT * FROM notes WHERE user_id = ? ORDER BY created_at DESC', [req.userId]);
    res.json(rows);
}));

router.post('/', route(async (req, res) => {
    const { title, content } = req.body;
    const [result] = await db.query('INSERT INTO notes (user_id, title, content) VALUES (?, ?, ?)', [req.userId, title, content]);
    res.status(201).json({ id: result.insertId, title, content });
}));

router.put('/:id', route(async (req, res) => {
    const { title, content } = req.body;
    const [result] = await db.query('UPDATE notes SET title = ?, content = ? WHERE id = ? AND user_id = ?', [title, content, req.params.id, req.userId]);
    if (result.affectedRows === 0) throw new HttpError(404, "Catatan tidak ditemukan atau bukan milik Anda");
    res.json({ message: 'Note updated' });
}));

router.delete('/:id', route(async (req, res) => {
    const [result] = await db.query('DELETE FROM notes WHERE id = ? AND user_id = ?', [req.params.id, req.userId]);
    if (result.affectedRows === 0) throw new HttpError(404, "Catatan tidak ditemukan atau bukan milik Anda");
    res.json({ message: 'Note deleted' });
}));

module.exports = router;
