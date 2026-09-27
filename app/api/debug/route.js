const express = require('express');
const router = express.Router();
const { agent } = require('../../../lib/proxy');
const duckmail = require('../../../lib/duckmail');

router.get('/', async (req, res) => {
  const result = {
    proxy_configured: !!agent,
    proxy_url: process.env.HTTPS_PROXY
      ? process.env.HTTPS_PROXY.replace(/:[^:@]+@/, ':****@')
      : null,
    duckmail_domains: null,
  };

  try {
    const r = await duckmail.safeFetch('https://api.duckmail.sbs/domains');
    result.duckmail_domains = {
      ok: r.ok,
      status: r.status,
      bodyLength: r.text.length,
      bodyPreview: r.text.slice(0, 300),
      isJson: !!r.json,
    };
  } catch (e) {
    result.duckmail_domains = { fatal: e.message };
  }

  res.json(result);
});

module.exports = router;
