const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const authLib = require('../../../lib/auth');

const DUCKMAIL_BASE = 'https://api.duckmail.sbs';

// ===========================
// SAFE FETCH + PARSE
// ===========================
async function safeFetch(url, options = {}) {
  const res = await fetch(url, options);
  const text = await res.text();

  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch (_) {
    json = null;
  }

  return {
    ok: res.ok,
    status: res.status,
    json,
    text,
    headers: res.headers,
  };
}

// ===========================
// DUCKMAIL
// ===========================
async function createDuckMailAccount() {
  // 1. Ambil domains
  const domRes = await safeFetch(`${DUCKMAIL_BASE}/domains`);
  if (!domRes.ok || !domRes.json) {
    throw new Error(
      `DuckMail /domains gagal: HTTP ${domRes.status} | ${domRes.text.slice(0, 200)}`
    );
  }

  const domains = domRes.json['hydra:member'] || domRes.json.data || [];
  if (!domains.length) {
    throw new Error('DuckMail: tidak ada domain tersedia');
  }

  const domain = domains[0].domain;
  const username = 'neo' + crypto.randomBytes(5).toString('hex');
  const address = `${username}@${domain}`;
  const password = crypto.randomBytes(12).toString('base64url') + 'X1!';

  // 2. Create account
  const createRes = await safeFetch(`${DUCKMAIL_BASE}/accounts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ address, password }),
  });

  if (!createRes.ok) {
    throw new Error(
      `DuckMail /accounts gagal: HTTP ${createRes.status} | ${createRes.text.slice(0, 200)}`
    );
  }

  // 3. Login → token
  const tokRes = await safeFetch(`${DUCKMAIL_BASE}/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ address, password }),
  });

  if (!tokRes.ok || !tokRes.json?.token) {
    throw new Error(
      `DuckMail /token gagal: HTTP ${tokRes.status} | ${tokRes.text.slice(0, 200)}`
    );
  }

  return {
    address,
    password,
    token: tokRes.json.token,
  };
}

async function pollDuckMailInbox(token, filterFn, maxMs = 90000, stepMs = 4000) {
  const start = Date.now();
  let attempt = 0;

  while (Date.now() - start < maxMs) {
    attempt++;
    try {
      const res = await safeFetch(`${DUCKMAIL_BASE}/messages`, {
        headers: { authorization: `Bearer ${token}` },
      });

      // Token expired / unauthorized → stop
      if (res.status === 401 || res.status === 403) {
        throw new Error('DuckMail: token kadaluarsa / unauthorized');
      }

      if (res.ok && res.json) {
        const messages = res.json['hydra:member'] || res.json.data || [];

        if (messages.length > 0) {
          const match = messages.find(filterFn);
          if (match) {
            const detail = await safeFetch(
              `${DUCKMAIL_BASE}/messages/${match.id}`,
              { headers: { authorization: `Bearer ${token}` } }
            );
            if (detail.ok && detail.json) {
              return detail.json;
            }
          }
        }
      }
      // Kalau error sementara (rate limit 429 / 5xx) → lanjut polling
    } catch (e) {
      // Kalau error fatal (unauthorized), lempar keluar
      if (e.message.includes('kadaluarsa') || e.message.includes('unauthorized')) {
        throw e;
      }
      // Selain itu → retry
    }

    await new Promise((r) => setTimeout(r, stepMs));
  }

  throw new Error(
    `Timeout: email tidak masuk dalam ${maxMs / 1000}s (${attempt} percobaan)`
  );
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
    try {
      await authLib.link(email);
    } catch (e) {
      throw new Error(`Firebase link gagal: ${e.message}`);
    }

    // 3. Polling
    push('wait', 'menunggu email masuk...');
    const message = await pollDuckMailInbox(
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
        email,
        emailPassword: mailPassword,
        emailToken: mailToken,
        inboxViewerUrl: `/inbox.html?token=${encodeURIComponent(mailToken)}`,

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
          year: 'numeric',
          month: 'long',
          day: 'numeric',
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
