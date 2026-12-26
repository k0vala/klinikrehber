#!/usr/bin/env node
// KlinikRehber — yerel ve herkese açık (çok kullanıcılı) sunucu. Bağımlılık yok; Node 20+.

import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import {
  PUBLIC_DIR,
  SHARED_DIR,
  DATA_DIR,
  CASES_DIR,
  loadConfig,
  publicConfig,
  updateConfig
} from './server/config.mjs';
import { PROVIDERS } from './server/providers.mjs';
import { LITERATURE_SOURCE_INFO } from './server/sources.mjs';
import { listCases, getCase, saveCase, deleteCase } from './server/store.mjs';
import { testLlmConnection } from './server/llm.mjs';
import { runAnalysis, UserError } from './server/pipeline.mjs';
import {
  createUser,
  authenticateUser,
  createSession,
  getSessionUser,
  destroySession,
  sessionTokenFromRequest,
  sessionCookie,
  clearSessionCookie,
  deleteUserAccount,
  getAuthPolicy,
  userCasesDir,
  userDirFor,
  parseCookieHeader
} from './server/auth.mjs';
import { readFeedback, recordFeedback, summarizeFeedback } from './server/feedback.mjs';
import { transcribeAvailable, transcribeAudioFile, transcribeModelInfo, stopWhisperWorker } from './server/whisper.mjs';
import {
  loadConfigForUser,
  updateConfigForUser,
  publicProviders,
  isAllowedPublicProvider
} from './server/user-config.mjs';

const VERSION = '1.3.0';
const PUBLIC_MODE = ['1', 'true', 'yes'].includes(String(process.env.KLINIK_PUBLIC || '').toLowerCase());
const LINK_TOKEN = String(process.env.KLINIK_LINK_TOKEN || '').trim();
const GATE_COOKIE = 'kr_gate';
const MAX_BODY_ANALYZE = 12_000_000;
const MAX_BODY_DEFAULT = 14_000_000;
const MAX_BODY_AUTH = 20_000;
const MAX_BODY_TRANSCRIBE = 9_000_000;
const MAX_AUDIO_BYTES = 6_000_000;

function audioExtForMime(mime) {
  const m = String(mime || '').toLowerCase();
  if (m.includes('mp4') || m.includes('m4a') || m.includes('aac')) return '.m4a';
  if (m.includes('ogg')) return '.ogg';
  if (m.includes('wav')) return '.wav';
  if (m.includes('mpeg') || m.includes('mp3')) return '.mp3';
  if (m.includes('flac')) return '.flac';
  return '.webm';
}
const CASE_ID_RE = /^[a-zA-Z0-9_-]{8,80}$/;
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8'
};

function securityHeaders(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive, nosnippet');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=()');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"
  );
  const https = req.headers['x-forwarded-proto'] === 'https' || Boolean(req.socket.encrypted);
  if (https && process.env.KLINIK_HSTS !== '0') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
}

function sendJson(res, status, obj, extraHeaders = {}) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
    ...extraHeaders
  });
  res.end(body);
}

function readBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let done = false;
    req.on('data', (chunk) => {
      if (done) return;
      total += chunk.length;
      if (total > maxBytes) {
        done = true;
        const err = new Error('İstek gövdesi çok büyük.');
        err.status = 413;
        reject(err);
        req.resume();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (done) return;
      done = true;
      resolve(Buffer.concat(chunks).toString('utf8'));
    });
    req.on('error', (err) => {
      if (!done) reject(err);
    });
  });
}

async function readJson(req, maxBytes) {
  const raw = await readBody(req, maxBytes);
  if (!raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not object');
    return parsed;
  } catch {
    const err = new Error('Geçersiz JSON gövdesi.');
    err.status = 400;
    throw err;
  }
}

function requestHost(req) {
  const forwarded = String(req.headers['x-forwarded-host'] || '').split(',')[0].trim();
  return forwarded || req.headers.host || '';
}

function isAllowedOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true; // tarayıcı dışı istemciler (curl, testler, iOS arka planı)
  if (origin === 'null') return false;
  const host = requestHost(req);
  if (!host) return false;
  try {
    const o = new URL(origin);
    const h = new URL(`${o.protocol}//${host}`);
    return o.host === h.host;
  } catch {
    return false;
  }
}

