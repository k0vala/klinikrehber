// KlinikRehber — API anahtarlarını diskte şifreli saklama (AES-256-GCM).
// Anahtar KLINIK_SECRET ortam değişkeninden veya DATA_DIR/.secret dosyasından okunur.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './paths.mjs';

const PREFIX = 'enc:v1:';
let cachedKey = null;

function keyFilePath() {
  return path.join(DATA_DIR, '.secret');
}

function loadKey() {
  if (cachedKey) return cachedKey;
  let raw = String(process.env.KLINIK_SECRET || '').trim();
  if (!raw) {
    const file = keyFilePath();
    try {
      raw = fs.readFileSync(file, 'utf8').trim();
    } catch {
      raw = '';
    }
    if (!raw) {
      raw = crypto.randomBytes(32).toString('hex');
      try {
        fs.mkdirSync(DATA_DIR, { recursive: true });
        fs.writeFileSync(file, raw, { encoding: 'utf8', mode: 0o600 });
      } catch {
        /* yazılamazsa yine de bellek içi anahtar kullanılır */
      }
    }
  }
  cachedKey = crypto.createHash('sha256').update(raw).digest();
  return cachedKey;
}

export function isSealed(value) {
  return typeof value === 'string' && value.startsWith(PREFIX);
}

export function sealSecret(plain) {
  const text = String(plain || '');
  if (!text) return '';
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', loadKey(), iv);
  const enc = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString('base64')}:${tag.toString('base64')}:${enc.toString('base64')}`;
}

export function openSecret(value) {
  const raw = String(value || '');
  if (!isSealed(raw)) return raw;
  try {
    const [ivB64, tagB64, dataB64] = raw.slice(PREFIX.length).split(':');
    const decipher = crypto.createDecipheriv('aes-256-gcm', loadKey(), Buffer.from(ivB64, 'base64'));
    decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64')), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
}
