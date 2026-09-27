const express = require('express');
const router = express.Router();

const DUCKMAIL_BASE = 'https://api.duckmail.sbs';

async function safeFetch(url, options = {}) {
  const res = await fetch(url, options);
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch (_) {}
  return { ok: res.ok, status: res.status, json, text };
}

// GET /api/inbox?token=xxx
router.get('/', async (req, res) => {
  try {
    const { token } = req.query;
    if (!token) {
      return res.status(400).json({ success: false, message: 'Token wajib diisi' });
    }

    const r = await safeFetch(`${DUCKMAIL_BASE}/messages`, {
      headers: { authorization: `Bearer ${token}` },
    });

    if (!r.ok) {
      return res.status(r.status).json({
        success: false,
        message: `DuckMail error: HTTP ${r.status} | ${r.text.slice(0, 200)}`,
      });
    }

    if (!r.json) {
      return res.status(500).json({
        success: false,
        message: 'DuckMail balikin response bukan JSON: ' + r.text.slice(0, 200),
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

    const r = await safeFetch(`${DUCKMAIL_BASE}/messages/${id}`, {
      headers: { authorization: `Bearer ${token}` },
    });

    if (!r.ok) {
      return res.status(r.status).json({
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
