import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { CACHE_DIR } from './config.mjs';

const mem = new Map();
const MAX_MEM = 300;

function hashKey(key) {
  return crypto.createHash('sha1').update(String(key)).digest('hex');
}

/**
 * Basit bellek + disk önbelleği. Ağ/API hatalarında önbellek yok sayılır.
 */
export async function cached(key, ttlMs, fn) {
  if (process.env.KLINIK_NO_CACHE === '1') return fn();
  const h = hashKey(key);
  const now = Date.now();
  if (mem.has(h)) {
    const m = mem.get(h);
    if (m.exp > now) return m.value;
    mem.delete(h);
  }
  const file = path.join(CACHE_DIR, `${h}.json`);
  try {
    const disk = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (disk && disk.exp > now) {
      setMem(h, disk);
      return disk.value;
    }
  } catch {
    /* önbellek yok veya bozuk */
  }
  const value = await fn();
  const entry = { exp: now + ttlMs, value };
  setMem(h, entry);
  try {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(entry), 'utf8');
    fs.renameSync(tmp, file);
  } catch {
    /* disk önbelleği yazılamadı; bellek önbelleği yeterli */
  }
  return value;
}

function setMem(h, entry) {
  if (mem.size >= MAX_MEM) {
    const first = mem.keys().next().value;
    mem.delete(first);
  }
  mem.set(h, entry);
}
