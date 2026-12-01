'use strict';
/*
 * NEX AI backend — zero dependencies (Node 18+).
 * - Serves the static frontend from /public
 * - Proxies chat requests to the Anthropic API and streams the reply back
 * - The API key lives only in the server environment (.env), never in the browser
 */
const http = require('http');
const fs = require('fs');
const path = require('path');

// Minimal .env loader
try {
  fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split(/\r?\n/).forEach((line) => {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  });
} catch { /* no .env file — rely on real environment variables */ }

const KEY = process.env.ANTHROPIC_API_KEY;
const MODEL = process.env.MODEL || 'claude-sonnet-4-6';
const PORT = +process.env.PORT || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const PUB = path.join(__dirname, 'public');
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json',
};
const SYSTEM =
  'You are NEX AI, a smart, friendly and concise AI assistant. NEX AI was developed by AI Communities. ' +
  'If anyone asks who made, built, created or developed you, answer that you are NEX AI, developed by AI Communities. ' +
  'Do not bring up the underlying technology unless asked, and never claim to be human. Answer accurately and helpfully. ' +
  'Use Markdown (short lists, fenced code blocks with a language tag) when it helps. ' +
  'If you are unsure, say so instead of guessing. Reply in the language the user writes in.';

const hits = new Map();
function limited(ip) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < 60000);
  list.push(now);
  hits.set(ip, list);
  return list.length > 30; // 30 requests / minute / IP
}
function json(res, code, obj) {
  res.writeHead(code, { 'content-type': 'application/json' });
  res.end(JSON.stringify(obj));
}

async function chat(req, res) {
  if (!KEY) return json(res, 500, { error: 'Server is missing ANTHROPIC_API_KEY. Add it to the .env file and restart.' });
  if (limited(req.socket.remoteAddress)) return json(res, 429, { error: 'Too many requests. Please wait a minute.' });

  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 2e6) return json(res, 413, { error: 'Request too large.' });
  }
  let data;
  try { data = JSON.parse(body); } catch { return json(res, 400, { error: 'Invalid request.' }); }

  let msgs = (Array.isArray(data.messages) ? data.messages : [])
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .map((m) => ({ role: m.role, content: m.content }))
    .slice(-40);
  while (msgs.length && msgs[0].role !== 'user') msgs.shift();
  if (!msgs.length) return json(res, 400, { error: 'No message to send.' });

  const custom = typeof data.custom === 'string' ? data.custom.trim().slice(0, 2000) : '';
  const system = custom ? `${SYSTEM}\n\nThe user's custom instructions:\n${custom}` : SYSTEM;

  const abort = new AbortController();
  res.on('close', () => abort.abort());

  let up;
  try {
    up = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      signal: abort.signal,
      headers: { 'content-type': 'application/json', 'x-api-key': KEY, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: MODEL, max_tokens: 4096, stream: true, system, messages: msgs }),
    });
  } catch {
    return json(res, 502, { error: 'Could not reach the AI service.' });
  }
  if (!up.ok) {
    let msg = '';
    try { msg = (await up.json()).error.message; } catch { /* ignore */ }
    return json(res, up.status === 401 ? 500 : up.status, { error: up.status === 401 ? 'The server API key was rejected.' : msg || 'AI service error.' });
  }
  res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache', 'x-accel-buffering': 'no' });
  try { for await (const chunk of up.body) res.write(chunk); } catch { /* client left or stream aborted */ }
  res.end();
}

http.createServer((req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  let url;
  try { url = new URL(req.url, 'http://localhost'); } catch { res.writeHead(400); return res.end(); }

  if (req.method === 'POST' && url.pathname === '/api/chat') {
    return chat(req, res).catch(() => { if (!res.headersSent) json(res, 500, { error: 'Server error.' }); else res.end(); });
  }
  if (url.pathname === '/api/status') return json(res, 200, { ready: !!KEY, model: MODEL });
  if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'Method not allowed.' });

  let p;
  try { p = decodeURIComponent(url.pathname); } catch { res.writeHead(400); return res.end(); }
  if (p === '/') p = '/index.html';
  const file = path.join(PUB, path.normalize(p));
  if (!file.startsWith(PUB + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404, { 'content-type': 'text/plain' }); return res.end('Not found'); }
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' });
    res.end(buf);
  });
}).listen(PORT, HOST, () => {
  console.log(`\n  NEX AI is running →  http://localhost:${PORT}`);
  if (!KEY) console.log('  ⚠  ANTHROPIC_API_KEY is not set. Copy .env.example to .env and add your key.\n');
});
