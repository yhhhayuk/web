const express = require('express');
const router = express.Router();
const tempmail = require('../../../lib/tempmail');

router.get('/generate', async (req, res) => {
  try {
    const inbox = await tempmail.createInbox();
    res.json({
      success: true,
      email: inbox.address,
      token: inbox.token,
      inboxViewerUrl: `/inbox.html?token=${encodeURIComponent(inbox.token)}`,
      source: 'tempmailportal',
      generated_at: new Date().toISOString(),
    });
  } catch (err) {
    console.error('[email/generate]', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;
