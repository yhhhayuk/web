const express = require('express');
const router = express.Router();
const tempmail = require('../../../lib/tempmail');

router.get('/', async (req, res) => {
  try {
    const { token } = req.query;
    if (!token) return res.status(400).json({ success: false, message: 'Token wajib diisi' });

    const r = await tempmail.getMessages(token);
    if (!r.ok) {
      return res.status(r.status || 500).json({
        success: false,
        message: `TempMailPortal error: HTTP ${r.status} | ${r.text.slice(0, 200)}`,
      });
    }

    const raw = Array.isArray(r.json) ? r.json : (r.json?.messages || []);
    const messages = raw.map((m) => ({
      id: m.id,
      from: m.from || '(unknown)',
      subject: m.subject || '(no subject)',
      intro: m.intro || m.text?.slice(0, 100) || '',
      seen: m.seen || false,
      createdAt: m.createdAt || m.date,
    }));

    res.json({ success: true, messages });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const { token } = req.query;
    const { id } = req.params;
    if (!token) return res.status(400).json({ success: false, message: 'Token wajib diisi' });

    const r = await tempmail.getMessageDetail(token, id);
    if (!r.ok) {
      return res.status(r.status || 500).json({
        success: false,
        message: `TempMailPortal error: HTTP ${r.status} | ${r.text.slice(0, 200)}`,
      });
    }

    res.json({ success: true, message: r.json });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

module.exports = router;
