const fetch = require('node-fetch');

const BASE = 'https://api.tempmailportal.com';

async function safeFetch(url, options = {}) {
  try {
    const res = await fetch(url, options);
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch (_) {}
    return { ok: res.ok, status: res.status, json, text };
  } catch (e) {
    return { ok: false, status: 0, json: null, text: 'FETCH_ERROR: ' + e.message };
  }
}

async function createInbox() {
  const res = await safeFetch(`${BASE}/api/inbox`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });

  if (!res.ok || !res.json || !res.json.address || !res.json.token) {
    throw new Error(`TempMailPortal gagal: HTTP ${res.status} | ${res.text.slice(0, 200)}`);
  }

  return { address: res.json.address, token: res.json.token };
}

async function getMessages(token) {
  return await safeFetch(`${BASE}/api/messages`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

async function getMessageDetail(token, id) {
  return await safeFetch(`${BASE}/api/messages/${id}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

async function pollInbox(token, filterFn, maxMs = 90000, stepMs = 4000) {
  const start = Date.now();
  let attempt = 0;

  while (Date.now() - start < maxMs) {
    attempt++;
    try {
      const res = await getMessages(token);
      if (res.status === 401 || res.status === 403) {
        throw new Error('Token tidak valid');
      }
      if (res.ok && Array.isArray(res.json) && res.json.length > 0) {
        const match = res.json.find(filterFn);
        if (match) {
          const detail = await getMessageDetail(token, match.id);
          if (detail.ok && detail.json) return detail.json;
        }
      }
    } catch (e) {
      if (e.message.includes('Token tidak valid')) throw e;
    }
    await new Promise((r) => setTimeout(r, stepMs));
  }
  throw new Error(`Timeout: email tidak masuk (${maxMs / 1000}s, ${attempt} percobaan)`);
}

function extractOobCode(message) {
  const parts = [];
  if (typeof message.text === 'string') parts.push(message.text);
  if (typeof message.html === 'string') parts.push(message.html);
  if (Array.isArray(message.html)) parts.push(message.html.join('\n'));
  const full = parts.join('\n');
  const m1 = full.match(/oobCode=([A-Za-z0-9_\-]+)/);
  if (m1) return m1[1];
  const m2 = full.match(/oobCode%3D([A-Za-z0-9_\-]+)/i);
  if (m2) return decodeURIComponent(m2[1]);
  return null;
}

module.exports = {
  safeFetch, createInbox, getMessages,
  getMessageDetail, pollInbox, extractOobCode, BASE,
};
