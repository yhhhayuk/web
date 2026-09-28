const express = require('express');
const router = express.Router();
const authLib = require('../../lib/auth');
const tempmail = require('../../lib/tempmail');

const autoRoute = require('./auto/route');
const emailRoute = require('./email/route');
const inboxRoute = require('./inbox/route');

// ===========================
// STATUS
// ===========================
router.get('/status', (req, res) => {
  res.json({
    status: 'online',
    provider: 'tempmailportal',
    timestamp: new Date().toISOString(),
  });
});

// ===========================
// MANUAL MODE — SEND LINK
// ===========================
router.post('/send-link', async (req, res) => {
  try {
    const { email } = req.body || {};
    if (!email || !email.includes('@')) {
      return res.status(400).json({
        success: false,
        message: 'Email tidak valid',
      });
    }

    await authLib.link(email);

    res.json({
      success: true,
      email,
      message: `link dikirim ke ${email}. cek inbox / spam.`,
    });
  } catch (e) {
    console.error('[send-link]', e);
    res.status(500).json({
      success: false,
      message: e.message || 'Gagal kirim link',
    });
  }
});

// ===========================
// MANUAL MODE — VERIFY LINK
// ===========================
router.post('/verify-link', async (req, res) => {
  try {
    const { email, magicLink } = req.body || {};
    if (!email || !magicLink) {
      return res.status(400).json({
        success: false,
        message: 'Email dan magicLink wajib diisi',
      });
    }

    // Extract oobCode dari magicLink (link bisa nested / encoded)
    const oobCode = authLib.code(magicLink);
    if (!oobCode) {
      return res.status(400).json({
        success: false,
        message: 'oobCode tidak ditemukan di link',
      });
    }

    // Verify magic link → dapat idToken
    const v = await authLib.auth(email, oobCode);
    if (!v.ok) {
      return res.status(401).json({
        success: false,
        message: v.why || 'Verifikasi gagal',
      });
    }

    // Aktivasi premium
    const premium = await authLib.pro(v.id);

    const now = new Date();
    const until = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000);

    res.json({
      success: premium.ok,
      message: premium.ok
        ? 'verifikasi berhasil, premium aktif.'
        : `login berhasil, aktivasi gagal: ${premium.why}`,
      data: {
        email,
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
    });
  } catch (e) {
    console.error('[verify-link]', e);
    res.status(500).json({
      success: false,
      message: e.message || 'Verifikasi gagal',
    });
  }
});

// ===========================
// MOUNT ROUTES
// ===========================
router.use('/auto', autoRoute);
router.use('/email', emailRoute);
router.use('/inbox', inboxRoute);

module.exports = router;
