const express = require('express');
const router = express.Router();
const crypto = require('crypto');

const DUCKMAIL_BASE = 'https://api.duckmail.sbs';

async function createDuckMailAccount() {
  const domainRes = await fetch(`${DUCKMAIL_BASE}/domains`);
  const domainData = await domainRes.json();
  const domains = domainData['hydra:member'] || [];
  if (!domains.length) throw new Error('DuckMail: tidak ada domain tersedia');

  const domain = domains[0].domain;
  const username = 'neo' + crypto.randomBytes(5).toString('hex');
  const address = `${username}@${domain}`;
  const password = crypto.randomBytes(12).toString('base64url') + 'X1!';

  const createRes = await fetch(`${DUCKMAIL_BASE}/accounts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ address, password }),
  });

  if (!createRes.ok) {
    const errText = await createRes.text();
    throw new Error(`DuckMail gagal membuat akun: ${errText}`);
  }

  const tokenRes = await fetch(`${DUCKMAIL_BASE}/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ address, password }),
  });
  const tokenData = await tokenRes.json();
  if (!tokenData.token) throw new Error('DuckMail: gagal mendapatkan token');

  return { address, password, token: tokenData.token };
}

// GET /api/email/generate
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
