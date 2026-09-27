const express = require('express');
const router = express.Router();

const autoRoute = require('./auto/route');
const emailRoute = require('./email/route');
const inboxRoute = require('./inbox/route');
const statusRoute = require('./status/route');
const statsRoute = require('./stats/route');
const sendLinkRoute = require('./send-link/route');
const verifyLinkRoute = require('./verify-link/route');
// Status
router.get('/status', (req, res) => {
  res.json({
    status: 'online',
    timestamp: new Date().toISOString(),
  });
});

// Routes
router.use('/auto', autoRoute);
router.use('/email', emailRoute);
router.use('/inbox', inboxRoute);

module.exports = router;



