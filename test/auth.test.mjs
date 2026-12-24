import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const port = srv.address().port;
      srv.close(() => resolve(port));
    });
  });
}

async function waitHealth(base, child, timeoutMs = 12000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (child.exitCode !== null) throw new Error(`Sunucu erken kapandı (kod ${child.exitCode}).`);
    try {
      const r = await fetch(`${base}/api/health`);
      if (r.ok) return;
    } catch { /* henüz açılmadı */ }
    await new Promise((r) => setTimeout(r, 120));
  }
  throw new Error('Sunucu zamanında açılmadı.');
}

test('herkese açık mod: kayıt, oturum, kullanıcı izolasyonu, ayar/anahtar gizliliği ve hesap silme', async () => {
  const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'klinik-public-test-'));
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const env = { ...process.env };
  for (const k of ['OPENCODE_GO_API_KEY', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'GEMINI_API_KEY', 'GOOGLE_API_KEY', 'OPENROUTER_API_KEY', 'CUSTOM_LLM_API_KEY']) delete env[k];
  Object.assign(env, {
    PORT: String(port),
    HOST: '127.0.0.1',
    KLINIK_PUBLIC: '1',
    KLINIK_DATA_DIR: tmpData,
    KLINIK_COOKIE_SECURE: '0',
    KLINIK_ALLOW_REGISTRATION: '1',
    KLINIK_SECRET: 'test-secret-for-auth-suite',
    NO_OPEN: '1',
    NODE_ENV: 'test'
  });
  delete env.KLINIK_INVITE_CODE;
  delete env.KLINIK_MAX_USERS;
  const child = spawn(process.execPath, ['server.mjs', '--no-open'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', (d) => { stderr += d.toString(); });

  const call = async (p, { method = 'GET', body, cookie, origin } = {}) => {
    const headers = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (cookie) headers.Cookie = cookie;
    if (origin) headers.Origin = origin;
    const res = await fetch(`${base}${p}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
    const text = await res.text();
    let data;
    try { data = JSON.parse(text); } catch { data = text; }
    return { status: res.status, data, cookie: (res.headers.get('set-cookie') || '').split(';')[0] };
  };

  try {
    await waitHealth(base, child);

    // Giriş öncesi korumalı uç noktalar kapalı
    assert.equal((await call('/api/auth/me')).data.authRequired, true);
    assert.equal((await call('/api/auth/me')).data.user, null);
    assert.equal((await call('/api/cases')).status, 401);
    assert.equal((await call('/api/config')).status, 401);
    assert.equal((await call('/api/analyze', { method: 'POST', body: { mode: 'initial', patient: { complaints: 'x' } } })).status, 401);

    // Kayıt doğrulamaları
    assert.equal((await call('/api/auth/register', { method: 'POST', body: { email: 'a@example.com', password: 'kisa', acceptTerms: true } })).status, 400);
    assert.equal((await call('/api/auth/register', { method: 'POST', body: { email: 'a@example.com', password: 'GucluSifre123', acceptTerms: false } })).status, 400);

    const regA = await call('/api/auth/register', { method: 'POST', body: { email: 'A@Example.com', password: 'GucluSifre123', name: 'Dr. A', acceptTerms: true } });
    assert.equal(regA.status, 201, JSON.stringify(regA.data));
    assert.equal(regA.data.user.email, 'a@example.com');
    assert.ok(regA.cookie.startsWith('kr_session='));
    const cookieA = regA.cookie;
    const idA = regA.data.user.id;
    assert.equal((await call('/api/auth/register', { method: 'POST', body: { email: 'a@example.com', password: 'GucluSifre123', acceptTerms: true } })).status, 409);

    // Meta sağlayıcı listesi herkese açık modda sınırlı
    const meta = await call('/api/meta');
    assert.equal(meta.data.mode, 'public');
    assert.ok(meta.data.providers.some((p) => p.id === 'deepseek_high'));
    assert.ok(!meta.data.providers.some((p) => p.id === 'custom' || p.id === 'ollama'));

    // Kullanıcı ayarı: API anahtarı şifreli saklanır, yanıtta dönmez; taban URL kilitli
    const cfgA0 = await call('/api/config', { cookie: cookieA });
    assert.equal(cfgA0.status, 200);
    assert.equal(cfgA0.data.provider, 'deepseek_high');
    const saved = await call('/api/config', { method: 'PUT', cookie: cookieA, body: { provider: 'deepseek_high', model: 'deepseek-v4.1-flash', apiKey: 'sk-test-secret-123', maxSources: 7 } });
    assert.equal(saved.status, 200, JSON.stringify(saved.data));
    assert.equal(saved.data.hasKey, true);
    assert.equal(saved.data.maxSources, 7);
    assert.ok(!JSON.stringify(saved.data).includes('sk-test-secret-123'));
    assert.equal(saved.data.model, 'deepseek-v4.1-flash');
    const userCfgFile = path.join(tmpData, 'auth', 'users', idA, 'config.json');
    const rawCfgFile = fs.readFileSync(userCfgFile, 'utf8');
    assert.ok(!rawCfgFile.includes('sk-test-secret-123'));
    assert.ok(rawCfgFile.includes('enc:v1:'));

    // SSRF / izin verilmeyen sağlayıcı ve kaynak engelleri
    assert.equal((await call('/api/config', { method: 'PUT', cookie: cookieA, body: { provider: 'custom', model: 'x', baseUrl: 'http://127.0.0.1:9/v1' } })).status, 400);
    assert.equal((await call('/api/config', { method: 'PUT', cookie: cookieA, body: { provider: 'deepseek_high', baseUrl: 'http://169.254.169.254/latest' } })).status, 400);
    // Yabancı Origin ile değiştirme isteği reddedilir
    assert.equal((await call('/api/config', { method: 'PUT', cookie: cookieA, origin: 'https://evil.example', body: { model: 'x' } })).status, 403);

    // Kaynak uygunluk puanı (1–10) kaydedilir ve kullanıcıya özel özet döner
    const fbOk = await call('/api/feedback', { method: 'POST', cookie: cookieA, body: { entryId: 'entry_test_001', score: 10, specialty: 'acil', setting: 'acil_servis', sources: [{ provider: 'nice', org: 'NICE', kind: 'guideline' }] } });
    assert.equal(fbOk.status, 200, JSON.stringify(fbOk.data));
    assert.equal(fbOk.data.ok, true);
    assert.match(fbOk.data.summary || '', /NICE/);
    assert.equal((await call('/api/feedback', { method: 'POST', cookie: cookieA, body: { entryId: 'entry_test_001', score: 11, sources: [] } })).status, 400);
    assert.equal((await call('/api/feedback', { method: 'POST', body: { entryId: 'entry_test_001', score: 8, sources: [] } })).status, 401);

    // Vaka kaydı ve kullanıcı izolasyonu
    const caseId = 'case_aaaaaaaaaaaa';
    const savedCase = await call(`/api/cases/${caseId}`, { method: 'PUT', cookie: cookieA, body: { id: caseId, title: 'A hastası', patient: { age: '70', complaints: 'öksürük' }, entries: [] } });
    assert.equal(savedCase.status, 200);
    assert.equal((await call('/api/cases', { cookie: cookieA })).data.cases.length, 1);

    const regB = await call('/api/auth/register', { method: 'POST', body: { email: 'b@example.com', password: 'BaskaSifre456', acceptTerms: true } });
    assert.equal(regB.status, 201);
    const cookieB = regB.cookie;
    assert.equal((await call('/api/cases', { cookie: cookieB })).data.cases.length, 0);
    assert.equal((await call(`/api/cases/${caseId}`, { cookie: cookieB })).status, 404);
    assert.equal((await call(`/api/cases/${caseId}`, { method: 'DELETE', cookie: cookieB })).status, 404);
    assert.equal((await call('/api/config', { cookie: cookieB })).data.hasKey, false);
    assert.equal((await call('/api/config', { cookie: cookieB })).data.model, 'deepseek-v4.1-flash-fast');
    // B, A'nın kaydını silemez / göremez
    assert.equal((await call('/api/cases', { cookie: cookieA })).data.cases.length, 1);

    // Çıkış ve oturum iptali
    assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'a@example.com', password: 'yanlis' } })).status, 401);
    const loginA = await call('/api/auth/login', { method: 'POST', body: { email: 'a@example.com', password: 'GucluSifre123' } });
    assert.equal(loginA.status, 200);
    const cookieA2 = loginA.cookie;
    assert.ok(cookieA2 && cookieA2 !== cookieA);
    assert.equal((await call('/api/cases', { cookie: cookieA2 })).data.cases.length, 1);
    assert.equal((await call('/api/auth/logout', { method: 'POST', cookie: cookieA2, body: {} })).status, 200);
    assert.equal((await call('/api/cases', { cookie: cookieA2 })).status, 401);

    // Hesap silme: yanlış şifre reddedilir, doğru şifre tüm veriyi siler
    assert.equal((await call('/api/account', { method: 'DELETE', cookie: cookieA, body: { password: 'yanlis' } })).status, 401);
    const del = await call('/api/account', { method: 'DELETE', cookie: cookieA, body: { password: 'GucluSifre123' } });
    assert.equal(del.status, 200, JSON.stringify(del.data));
    assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'a@example.com', password: 'GucluSifre123' } })).status, 401);
    assert.equal(fs.existsSync(path.join(tmpData, 'auth', 'users', idA)), false);
    assert.equal(fs.existsSync(path.join(tmpData, 'auth', 'users', idA, 'cases', `${caseId}.json`)), false);
    // B etkilenmez
    assert.equal((await call('/api/cases', { cookie: cookieB })).status, 200);
  } finally {
    try { child.kill(); } catch { /* yoksay */ }
    await new Promise((resolve) => { const t = setTimeout(resolve, 1500); child.once('exit', () => { clearTimeout(t); resolve(); }); });
    try { fs.rmSync(tmpData, { recursive: true, force: true }); } catch { /* yoksay */ }
  }
});
