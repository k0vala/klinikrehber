// KlinikRehber — yerel Whisper (faster-whisper) çalışan süreç köprüsü.
// Model bir kez yüklenir; ses dosyaları sırayla worker'a gönderilir.
// Python veya faster-whisper kurulu değilse sessizce devre dışı kalır; istemci Web Speech'e döner.

import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { PROJECT_ROOT } from './paths.mjs';

const WORKER_SCRIPT = path.join(PROJECT_ROOT, 'server', 'whisper_worker.py');
const PYTHON = process.env.WHISPER_PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const ENABLED = !['0', 'false', 'no', 'off'].includes(String(process.env.KLINIK_TRANSCRIBE || '').toLowerCase());

let worker = null;
let workerReady = false;
let lastError = '';
let jobSeq = 0;
let availabilityCache = null;
const pending = new Map();

function commandWorks(cmd, args) {
  try {
    const r = spawnSync(cmd, args, { stdio: 'ignore', windowsHide: true, timeout: 4000 });
    return r.status === 0;
  } catch {
    return false;
  }
}

/** Yerel ses->metin motoru bu sunucuda kullanılabilir mi? (önbellekli, hafif kontrol) */
export function transcribeAvailable() {
  if (!ENABLED) return false;
  if (availabilityCache !== null) return availabilityCache;
  let ok = false;
  try {
    ok = fs.existsSync(WORKER_SCRIPT)
      && commandWorks(PYTHON, ['--version'])
      && commandWorks('ffmpeg', ['-version']);
  } catch {
    ok = false;
  }
  availabilityCache = ok;
  return ok;
}

export function transcribeModelInfo() {
  return {
    available: transcribeAvailable(),
    engine: 'whisper',
    model: process.env.WHISPER_MODEL || 'medium',
    workerReady
  };
}

function rejectAll(message) {
  for (const [, p] of pending) {
    clearTimeout(p.timer);
    p.reject(new Error(message));
  }
  pending.clear();
}

function markUnavailable(message, child) {
  availabilityCache = false;
  lastError = message;
  if (worker === child) { worker = null; workerReady = false; }
}

function ensureWorker() {
  if (worker && !worker.killed) return;
  workerReady = false;
  lastError = '';
  let child;
  try {
    child = spawn(PYTHON, [WORKER_SCRIPT], {
      cwd: PROJECT_ROOT,
      env: {
        ...process.env,
        PYTHONIOENCODING: 'utf-8',
        WHISPER_MODEL: process.env.WHISPER_MODEL || 'medium',
        WHISPER_DEVICE: process.env.WHISPER_DEVICE || 'cpu',
        WHISPER_COMPUTE: process.env.WHISPER_COMPUTE || 'int8',
        WHISPER_THREADS: process.env.WHISPER_THREADS || '8'
      },
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true
    });
  } catch (err) {
    markUnavailable(err.message || 'Python başlatılamadı.', null);
    throw new Error(lastError);
  }
  worker = child;
  let buf = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    buf += chunk;
    let idx;
    while ((idx = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line) continue;
      let msg;
      try { msg = JSON.parse(line); } catch { continue; }
      if (msg.ready === true) { workerReady = true; lastError = ''; continue; }
      if (msg.ready === false) {
        markUnavailable(msg.error || 'Konuşma tanıma modeli yüklenemedi.', child);
        rejectAll(lastError);
        continue;
      }
      const p = pending.get(msg.id);
      if (!p) continue;
      pending.delete(msg.id);
      clearTimeout(p.timer);
      if (msg.ok) p.resolve(msg);
      else p.reject(new Error(msg.error || 'Ses metne çevrilemedi.'));
    }
  });
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (d) => { lastError = (lastError + String(d)).slice(-1600); });
  child.on('error', (err) => {
    markUnavailable(err.message || 'Python çalıştırılamadı.', child);
    rejectAll(`Konuşma tanıma motoru başlatılamadı: ${lastError}`);
  });
  child.on('exit', (code, signal) => {
    if (worker === child) { worker = null; workerReady = false; }
    if (pending.size) rejectAll(`Konuşma tanıma motoru kapandı (${code ?? signal ?? 'bilinmiyor'}).`);
  });
}

/** Ses dosyasını yerel Whisper ile metne çevirir. */
export async function transcribeAudioFile(filePath, { language = 'tr', timeoutMs = 120000 } = {}) {
  if (!transcribeAvailable()) {
    const err = new Error('Konuşma tanıma motoru bu sunucuda kurulu değil.');
    err.unavailable = true;
    throw err;
  }
  ensureWorker();
  if (!worker) {
    const err = new Error(lastError || 'Konuşma tanıma motoru kullanılamıyor.');
    err.unavailable = true;
    throw err;
  }
  const id = ++jobSeq;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      const err = new Error('Konuşma tanıma zaman aşımına uğradı.');
      err.timeout = true;
      reject(err);
    }, timeoutMs);
    pending.set(id, { resolve, reject, timer });
    try {
      worker.stdin.write(`${JSON.stringify({ id, path: filePath, language })}\n`);
    } catch (err) {
      clearTimeout(timer);
      pending.delete(id);
      const e = new Error(`Konuşma tanıma motoruna gönderilemedi: ${err.message}`);
      e.unavailable = true;
      reject(e);
    }
  });
}

export function whisperInfo() {
  return {
    available: transcribeAvailable(),
    workerReady,
    pending: pending.size,
    python: PYTHON,
    lastError: workerReady ? '' : lastError.slice(-240)
  };
}

export function stopWhisperWorker() {
  availabilityCache = null;
  if (!worker) return;
  const w = worker;
  worker = null;
  workerReady = false;
  try { w.stdin.end(); } catch { /* yoksay */ }
  try { w.kill(); } catch { /* yoksay */ }
  rejectAll('Sunucu kapanıyor.');
}
