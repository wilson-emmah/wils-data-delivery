// Vercel Serverless Function: /api/send-sms
// Proxies SMS requests to Arkesel so that:
//   1. The API key never appears in the browser (kept in the ARKESEL_API_KEY env var)
//   2. The dashboard can read the gateway response (Arkesel has no CORS headers)
//
// Setup (one time):
//   1. Deploy this project to Vercel via GitHub (drag-drop does NOT include functions)
//   2. Vercel Dashboard -> your project -> Settings -> Environment Variables
//      Name: ARKESEL_API_KEY      Value: your Arkesel API key
//   3. Redeploy. The dashboard then records real SUCCESS/FAILED statuses.

const ARKESEL_V2 = 'https://sms.arkesel.com/api/v2/sms/send';
const ARKESEL_V1 = 'https://sms.arkesel.com/sms/api';

// Convert any Ghana format (0244..., 233244..., 244...) to 233 international
function ghPhone(raw) {
  let d = String(raw || '').replace(/\D/g, '');
  if (d.indexOf('233') === 0 && d.length === 12) return d;
  if (d.indexOf('0') === 0 && d.length === 10) return '233' + d.slice(1);
  if (d.length === 9) return '233' + d;
  return null;
}

async function timedFetch(url, opts, ms) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), ms || 15000);
  try {
    return await fetch(url, Object.assign({}, opts, { signal: c.signal }));
  } finally {
    clearTimeout(t);
  }
}

// Primary: Arkesel API v2 (current, better delivery reports)
async function sendV2(apiKey, phone, message, sender) {
  const r = await timedFetch(ARKESEL_V2, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'api-key': apiKey },
    body: JSON.stringify({ sender: sender, message: message, recipients: [phone] })
  });
  const data = await r.json().catch(() => ({}));
  const ok = data.status === 'success' || String(data.code) === '100';
  return { ok, data, httpStatus: r.status };
}

// Fallback: the classic GET API (works with older Arkesel keys)
async function sendV1(apiKey, phone, message, sender) {
  const qs = new URLSearchParams({
    action: 'send-sms', api_key: apiKey, to: phone, from: sender, sms: message
  });
  const r = await timedFetch(ARKESEL_V1 + '?' + qs.toString());
  const text = await r.text();
  let data;
  try { data = JSON.parse(text); } catch (e) { data = { raw: text }; }
  const ok = data.status === 'success' || String(data.code) === '101' || String(data.data && data.data[0] && data.data[0].status) === '101';
  return { ok, data, httpStatus: r.status };
}

export default async function handler(req, res) {
  // CORS (the dashboard is on the same Vercel domain, but be permissive for testing)
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ ok: false, message: 'POST only' });

  const apiKey = process.env.ARKESEL_API_KEY;
  if (!apiKey) {
    return res.status(500).json({
      ok: false, code: 'NO_KEY',
      message: 'ARKESEL_API_KEY env var is not set on Vercel. Add it in Settings -> Environment Variables, then redeploy.'
    });
  }

  const { to, message, sender } = req.body || {};
  if (!to || !message) return res.status(400).json({ ok: false, message: 'Missing "to" or "message"' });

  const phone = ghPhone(to);
  if (!phone) return res.status(400).json({ ok: false, code: 'BAD_PHONE', message: 'Not a valid Ghana number: ' + to });

  const from = (sender || 'WILS DATA').slice(0, 11);

  // Try v2 first; if it clearly fails, retry once on the classic API so old keys still work.
  let out;
  try {
    out = await sendV2(apiKey, phone, message, from);
  } catch (e) {
    out = { ok: false, data: {}, httpStatus: 0, error: String((e && e.message) || e) };
  }
  if (!out.ok) {
    try {
      const v1 = await sendV1(apiKey, phone, message, from);
      if (v1.ok) out = v1;
    } catch (e) { /* keep the v2 result */ }
  }
  return res.status(200).json({
    ok: out.ok,
    code: String((out.data && out.data.code) || (out.data && out.data.error_code) || (out.ok ? '100' : (out.httpStatus || 'FAIL'))),
    raw: out.data
  });
}