function isSecureCookie(req) {
  if (process.env.KLINIK_COOKIE_SECURE === '0') return false;
  if (process.env.KLINIK_COOKIE_SECURE === '1') return true;
  return req.headers['x-forwarded-proto'] === 'https' || Boolean(req.socket.encrypted);
}

function clientIp(req) {
  if (process.env.KLINIK_TRUST_PROXY === '1') {
    const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    if (forwarded) return forwarded;
  }
  return req.socket.remoteAddress || 'unknown';
}

// --- Basit bellek içi hız sınırlayıcı --------------------

const rateBuckets = new Map();

function rateLimit(key, limit, windowMs) {
  const now = Date.now();
  let hits = rateBuckets.get(key) || [];
  hits = hits.filter((t) => now - t < windowMs);
  if (hits.length >= limit) {
    rateBuckets.set(key, hits);
    const retryAfter = Math.max(1, Math.ceil((hits[0] + windowMs - now) / 1000));
    return { ok: false, retryAfter };
  }
  hits.push(now);
  rateBuckets.set(key, hits);
  if (rateBuckets.size > 5000) {
    for (const [k, arr] of rateBuckets) {
      const alive = arr.filter((t) => now - t < 60 * 60 * 1000);
      if (alive.length) rateBuckets.set(k, alive);
      else rateBuckets.delete(k);
    }
  }
  return { ok: true };
}

function tooMany(res, retryAfter, message = 'Çok fazla istek. Lütfen biraz sonra tekrar deneyin.') {
  sendJson(res, 429, { error: message }, { 'Retry-After': String(retryAfter) });
}

// --- Statik dosyalar -------------------------------------

async function serveStatic(req, res, pathname) {
  let baseDir = PUBLIC_DIR;
  let rel = pathname === '/' ? '/index.html' : pathname;
  if (pathname.startsWith('/shared/')) {
    baseDir = SHARED_DIR;
    rel = pathname.slice('/shared'.length);
    if (!/^\/[a-zA-Z0-9_-]+\.mjs$/.test(rel)) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Bulunamadı');
      return;
    }
  }
  let decoded;
  try {
    decoded = decodeURIComponent(rel);
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Geçersiz istek');
    return;
  }
  if (decoded.includes('\0')) {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Geçersiz istek');
    return;
  }
  const full = path.resolve(baseDir, `.${decoded}`);
  if (!full.startsWith(path.resolve(baseDir) + path.sep)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Yasak');
    return;
  }
  let stat;
  try {
    stat = await fsp.stat(full);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bulunamadı');
    return;
  }
  if (stat.isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bulunamadı');
    return;
  }
  const ext = path.extname(full).toLowerCase();
  const type = MIME[ext] || 'application/octet-stream';
  const noCache = ['.html', '.js', '.mjs', '.css', '.webmanifest'].includes(ext) || pathname === '/sw.js';
  const headers = {
    'Content-Type': type,
    'Content-Length': stat.size,
    'Cache-Control': noCache ? 'no-cache' : 'public, max-age=3600'
  };
  if (req.method === 'HEAD') {
    res.writeHead(200, headers);
    res.end();
    return;
  }
  res.writeHead(200, headers);
  fs.createReadStream(full).pipe(res);
}

// --- Değerlendirme (SSE) ---------------------------------

function handleAnalyze(req, res, { cfg, feedback = null }) {
  let closed = false;
  let heartbeat = null;
  const send = (event, data) => {
    if (closed || res.writableEnded) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no'
  });
  res.write(': connected\n\n');
  heartbeat = setInterval(() => {
    if (!closed && !res.writableEnded) res.write(': ping\n\n');
  }, 15000);
  res.on('close', () => {
    closed = true;
    if (heartbeat) clearInterval(heartbeat);
  });

  readJson(req, MAX_BODY_ANALYZE)
    .then(async (body) => {
      try {
        await runAnalysis({ body, emit: (event, data) => send(event, data), cfg, feedback });
      } catch (err) {
        if (err instanceof UserError) {
          send('error', { message: err.message });
        } else {
          console.error('[analyze] hata:', err);
          send('error', { message: 'Değerlendirme sırasında beklenmeyen bir hata oluştu. Ayrıntılar sunucu konsolunda.' });
        }
      } finally {
        if (heartbeat) clearInterval(heartbeat);
        if (!res.writableEnded) res.end();
      }
    })
    .catch((err) => {
      if (heartbeat) clearInterval(heartbeat);
      send('error', { message: err?.message || 'İstek okunamadı.' });
      if (!res.writableEnded) res.end();
    });
}

