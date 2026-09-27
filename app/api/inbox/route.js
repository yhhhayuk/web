const express = require('express');
const router = express.Router();

const DUCKMAIL_BASE = 'https://api.duckmail.sbs';

// GET /api/inbox?token=xxx
// List semua email di inbox
router.get('/', async (req, res) => {
  try {
    const { token } = req.query;
    if (!token) {
      return res.status(400).json({
        success: false,
        message: 'Token wajib diisi',
      });
    }

    const r = await fetch(`${DUCKMAIL_BASE}/messages`, {
      headers: { authorization: `Bearer ${token}` },
    });

    if (!r.ok) {
      const errText = await r.text();
      return res.status(r.status).json({
        success: false,
        message: `DuckMail error: ${errText}`,
      });
    }

    const data = await r.json();
    const messages = (data['hydra:member'] || []).map((m) => ({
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
// Detail satu email (full body)
router.get('/:id', async (req, res) => {
  try {
    const { token } = req.query;
    const { id } = req.params;

    if (!token) {
      return res.status(400).json({
        success: false,
        message: 'Token wajib diisi',
      });
    }

    const r = await fetch(`${DUCKMAIL_BASE}/messages/${id}`, {
      headers: { authorization: `Bearer ${token}` },
    });

    if (!r.ok) {
      return res.status(r.status).json({
        success: false,
        message: `DuckMail error: ${await r.text()}`,
      });
    }

    const data = await r.json();
    res.json({ success: true, message: data });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

module.exports = router;
