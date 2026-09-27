const express = require('express');
const router = express.Router();
const crypto = require('crypto');

const MAILTM_BASE = 'https://api.mail.tm';

async function createMailAccount() {
  const domainRes = await fetch(`${MAILTM_BASE}/domains`);
  const domainData = await domainRes.json();
  const domains = domainData['hydra:member'] || domainData.data || [];
  if (!domains.length) throw new Error('mail.tm: no domains available');

  const domain = domains[0].domain;
  const username = 'neo' + crypto.randomBytes(5).toString('hex');
  const address = `${username}@${domain}`;
  const password = crypto.randomBytes(12).toString('base64url') + 'X1!';

  const createRes = await fetch(`${MAILTM_BASE}/accounts`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ address, password }),
  });

  if (!createRes.ok) {
    const err = await createRes.text();
    throw new Error(`mail.tm create failed: ${err}`);
  }

  return { address, password };
}

// GET /api/email/generate
router.get('/generate', async (req, res) => {
  try {
    const acc = await createMailAccount();

    res.json({
      success: true,
      email: acc.address,
      password: acc.password,
      mailboxUrl: 'https://mail.tm',
      source: 'mail.tm',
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