// --- API --------------------------------------------------

function currentUser(req) {
  if (!PUBLIC_MODE) return null;
  return getSessionUser(sessionTokenFromRequest(req));
}

function setSession(res, req, userId) {
  const session = createSession(userId);
  res.setHeader('Set-Cookie', sessionCookie(session.token, { secure: isSecureCookie(req), maxAgeSec: session.maxAgeSec }));
}

async function handleApi(req, res, url) {
  const pathname = url.pathname;
  const method = req.method || 'GET';

  if (pathname.startsWith('/api/') && method !== 'GET' && method !== 'HEAD') {
    if (!isAllowedOrigin(req)) {
      sendJson(res, 403, { error: 'Bu istek kaynağına izin verilmiyor.' });
      return true;
    }
    if (method !== 'DELETE') {
      const contentType = String(req.headers['content-type'] || '');
      if (!contentType.toLowerCase().includes('application/json')) {
        sendJson(res, 415, { error: 'Content-Type application/json olmalı.' });
        return true;
      }
    }
  }

  if (pathname === '/api/health' && method === 'GET') {
    sendJson(res, 200, { ok: true, name: 'KlinikRehber', version: VERSION, mode: PUBLIC_MODE ? 'public' : 'local', transcribe: transcribeAvailable() });
    return true;
  }

  if (pathname === '/api/meta' && method === 'GET') {
    sendJson(res, 200, {
      version: VERSION,
      mode: PUBLIC_MODE ? 'public' : 'local',
      providers: PUBLIC_MODE ? publicProviders() : Object.values(PROVIDERS),
      literatureSources: LITERATURE_SOURCE_INFO,
      transcribe: transcribeModelInfo()
    });
    return true;
  }

  // --- Kimlik doğrulama uç noktaları ---------------------
  if (pathname === '/api/auth/me' && method === 'GET') {
    if (!PUBLIC_MODE) {
      sendJson(res, 200, { mode: 'local', authRequired: false, user: null, registrationOpen: false, inviteRequired: false });
      return true;
    }
    const policy = getAuthPolicy();
    sendJson(res, 200, {
      mode: 'public',
      authRequired: true,
      user: currentUser(req),
      registrationOpen: policy.registrationOpen,
      inviteRequired: policy.inviteRequired
    });
    return true;
  }

  if (pathname === '/api/auth/register' && method === 'POST') {
    if (!PUBLIC_MODE) {
      sendJson(res, 400, { error: 'Bu sunucu yerel modda çalışıyor; kayıt gerekmez.' });
      return true;
    }
    const rl = rateLimit(`register:${clientIp(req)}`, 10, 15 * 60 * 1000);
    if (!rl.ok) { tooMany(res, rl.retryAfter, 'Çok fazla kayıt denemesi. Lütfen biraz sonra tekrar deneyin.'); return true; }
    const body = await readJson(req, MAX_BODY_AUTH);
    const user = createUser(body);
    setSession(res, req, user.id);
    sendJson(res, 201, { ok: true, user });
    return true;
  }

  if (pathname === '/api/auth/login' && method === 'POST') {
    if (!PUBLIC_MODE) {
      sendJson(res, 400, { error: 'Bu sunucu yerel modda çalışıyor; giriş gerekmez.' });
      return true;
    }
    const body = await readJson(req, MAX_BODY_AUTH);
    const email = String(body.email || '').trim().toLowerCase().slice(0, 254);
    const ipLimit = rateLimit(`login-ip:${clientIp(req)}`, 30, 15 * 60 * 1000);
    const emailLimit = rateLimit(`login-mail:${email}`, 10, 15 * 60 * 1000);
    if (!ipLimit.ok || !emailLimit.ok) {
      tooMany(res, !ipLimit.ok ? ipLimit.retryAfter : emailLimit.retryAfter, 'Çok fazla giriş denemesi. Lütfen biraz sonra tekrar deneyin.');
      return true;
    }
    const user = authenticateUser({ email, password: body.password });
    setSession(res, req, user.id);
    sendJson(res, 200, { ok: true, user });
    return true;
  }

  if (pathname === '/api/auth/logout' && method === 'POST') {
    if (PUBLIC_MODE) destroySession(sessionTokenFromRequest(req));
    res.setHeader('Set-Cookie', clearSessionCookie({ secure: isSecureCookie(req) }));
    sendJson(res, 200, { ok: true });
    return true;
  }

  // --- Korumalı uç noktalar ------------------------------
  let user = null;
  if (PUBLIC_MODE) {
    user = currentUser(req);
    if (!user) {
      sendJson(res, 401, { error: 'Oturum gerekli. Lütfen giriş yapın.', code: 'AUTH_REQUIRED' });
      return true;
    }
  }
  const cfg = PUBLIC_MODE ? loadConfigForUser(user.id) : loadConfig();
  const casesDir = PUBLIC_MODE ? userCasesDir(user.id) : CASES_DIR;
  const feedbackFile = PUBLIC_MODE ? path.join(userDirFor(user.id), 'feedback.json') : path.join(DATA_DIR, 'feedback.json');

  if (pathname === '/api/transcribe' && method === 'POST') {
    const rlKey = PUBLIC_MODE ? `transcribe:${user.id}` : `transcribe:${clientIp(req)}`;
    const rl = rateLimit(rlKey, 22, 60 * 1000);
    if (!rl.ok) { tooMany(res, rl.retryAfter, 'Çok fazla sesli dikte isteği. Bir dakika içinde tekrar deneyin.'); return true; }
    if (!transcribeAvailable()) {
      sendJson(res, 503, { error: 'Konuşma tanıma motoru bu sunucuda kurulu değil.', code: 'TRANSCRIBE_UNAVAILABLE' });
      return true;
    }
    let body;
    try { body = await readJson(req, MAX_BODY_TRANSCRIBE); } catch (err) {
      sendJson(res, err.status || 400, { error: err.message || 'Geçersiz istek.' });
      return true;
    }
    const rawAudio = typeof body.audio === 'string' ? body.audio.replace(/^data:[^;]+;base64,/, '').trim() : '';
    if (!rawAudio) { sendJson(res, 400, { error: 'Ses kaydı gönderilmedi.' }); return true; }
    const buf = Buffer.from(rawAudio, 'base64');
    if (!buf.length) { sendJson(res, 400, { error: 'Ses kaydı boş.' }); return true; }
    if (buf.length > MAX_AUDIO_BYTES) { sendJson(res, 413, { error: 'Ses kaydı çok uzun.' }); return true; }
    const mime = String(body.mime || '').toLowerCase().slice(0, 80);
    const requestedLang = String(body.language || process.env.WHISPER_LANGUAGE || 'tr');
    const language = /^[a-z]{2,5}(-[a-zA-Z]{2,5})?$/.test(requestedLang) ? requestedLang : 'tr';
    const ext = audioExtForMime(mime);
    let tmpFile = '';
    try {
      const dir = path.join(os.tmpdir(), 'klinikrehber-voice');
      await fsp.mkdir(dir, { recursive: true });
      tmpFile = path.join(dir, `voice-${Date.now()}-${crypto.randomBytes(5).toString('hex')}${ext}`);
      await fsp.writeFile(tmpFile, buf);
      const started = Date.now();
      const result = await transcribeAudioFile(tmpFile, { language, timeoutMs: 110000 });
      sendJson(res, 200, {
        ok: true,
        text: String(result.text || '').trim(),
        language: result.language || language,
        duration: result.duration || 0,
        ms: Date.now() - started
      });
    } catch (err) {
      if (err?.unavailable) {
        sendJson(res, 503, { error: 'Konuşma tanıma motoru şu anda kullanılamıyor.', code: 'TRANSCRIBE_UNAVAILABLE' });
      } else if (err?.timeout) {
        sendJson(res, 504, { error: 'Ses metne çevrilirken zaman aşımı oluştu. Kısa kayıtlarla tekrar deneyin.' });
      } else {
        console.error('[transcribe] hata:', err?.message || err);
        sendJson(res, 422, { error: 'Ses metne çevrilemedi. Kısa ve net konuşmayı deneyin.' });
      }
    } finally {
      if (tmpFile) fsp.unlink(tmpFile).catch(() => {});
      // Eski geçici ses dosyalarını (1 saatten eski) fırsat buldukça temizle
      const dir = path.join(os.tmpdir(), 'klinikrehber-voice');
      fsp.readdir(dir).then((names) => {
        const cutoff = Date.now() - 60 * 60 * 1000;
        for (const name of names) {
          if (!name.startsWith('voice-')) continue;
          const full = path.join(dir, name);
          fsp.stat(full).then((st) => { if (st.mtimeMs < cutoff) fsp.unlink(full).catch(() => {}); }).catch(() => {});
        }
      }).catch(() => {});
    }
    return true;
  }

  if (pathname === '/api/feedback' && method === 'POST') {
    if (PUBLIC_MODE) {
      const rl = rateLimit(`feedback:${user.id}`, 40, 60 * 1000);
      if (!rl.ok) { tooMany(res, rl.retryAfter); return true; }
    }
    const body = await readJson(req, 100_000);
    try {
      const data = recordFeedback(feedbackFile, {
        entryId: body.entryId,
        score: body.score,
        specialty: body.specialty,
        setting: body.setting,
        sources: body.sources
      });
      const summary = summarizeFeedback(data, { specialty: body.specialty, setting: body.setting });
      sendJson(res, 200, { ok: true, count: Object.keys(data.entries || {}).length, summary });
    } catch (err) {
      sendJson(res, 400, { error: err.message || 'Geri bildirim kaydedilemedi.' });
    }
    return true;
  }

  if (pathname === '/api/account' && method === 'DELETE') {
    if (!PUBLIC_MODE) {
      sendJson(res, 400, { error: 'Hesap silme yalnızca herkese açık modda kullanılabilir.' });
      return true;
    }
    const rl = rateLimit(`account-delete:${user.id}`, 5, 15 * 60 * 1000);
    if (!rl.ok) { tooMany(res, rl.retryAfter); return true; }
    const body = await readJson(req, MAX_BODY_AUTH);
    deleteUserAccount(user.id, body.password);
    res.setHeader('Set-Cookie', clearSessionCookie({ secure: isSecureCookie(req) }));
    sendJson(res, 200, { ok: true });
    return true;
  }

  if (pathname === '/api/config') {
    if (method === 'GET') {
      sendJson(res, 200, publicConfig(cfg));
      return true;
    }
    if (method === 'PUT') {
      const body = await readJson(req, 100_000);
      try {
        const next = PUBLIC_MODE ? updateConfigForUser(user.id, body) : updateConfig(body);
        sendJson(res, 200, publicConfig(next));
      } catch (err) {
        sendJson(res, 400, { error: err.message });
      }
      return true;
    }
  }

  if (pathname === '/api/test' && method === 'POST') {
    if (PUBLIC_MODE) {
      const rl = rateLimit(`test:${user.id}`, 10, 60 * 1000);
      if (!rl.ok) { tooMany(res, rl.retryAfter, 'Çok fazla bağlantı testi. Lütfen biraz bekleyin.'); return true; }
    }
    const body = await readJson(req, 100_000);
    const override = {};
    try {
      if (body.provider) {
        if (PUBLIC_MODE && !isAllowedPublicProvider(body.provider)) throw new Error('Bu AI sağlayıcısı bu sitede kullanılamıyor.');
        override.provider = body.provider;
      }
      if (body.model) override.model = String(body.model).slice(0, 200);
      if (!PUBLIC_MODE && body.baseUrl) override.baseUrl = String(body.baseUrl).slice(0, 500);
      if (typeof body.apiKey === 'string' && body.apiKey.trim()) override.apiKey = body.apiKey.trim().slice(0, 500);
      const result = await testLlmConnection(cfg, override);
      sendJson(res, 200, result);
    } catch (err) {
      sendJson(res, 200, { ok: false, error: err?.message || 'Bağlantı testi başarısız.' });
    }
    return true;
  }

  if (pathname === '/api/analyze' && method === 'POST') {
    if (PUBLIC_MODE) {
      const limit = Number.parseInt(process.env.KLINIK_ANALYZE_PER_MIN || '12', 10) || 12;
      const rl = rateLimit(`analyze:${user.id}`, Math.max(1, limit), 60 * 1000);
      if (!rl.ok) {
        tooMany(res, rl.retryAfter, 'Çok fazla değerlendirme isteği. Bir dakika içinde tekrar deneyin.');
        return true;
      }
    }
    handleAnalyze(req, res, { cfg, feedback: readFeedback(feedbackFile) });
    return true;
  }

  if (pathname === '/api/cases' && method === 'GET') {
    sendJson(res, 200, { cases: listCases(casesDir) });
    return true;
  }

  const caseMatch = pathname.match(/^\/api\/cases\/([a-zA-Z0-9_-]{8,80})$/);
  if (caseMatch) {
    const id = caseMatch[1];
    if (method === 'GET') {
      const c = getCase(id, casesDir);
      if (!c) sendJson(res, 404, { error: 'Vaka bulunamadı.' });
      else sendJson(res, 200, c);
      return true;
    }
    if (method === 'PUT') {
      const body = await readJson(req, MAX_BODY_DEFAULT);
      const saved = saveCase({ ...body, id }, casesDir);
      sendJson(res, 200, saved);
      return true;
    }
    if (method === 'DELETE') {
      const ok = deleteCase(id, casesDir);
      sendJson(res, ok ? 200 : 404, ok ? { ok: true } : { error: 'Vaka bulunamadı.' });
      return true;
    }
  }

  return false;
}

