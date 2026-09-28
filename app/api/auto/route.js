const express = require('express');
const router = express.Router();
const authLib = require('../../../lib/auth');
const tempmail = require('../../../lib/tempmail');

router.post('/', async (req, res) => {
  const log = [];
  const push = (step, message) => {
    log.push({ step, message });
    console.log(`[auto] ${step}: ${message}`);
  };

  try {
    push('inbox', 'membuat email sementara...');
    const { address: email, token: mailToken } = await tempmail.createInbox();
    push('inbox', `email: ${email}`);

    push('send', 'mengirim magic link...');
    await authLib.link(email);

    push('wait', 'menunggu email masuk...');
    const message = await tempmail.pollInbox(
      mailToken,
      (m) => {
        const from = (m.from || '').toLowerCase();
        return from.includes('firebase') || from.includes('alight') || from.includes('noreply');
      },
      90000, 4000
    );
    push('email', `email masuk: ${message.subject || '(no subject)'}`);

    const oobCode = tempmail.extractOobCode(message);
    if (!oobCode) throw new Error('oobCode tidak ditemukan');
    push('extract', 'oobCode ditemukan');

    push('verify', 'memverifikasi link...');
    const v = await authLib.auth(email, oobCode);
    if (!v.ok) throw new Error(`Verifikasi gagal: ${v.why}`);
    push('verify', 'verifikasi berhasil');

    push('premium', 'mengaktifkan premium...');
    const premium = await authLib.pro(v.id);
    if (premium.ok) push('premium', 'premium aktif!');
    else push('premium', `gagal: ${premium.why}`);

    push('done', premium.ok ? 'selesai ✓' : 'selesai (dengan error)');

    const now = new Date();
    const until = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000);

    res.json({
      success: premium.ok,
      message: premium.ok
        ? `premium aktif untuk ${email}`
        : `login berhasil, tapi aktivasi gagal: ${premium.why}`,
      data: {
        email,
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
    res.status(500).json({ success: false, message: e.message, log });
  }
});

module.exports = router;
