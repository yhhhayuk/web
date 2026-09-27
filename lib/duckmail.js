// lib/duckmail.js
// Semua operasi DuckMail + safeFetch + proxy
const crypto = require('crypto');
const fetch = require('node-fetch');
const { withProxy } = require('./proxy');

const DUCKMAIL_BASE = 'https://api.duckmail.sbs';

// ===========================
// SAFE FETCH (proxy + safe parse)
// ===========================
async function safeFetch(url, options = {}) {
  try {
    const res = await fetch(url, withProxy(options));
    const text = await res.text();

    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch (_) {
      json = null;
    }

    return {
      ok: res.ok,
      status: res.status,
      json,
      text,
    };
  } catch (e) {
    return {
      ok: false,
      status: 0,
      json: null,
      text: 'FETCH_ERROR: ' + e.message,
    };
  }
}

// ===========================
// CREATE ACCOUNT
// ===========================
async function createDuckMailAccount() {
  // 1. Ambil domain
  const domRes = await safeFetch(`${DUCKMAIL_BASE}/domains`);
  if (!domRes.ok || !domRes.json) {
    throw new Error(
      `DuckMail /domains gagal: HTTP ${domRes.status} | ${domRes.text.slice(0, 200)}`
    );
  }

  const domains = domRes.json['hydra:member'] || domRes.json.data || [];
  if (!domains.length) {
    throw new Error('DuckMail: tidak ada domain tersedia');
  }

  const domain = domains[0].domain;
  const username = 'neo' + crypto.randomBytes(5).toString('hex');
  const address = `${username}@${domain}`;
  const password = crypto.randomBytes(12).toString('base64url') + 'X1!';

  // 2. Create account
  const createRes = await safeFetch(`${DUCKMAIL_BASE}/accounts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ address, password }),
  });

  if (!createRes.ok) {
    throw new Error(
      `DuckMail /accounts gagal: HTTP ${createRes.status} | ${createRes.text.slice(0, 200)}`
    );
  }

  // 3. Login → token
  const tokRes = await safeFetch(`${DUCKMAIL_BASE}/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ address, password }),
  });

  if (!tokRes.ok || !tokRes.json?.token) {
    throw new Error(
      `DuckMail /token gagal: HTTP ${tokRes.status} | ${tokRes.text.slice(0, 200)}`
    );
  }

  return {
    address,
    password,
    token: tokRes.json.token,
  };
}

// ===========================
// POLL INBOX
// ===========================
async function pollInbox(token, filterFn, maxMs = 90000, stepMs = 4000) {
  const start = Date.now();
  let attempt = 0;

  while (Date.now() - start < maxMs) {
    attempt++;

    try {
      const res = await safeFetch(`${DUCKMAIL_BASE}/messages`, {
        headers: { authorization: `Bearer ${token}` },
      });

      // Token kadaluarsa → stop
      if (res.status === 401 || res.status === 403) {
        throw new Error('DuckMail: token kadaluarsa / unauthorized');
      }

      if (res.ok && res.json) {
        const messages = res.json['hydra:member'] || res.json.data || [];

        if (messages.length > 0) {
          const match = messages.find(filterFn);
          if (match) {
            const detail = await safeFetch(
              `${DUCKMAIL_BASE}/messages/${match.id}`,
              { headers: { authorization: `Bearer ${token}` } }
            );
            if (detail.ok && detail.json) {
              return detail.json;
            }
          }
        }
      }
    } catch (e) {
      if (e.message.includes('kadaluarsa') || e.message.includes('unauthorized')) {
        throw e;
      }
      // selain itu → retry
    }

    await new Promise((r) => setTimeout(r, stepMs));
  }

  throw new Error(
    `Timeout: email tidak masuk dalam ${maxMs / 1000}s (${attempt} percobaan)`
  );
}

// ===========================
// GET MESSAGES (untuk /inbox)
// ===========================
async function getMessages(token) {
  const res = await safeFetch(`${DUCKMAIL_BASE}/messages`, {
    headers: { authorization: `Bearer ${token}` },
  });
  return res;
}

async function getMessageDetail(token, id) {
  const res = await safeFetch(`${DUCKMAIL_BASE}/messages/${id}`, {
    headers: { authorization: `Bearer ${token}` },
  });
  return res;
}

// ===========================
// EXTRACT OOB CODE
// ===========================
function extractOobCode(message) {
  const textParts = [];
  if (typeof message.text === 'string') textParts.push(message.text);
  if (typeof message.html === 'string') textParts.push(message.html);
  if (Array.isArray(message.html)) textParts.push(message.html.join('\n'));

  const full = textParts.join('\n');

  const m1 = full.match(/oobCode=([A-Za-z0-9_\-]+)/);
  if (m1) return m1[1];

  const m2 = full.match(/oobCode%3D([A-Za-z0-9_\-]+)/i);
  if (m2) return decodeURIComponent(m2[1]);

  return null;
}

module.exports = {
  safeFetch,
  createDuckMailAccount,
  pollInbox,
  getMessages,
  getMessageDetail,
  extractOobCode,
  DUCKMAIL_BASE,
};
