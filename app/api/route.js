const express = require('express');
const router = express.Router();

const autoRoute = require('./auto/route');
const emailRoute = require('./email/route');
const statusRoute = require('./status/route');
const statsRoute = require('./stats/route');
const sendLinkRoute = require('./send-link/route');
const verifyLinkRoute = require('./verify-link/route');

router.get('/status', (req, res, next) => {
  // Kalau file status/route.js tidak ada, fallback
  if (typeof statusRoute === 'function') return next();
  res.json({
    status: 'online',
    timestamp: new Date().toISOString(),
  });
}, statusRoute);

router.use('/email', emailRoute);
router.use('/auto', autoRoute);

if (sendLinkRoute) router.use('/send-link', sendLinkRoute);
if (verifyLinkRoute) router.use('/verify-link', verifyLinkRoute);
if (statsRoute) router.use('/stats', statsRoute);

module.exports = router;
