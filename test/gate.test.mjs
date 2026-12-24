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
    if (child.exitCode !== null) throw new Error(`Sunucu erken kapandı (${child.exitCode}).`);
    try { if ((await fetch(`${base}/api/health`)).ok) return; } catch { /* bekle */ }
    await new Promise((r) => setTimeout(r, 120));
  }
  throw new Error('Sunucu açılmadı.');
}

test('gizli erişim linki: token olmadan 404, /g/<token> çerez verip uygulamayı açar', async () => {
  const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'klinik-gate-test-'));
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const token = 'gizli-test-link-9f3a7c';
  const env = { ...process.env };
  for (const k of ['OPENCODE_GO_API_KEY', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'GEMINI_API_KEY', 'GOOGLE_API_KEY', 'OPENROUTER_API_KEY']) delete env[k];
  Object.assign(env, {
    PORT: String(port), HOST: '127.0.0.1', KLINIK_PUBLIC: '1', KLINIK_DATA_DIR: tmpData,
    KLINIK_COOKIE_SECURE: '0', KLINIK_ALLOW_REGISTRATION: '1', KLINIK_SECRET: 'gate-test-secret',
    KLINIK_LINK_TOKEN: token, NO_OPEN: '1', NODE_ENV: 'test'
  });
  delete env.KLINIK_INVITE_CODE;
  const child = spawn(process.execPath, ['server.mjs', '--no-open'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', (d) => { stderr += d.toString(); });

  const get = async (p, cookie = '') => {
    const res = await fetch(`${base}${p}`, { headers: cookie ? { Cookie: cookie } : {}, redirect: 'manual' });
    const text = await res.text();
    return { status: res.status, text, location: res.headers.get('location'), cookie: (res.headers.get('set-cookie') || '').split(';')[0], robots: res.headers.get('x-robots-tag') };
  };

  try {
    await waitHealth(base, child);
    // Token yok / yanlış → her şey 404, uygulama varlığı sızmıyor
    assert.equal((await get('/')).status, 404);
    assert.equal((await get('/app.js')).status, 404);
    assert.equal((await get('/api/auth/me')).status, 404);
    assert.equal((await get('/legal.html')).status, 404);
    assert.equal((await get(`/g/yanlis-token`)).status, 404);
    assert.equal((await get('/robots.txt')).status, 200);
    assert.match((await get('/robots.txt')).text, /Disallow: \//);
    // Sağlık ucu ve güvenlik başlıkları
    const health = await get('/api/health');
    assert.equal(health.status, 200);
    assert.match(health.robots || '', /noindex/);
    assert.match(health.robots || '', /nofollow/);

    // Doğru gizli link → çerez + yönlendirme
    const gate = await get(`/g/${token}`);
    assert.equal(gate.status, 302);
    assert.equal(gate.location, '/');
    assert.ok(gate.cookie.startsWith('kr_gate='));
    const cookie = gate.cookie;

    const home = await get('/', cookie);
    assert.equal(home.status, 200);
    assert.match(home.text, /KlinikRehber/);
    const appJs = await get('/app.js', cookie);
    assert.equal(appJs.status, 200);
    const me = await get('/api/auth/me', cookie);
    assert.equal(me.status, 200);
    assert.equal(JSON.parse(me.text).authRequired, true);

    // Çerez olmadan API yine kapalı
    assert.equal((await get('/api/cases')).status, 404);
  } finally {
    try { child.kill(); } catch { /* yoksay */ }
    await new Promise((resolve) => { const t = setTimeout(resolve, 1500); child.once('exit', () => { clearTimeout(t); resolve(); }); });
    try { fs.rmSync(tmpData, { recursive: true, force: true }); } catch { /* yoksay */ }
  }
});