async function onRequest(req, res) {
  securityHeaders(req, res);
  let url;
  try {
    url = new URL(req.url || '/', `http://${requestHost(req) || '127.0.0.1'}`);
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Geçersiz istek');
    return;
  }
  // Gizli erişim linki: KLINIK_LINK_TOKEN doluysa yalnızca /g/<token> ile çerez alanlar girebilir.
  if (LINK_TOKEN) {
    const method = req.method || 'GET';
    const gateMatch = url.pathname.match(/^\/g\/([^/]+)\/?$/);
    if (gateMatch && (method === 'GET' || method === 'HEAD')) {
      let given = '';
      try { given = decodeURIComponent(gateMatch[1]); } catch { given = ''; }
      const a = Buffer.from(given);
      const b = Buffer.from(LINK_TOKEN);
      const ok = a.length === b.length && a.length > 0 && crypto.timingSafeEqual(a, b);
      if (ok) {
        const secret = process.env.KLINIK_SECRET || LINK_TOKEN;
        const val = crypto.createHmac('sha256', secret).update(`klinik-gate:${LINK_TOKEN}`).digest('hex');
        const cookie = `${GATE_COOKIE}=${val}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000${isSecureCookie(req) ? '; Secure' : ''}`;
        res.writeHead(302, { Location: '/', 'Set-Cookie': cookie, 'Cache-Control': 'no-store' });
        res.end();
        return;
      }
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end('Bulunamadı');
      return;
    }
    const allowedWithoutGate = url.pathname === '/api/health' || url.pathname === '/robots.txt';
    if (!allowedWithoutGate) {
      const secret = process.env.KLINIK_SECRET || LINK_TOKEN;
      const expected = crypto.createHmac('sha256', secret).update(`klinik-gate:${LINK_TOKEN}`).digest('hex');
      const given = parseCookieHeader(req.headers.cookie)[GATE_COOKIE] || '';
      const a = Buffer.from(given);
      const b = Buffer.from(expected);
      const ok = a.length === b.length && a.length > 0 && crypto.timingSafeEqual(a, b);
      if (!ok) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end('Bulunamadı');
        return;
      }
    }
  }
  try {
    if (url.pathname.startsWith('/api/')) {
      const handled = await handleApi(req, res, url);
      if (!handled) {
        sendJson(res, 404, { error: 'API uç noktası bulunamadı.' });
      }
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Yöntem desteklenmiyor');
      return;
    }
    await serveStatic(req, res, url.pathname);
  } catch (err) {
    if (res.headersSent) {
      console.error('[server] yanıt sırasında hata:', err);
      try { res.end(); } catch { /* yoksay */ }
      return;
    }
    const status = err?.status && Number.isInteger(err.status) ? err.status : 500;
    if (status >= 500) console.error('[server] hata:', err);
    sendJson(res, status, { error: status >= 500 ? 'Sunucu hatası.' : err.message || 'İstek hatası.' });
  }
}

