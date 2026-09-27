// lib/proxy.js
const { HttpsProxyAgent } = require('https-proxy-agent');

// Ambil URL proxy dari environment variable
const proxyUrl = process.env.HTTPS_PROXY;

let agent = null;

if (proxyUrl) {
  console.log(`[proxy] Menggunakan proxy: ${proxyUrl}`);
  agent = new HttpsProxyAgent(proxyUrl);
} else {
  console.log('[proxy] Tidak ada proxy yang dikonfigurasi. Menggunakan koneksi langsung.');
}

module.exports = { agent };
