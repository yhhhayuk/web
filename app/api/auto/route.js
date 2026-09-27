const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const authLib = require('../../../lib/auth');

const DUCKMAIL_BASE = 'https://api.duckmail.sbs';

// ===========================
// DUCKMAIL HELPERS
// ===========================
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

async function pollDuckMailInbox(token, filterFn, maxMs = 90000, stepMs = 4000) {
  const start = Date.now();

  while (Date.now() - start < maxMs) {
    try {
      const res = await fetch(`${DUCKMAIL_BASE}/messages`, {
        headers: { authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      const messages = data['hydra:member'] || [];

      if (messages.length > 0) {
        const match = messages.find(filterFn);
        if (match) {
          const detailRes = await fetch(`${DUCKMAIL_BASE}/messages/${match.id}`, {
            headers: { authorization: `Bearer ${token}` },
          });
          return await detailRes.json();
        }
      }
    } catch (_) {
      // retry
    }

    await new Promise((r) => setTimeout(r, stepMs));
  }

  throw new Error('Timeout: email tidak masuk dalam ' + (maxMs / 1000) + 's');
}

function extractOobCode(message) {
  const textParts = [];
  if (typeof message.text === 'string') textParts.push(message.text);
  if (typeof message.html === 'string') textParts.push(message.html);
  if (Array.isArray(message.html)) textParts.push(message.html.join('\n'));

  const full = textParts.join('\n');

  const m1 = full.match(/oobCode=([A-Za-z0-9_\-]+)/);
  if (m1) return m1[1];

  const m2 = full.match(/oobCode%3D([A-Za-z0-9_\-]+)/i);
  if (m2) return decodeURIComponent(m2[1]);

  return null;
}

// ===========================
// HANDLER
// ===========================
router.post('/', async (req, res) => {
  const log = [];
  const push = (step, message) => {
    log.push({ step, message });
    console.log(`[auto] ${step}: ${message}`);
  };

  try {
    // 1. Bikin email
    push('inbox', 'membuat email sementara...');
    const { address: email, password: mailPassword, token: mailToken } =
      await createDuckMailAccount();

    push('inbox', `email: ${email}`);
    push('inbox', `password: ${mailPassword}`);

    // 2. Kirim magic link
    push('send', 'mengirim magic link...');
    await authLib.link(email);

    // 3. Polling inbox
    push('wait', 'menunggu email masuk...');
    const message = await pollDuckMailInbox(
      mailToken,
      (m) => {
        const from = (m.from?.address || '').toLowerCase();
        return from.includes('firebase') ||
               from.includes('alight') ||
               from.includes('noreply');
      },
      90000,
      4000
    );

    push('email', `email masuk: ${message.subject || '(no subject)'}`);

    // 4. Ekstrak oobCode
    const oobCode = extractOobCode(message);
    if (!oobCode) throw new Error('oobCode tidak ditemukan di body email');
    push('extract', 'oobCode ditemukan');

    // 5. Verify
    push('verify', 'memverifikasi link...');
    const v = await authLib.auth(email, oobCode);
    if (!v.ok) throw new Error(`Verifikasi gagal: ${v.why}`);
    push('verify', 'verifikasi berhasil');

    // 6. Premium
    push('premium', 'mengaktifkan premium...');
    const premium = await authLib.pro(v.id);

    if (premium.ok) {
      push('premium', 'premium aktif!');
    } else {
      push('premium', `gagal: ${premium.why}`);
    }

    push('done', premium.ok ? 'selesai ✓' : 'selesai (dengan error)');

    // 7. Response
    const now = new Date();
    const until = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000);

    res.json({
      success: premium.ok,
      message: premium.ok
        ? `premium aktif untuk ${email}`
        : `login berhasil, tapi aktivasi premium gagal: ${premium.why}`,
      data: {
        // Kredensial email
        email,
        emailPassword: mailPassword,
        emailToken: mailToken,
        inboxViewerUrl: `/inbox.html?token=${encodeURIComponent(mailToken)}`,

        // Akun AM
        uid: v.uid,
        isNewUser: v.baru,

        // Premium status
        premium: premium.ok,
        status: premium.ok ? 'ACTIVE' : 'INACTIVE',
        membershipStatus: premium.ok ? 'PREMIUM_ACTIVE' : 'LOGIN_ONLY',
        planName: 'Alight Motion Pro / Member',
        subscriptionType: 'Yearly VIP License',
        orderId: premium.order || null,
        activatedAt: now.toISOString(),
        validUntil: until.toLocaleDateString('id-ID', {
          year: 'numeric',
          month: 'long',
          day: 'numeric',
        }),
        validUntilTimestamp: until.getTime(),

        // Token
        idToken: v.id,
        refreshToken: v.ref,
        tokenType: 'Bearer',

        // Debug
        premiumError: premium.ok ? null : premium.why,
      },
      log,
    });
  } catch (e) {
    console.error('[auto] FATAL:', e);
    push('error', e.message);

    res.status(500).json({
      success: false,
      message: e.message,
      log,
    });
  }
});

module.exports = router;
