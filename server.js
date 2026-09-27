const express = require('express');
const cors = require('cors');
const path = require('path');
const apiRoute = require('./app/api/route');

const app = express();

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.use('/api', apiRoute);

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'inbox.html'));
});

const PORT = process.env.PORT || 3300;
app.listen(PORT, () => {
  console.log(`✓ Server running on http://localhost:${PORT}`);
  console.log(`✓ Proxy: ${process.env.HTTPS_PROXY ? 'aktif' : 'tidak ada'}`);
});

module.exports = app;
