const express = require('express');
const cors = require('cors');
const path = require('path');
const apiRoute = require('./app/api/route');

const app = express();

app.use(cors());
app.use(express.json());

// Serve static files dari /public
app.use(express.static(path.join(__dirname, 'public')));

// API routes
app.use('/api', apiRoute);

// Root → redirect ke inbox viewer
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'inbox.html'));
});

const PORT = process.env.PORT || 3300;
app.listen(PORT, () => {
  console.log(`✓ Server running on http://localhost:${PORT}`);
  console.log(`✓ Inbox viewer: http://localhost:${PORT}/inbox.html`);
});

module.exports = app;
