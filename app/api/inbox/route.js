const express = require('express');
const router = express.Router();
const duckmail = require('../../../lib/duckmail');

// GET /api/inbox?token=xxx
router.get('/', async (req, res) => {
  try {
    const { token } = req.query;
    if (!token) {
      return res.status(400).json({ success: false, message: 'Token wajib diisi' });
    }

    const r = await duckmail.getMessages(token);

    if (!r.ok) {
      return res.status(r.status || 500).json({
        success: false,
        message: `DuckMail error: HTTP ${r.status} | ${r.text.slice(0, 200)}`,
      });
    }

    if (!r.json) {
      return res.status(500).json({
        success: false,
        message: 'DuckMail response bukan JSON: ' + r.text.slice(0, 200),
      });
    }

    const messages = (r.json['hydra:member'] || r.json.data || []).map((m) => ({
      id: m.id,
      from: m.from?.address || m.from || '(unknown)',
      subject: m.subject || '(no subject)',
      intro: m.intro || '',
      seen: m.seen || false,
      createdAt: m.createdAt,
    }));

    res.json({ success: true, messages });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

// GET /api/inbox/:id?token=xxx
router.get('/:id', async (req, res) => {
  try {
    const { token } = req.query;
    const { id } = req.params;
    if (!token) {
      return res.status(400).json({ success: false, message: 'Token wajib diisi' });
    }

    const r = await duckmail.getMessageDetail(token, id);

    if (!r.ok) {
      return res.status(r.status || 500).json({
        success: false,
        message: `DuckMail error: HTTP ${r.status} | ${r.text.slice(0, 200)}`,
      });
    }

    if (!r.json) {
      return res.status(500).json({
        success: false,
        message: 'DuckMail response bukan JSON: ' + r.text.slice(0, 200),
      });
    }

    res.json({ success: true, message: r.json });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

module.exports = router;
