const express = require('express');
const router = express.Router();
const crypto = require('crypto');

const DUCKMAIL_BASE = 'https://api.duckmail.sbs';

async function safeFetch(url, options = {}) {
  const res = await fetch(url, options);
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch (_) {}
  return { ok: res.ok, status: res.status, json, text };
}

async function createDuckMailAccount() {
  const domRes = await safeFetch(`${DUCKMAIL_BASE}/domains`);
  if (!domRes.ok || !domRes.json) {
    throw new Error(`DuckMail /domains gagal: HTTP ${domRes.status} | ${domRes.text.slice(0, 200)}`);
  }

  const domains = domRes.json['hydra:member'] || domRes.json.data || [];
  if (!domains.length) throw new Error('DuckMail: tidak ada domain');

  const domain = domains[0].domain;
  const username = 'neo' + crypto.randomBytes(5).toString('hex');
  const address = `${username}@${domain}`;
  const password = crypto.randomBytes(12).toString('base64url') + 'X1!';

  const createRes = await safeFetch(`${DUCKMAIL_BASE}/accounts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ address, password }),
  });

  if (!createRes.ok) {
    throw new Error(`DuckMail /accounts gagal: HTTP ${createRes.status} | ${createRes.text.slice(0, 200)}`);
  }

  const tokRes = await safeFetch(`${DUCKMAIL_BASE}/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ address, password }),
  });

  if (!tokRes.ok || !tokRes.json?.token) {
    throw new Error(`DuckMail /token gagal: HTTP ${tokRes.status} | ${tokRes.text.slice(0, 200)}`);
  }

  return { address, password, token: tokRes.json.token };
}

router.get('/generate', async (req, res) => {
  try {
    const acc = await createDuckMailAccount();
    res.json({
      success: true,
      email: acc.address,
      password: acc.password,
      token: acc.token,
      inboxViewerUrl: `/inbox.html?token=${encodeURIComponent(acc.token)}`,
      source: 'duckmail',
      generated_at: new Date().toISOString(),
    });
  } catch (err) {
    console.error('[email/generate]', err);
    res.status(500).json({
      success: false,
      message: err.message,
    });
  }
});

module.exports = router;
