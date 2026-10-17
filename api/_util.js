// Shared helpers for the serverless functions. Files starting with "_" are not routes.
const crypto = require('crypto');

function json(res, status, obj, headers = {}) {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.end(JSON.stringify(obj));
}

async function readBody(req) {
  if (req.body !== undefined && req.body !== null) {
    return typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body;
  }
  let data = '';
  for await (const chunk of req) data += chunk;
  return data ? JSON.parse(data) : {};
}

// Paid endpoints (the language model and the voice) are public URLs that spend the owner's money,
// so they need a shared access code. With no code configured they stay switched off.
function hasAccess(req) {
  const code = process.env.ANTS_ACCESS_CODE;
  if (!code) return false;
  const given = String(req.headers['x-ants-code'] || '');
  const a = Buffer.from(given);
  const b = Buffer.from(code);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function distanceM(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLon = rad(lon2 - lon1);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

async function timedFetch(url, options = {}, ms = 8000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...options, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

const UA = 'ANTs-prototype/0.2 (art project; atlantisz0971@gmail.com)';

module.exports = { json, readBody, hasAccess, distanceM, timedFetch, UA };
