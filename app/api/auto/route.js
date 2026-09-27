const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const authLib = require('../../../lib/auth');   // ✅ import dari kode lama

const MAILTM_BASE = 'https://api.mail.tm';

// ===========================
// HELPERS
// ===========================
function randomIp() {
  return `${Math.floor(Math.random()*255)+1}.${Math.floor(Math.random()*255)}.${Math.floor(Math.random()*255)}.${Math.floor(Math.random()*255)}`;
}

// Headers untuk mail.tm (TIDAK perlu certificate Alight di sini)
function mailHeaders() {
  const ip = randomIp();
  return {
    'content-type': 'application/json',
    'user-agent': 'Mozilla/5.0',
    'x-forwarded-for': ip,
    'x-real-ip': ip,
  };
}

// ===========================
// MAIL.TM
// ===========================
async function createMailAccount() {
  const domainRes = await fetch(`${MAILTM_BASE}/domains`, { headers: mailHeaders() });
  const domainData = await domainRes.json();
  const domains = domainData['hydra:member'] || domainData.data || [];
  if (!domains.length) throw new Error('mail.tm: no domains available');

  const domain = domains[0].domain;
  const username = 'yactivatemail' + crypto.randomBytes(5).toString('hex');
  const address = `${username}@${domain}`;
  const password = crypto.randomBytes(12).toString('base64url') + 'YHH';

  const createRes = await fetch(`${MAILTM_BASE}/accounts`, {
    method: 'POST',
    headers: mailHeaders(),
    body: JSON.stringify({ address, password }),
  });

  if (!createRes.ok) {
    const err = await createRes.text();
    throw new Error(`mail.tm create failed: ${err}`);
  }

  const tokenRes = await fetch(`${MAILTM_BASE}/token`, {
    method: 'POST',
    headers: mailHeaders(),
    body: JSON.stringify({ address, password }),
  });
  const tokenData = await tokenRes.json();
  if (!tokenData.token) throw new Error('mail.tm: failed to get token');

  return { address, password, token: tokenData.token };
}

async function pollInbox(token, filterFn, maxMs = 90000, stepMs = 4000) {
  const start = Date.now();

  while (Date.now() - start < maxMs) {
    try {
      const res = await fetch(`${MAILTM_BASE}/messages`, {
        headers: { ...mailHeaders(), authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      const messages = data['hydra:member'] || [];

      if (messages.length > 0) {
        const match = messages.find(filterFn);
        if (match) {
          const detailRes = await fetch(`${MAILTM_BASE}/messages/${match.id}`, {
            headers: { ...mailHeaders(), authorization: `Bearer ${token}` },
          });
          return await detailRes.json();
        }
      }
    } catch (_) {}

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
    // 1. Bikin email mail.tm
    push('inbox', 'membuat email sementara...');
    const { address: email, password: mailPassword, token: mailToken } =
      await createMailAccount();

    push('inbox', `email: ${email}`);
    push('inbox', `password: ${mailPassword}`);

    // 2. Kirim magic link Firebase
    push('send', 'mengirim magic link...');
    await authLib.link(email);

    // 3. Polling inbox
    push('wait', 'menunggu email masuk...');
    const message = await pollInbox(
      mailToken,
      (m) => {
        const from = (m.from?.address || m.from || '').toLowerCase();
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
    if (!oobCode) {
      throw new Error('oobCode tidak ditemukan di body email');
    }
    push('extract', 'oobCode ditemukan');

    // 5. Verify magic link
    push('verify', 'memverifikasi link...');
    const v = await authLib.auth(email, oobCode);
    if (!v.ok) {
      throw new Error(`Verifikasi gagal: ${v.why}`);
    }
    push('verify', 'verifikasi berhasil');

    // 6. Aktifkan premium — PAKAI fungsi asli dari lib/auth.js
    push('premium', 'mengaktifkan premium...');
    const premium = await authLib.pro(v.id);

    if (premium.ok) {
      push('premium', 'premium aktif!');
    } else {
      push('premium', `gagal: ${premium.why}`);
    }

    push('done', premium.ok ? 'selesai ✓' : 'selesai (dengan error)');

    // 7. Response lengkap
    const now = new Date();
    const until = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000);

    res.json({
      success: premium.ok,
      message: premium.ok
        ? `premium aktif untuk ${email}`
        : `login berhasil, tapi aktivasi premium gagal: ${premium.why}`,
      data: {
        email,
        emailPassword: mailPassword,
        mailboxUrl: 'https://mail.tm',

        uid: v.uid,
        isNewUser: v.baru,

        premium: premium.ok,
        status: premium.ok ? 'ACTIVE' : 'INACTIVE',
        membershipStatus: premium.ok ? 'PREMIUM_ACTIVE' : 'LOGIN_ONLY',
        planName: 'Alight Motion Pro / Member',
        subscriptionType: 'Yearly VIP License',
        orderId: premium.order || null,
        activatedAt: now.toISOString(),
        validUntil: until.toLocaleDateString('id-ID', {
          year: 'numeric', month: 'long', day: 'numeric',
        }),
        validUntilTimestamp: until.getTime(),

        idToken: v.id,
        refreshToken: v.ref,
        tokenType: 'Bearer',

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