function openBrowser(url) {
  try {
    if (process.env.NO_OPEN === '1') return;
    if (process.platform === 'win32') {
      spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    } else if (process.platform === 'darwin') {
      spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
    } else {
      spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
    }
  } catch {
    /* tarayıcı otomatik açılamadı */
  }
}

async function listenLocalWithFallback(server, startPort, bindHost = '127.0.0.1') {
  for (let port = startPort; port < startPort + 20; port++) {
    try {
      await new Promise((resolve, reject) => {
        const onError = (err) => {
          server.off('listening', onListening);
          reject(err);
        };
        const onListening = () => {
          server.off('error', onError);
          resolve();
        };
        server.once('error', onError);
        server.once('listening', onListening);
        server.listen(port, bindHost);
      });
      return port;
    } catch (err) {
      if (err.code !== 'EADDRINUSE') throw err;
    }
  }
  throw new Error('Uygun boş port bulunamadı.');
}

async function listenPublic(server, port, host) {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, resolve);
  });
  return port;
}

const server = http.createServer(onRequest);
server.requestTimeout = 0;
server.headersTimeout = 65000;
server.keepAliveTimeout = 65000;

const startPort = Number.parseInt(process.env.PORT || '4173', 10) || 4173;
const host = String(process.env.HOST || (PUBLIC_MODE ? '0.0.0.0' : '127.0.0.1')).trim() || '127.0.0.1';
try {
  const port = PUBLIC_MODE ? await listenPublic(server, startPort, host) : await listenLocalWithFallback(server, startPort, host);
  const displayHost = host === '0.0.0.0' ? 'localhost' : host;
  const url = `http://${displayHost}:${port}`;
  const cfg = loadConfig();
  const pc = publicConfig(cfg);
  console.log('');
  console.log('  KlinikRehber çalışıyor');
  console.log(`  → ${PUBLIC_MODE ? `http://${host}:${port} (herkese açık mod)` : url}`);
  if (host === '0.0.0.0') {
    for (const list of Object.values(os.networkInterfaces())) {
      for (const ni of list || []) {
        if (ni.family === 'IPv4' && !ni.internal && !ni.address.startsWith('169.254.')) {
          console.log(`  → http://${ni.address}:${port} (aynı Wi-Fi / yerel ağ)`);
        }
      }
    }
  }
  console.log(`  Veri klasörü: ${DATA_DIR}`);
  console.log(`  Mod: ${PUBLIC_MODE ? 'herkese açık (hesap + kullanıcı başına veri)' : 'yerel (tek kullanıcı)'}`);
  if (LINK_TOKEN) console.log('  Gizli erişim: yalnızca /g/<KLINIK_LINK_TOKEN> bağlantısıyla girilir (diğer istekler 404).');
  console.log(`  AI sağlayıcısı: ${pc.provider} · ${pc.model}${pc.configured ? ' (hazır)' : ' (yapılandırılmadı - yerel güvenlik modu)'}`);
  if (PUBLIC_MODE) {
    console.log(`  Kayıt: ${getAuthPolicy().registrationOpen ? 'açık' : 'kapalı'}${getAuthPolicy().inviteRequired ? ' (davet kodu gerekli)' : ''}`);
  }
  console.log('  Kapatmak için Ctrl+C');
  console.log('');
  if (!PUBLIC_MODE && !process.argv.includes('--no-open')) openBrowser(url);
} catch (err) {
  console.error('Sunucu başlatılamadı:', err.message);
  process.exit(1);
}

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    console.log('\nKlinikRehber kapatılıyor');
    stopWhisperWorker();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 1500).unref();
  });
}

process.on('unhandledRejection', (reason) => {
  console.error('[unhandledRejection]', reason);
});
