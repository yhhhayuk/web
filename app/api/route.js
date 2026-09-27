const express = require('express');
const router = express.Router();

const autoRoute = require('./auto/route');
const emailRoute = require('./email/route');
const inboxRoute = require('./inbox/route');
const debugRoute = require('./debug/route');

router.get('/status', (req, res) => {
  res.json({
    status: 'online',
    timestamp: new Date().toISOString(),
    proxy: !!process.env.HTTPS_PROXY,
  });
});

router.use('/auto', autoRoute);
router.use('/email', emailRoute);
router.use('/inbox', inboxRoute);
router.use('/debug', debugRoute);

module.exports = router;
