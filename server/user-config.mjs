// KlinikRehber — herkese açık modda kullanıcı başına AI ayarları.
// Sunucu varsayılanları kök config'ten gelir; kullanıcı yalnızca kendi kopyasını değiştirir.
// API anahtarları AES-256-GCM ile şifrelenerek kullanıcı klasöründe saklanır, API yanıtlarında dönmez.

import fs from 'node:fs';
import path from 'node:path';
import { PROVIDERS, PROVIDER_IDS, providerMeta, DEFAULT_LITERATURE } from './providers.mjs';
import { loadConfig, publicConfig } from './config.mjs';
import { sealSecret, isSealed } from './secrets.mjs';
import { userDirFor } from './auth.mjs';

const DEFAULT_PUBLIC_PROVIDERS = ['deepseek_high', 'gemini', 'openai', 'anthropic', 'openrouter'];
const CONFIG_OVERRIDE_RE = /^[a-zA-Z0-9_-]+$/;

function clampInt(v, min, max, fallback) {
  const n = Number.parseInt(v, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function allowedPublicProviders() {
  const raw = String(process.env.KLINIK_PUBLIC_PROVIDERS || '').trim();
  const requested = raw ? raw.split(',').map((s) => s.trim()).filter((s) => PROVIDER_IDS.includes(s)) : DEFAULT_PUBLIC_PROVIDERS;
  const list = requested.filter((id) => id !== 'custom');
  return list.length ? list : ['deepseek_high'];
}

export function isAllowedPublicProvider(providerId) {
  return allowedPublicProviders().includes(providerId);
}

export function publicProviders() {
  return allowedPublicProviders().map((id) => PROVIDERS[id]).filter(Boolean);
}

function overridesFile(userId) {
  return path.join(userDirFor(userId), 'config.json');
}

function readOverrides(userId) {
  try {
    const raw = JSON.parse(fs.readFileSync(overridesFile(userId), 'utf8'));
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  } catch {
    return {};
  }
}

function writeOverrides(userId, data) {
  const file = overridesFile(userId);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmp, file);
  try { fs.chmodSync(file, 0o600); } catch { /* yoksay */ }
}

function pickProvider(base, ov) {
  const allowed = allowedPublicProviders();
  const preferred = pickString(ov.provider) || pickString(base.provider) || 'deepseek_high';
  if (allowed.includes(preferred)) return preferred;
  if (allowed.includes('deepseek_high')) return 'deepseek_high';
  return allowed[0];
}

function pickString(v) {
  return typeof v === 'string' ? v.trim() : '';
}

/**
 * Kullanıcının etkin AI yapılandırmasını döndürür (sunucu varsayılanları + kullanıcı geçersiz kılmaları).
 * Genel (public) modda sağlayıcı listesi ve taban URL'ler kilitlidir (SSRF koruması).
 */
export function loadConfigForUser(userId) {
  const base = loadConfig();
  const ov = readOverrides(userId);
  const provider = pickProvider(base, ov);
  const meta = providerMeta(provider);

  const baseUrls = { ...(base.baseUrls || {}) };
  // Herkese açık modda izin verilen sağlayıcıların taban URL'si daima resmi varsayılan olsun.
  for (const id of allowedPublicProviders()) baseUrls[id] = providerMeta(id).defaultBaseUrl;

  const models = {};
  for (const id of allowedPublicProviders()) {
    if (base.models?.[id]) models[id] = base.models[id];
    if (ov.models?.[id]) models[id] = String(ov.models[id]).trim().slice(0, 200);
  }
  if (!models[provider]) models[provider] = meta.defaultModel || '';

  const apiKeys = {};
  for (const id of allowedPublicProviders()) {
    const val = ov.apiKeys?.[id];
    if (typeof val === 'string' && val.trim()) apiKeys[id] = isSealed(val) ? val : sealSecret(val.trim().slice(0, 500));
    else if (base.apiKeys?.[id]) apiKeys[id] = base.apiKeys[id];
  }

  const cfg = {
    provider,
    models,
    baseUrls,
    apiKeys,
    ncbiApiKey: ov.ncbiApiKey || base.ncbiApiKey || '',
    maxSources: clampInt(ov.maxSources ?? base.maxSources, 6, 24, DEFAULT_LITERATURE.maxSources),
    recencyYears: clampInt(ov.recencyYears ?? base.recencyYears, 3, 20, DEFAULT_LITERATURE.recencyYears)
  };
  return cfg;
}

export function publicConfigForUser(userId) {
  return publicConfig(loadConfigForUser(userId));
}

export function updateConfigForUser(userId, patch = {}) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new Error('Geçersiz ayar verisi.');
  const base = loadConfig();
  const ov = readOverrides(userId);
  if (!ov.models || typeof ov.models !== 'object') ov.models = {};
  if (!ov.baseUrls || typeof ov.baseUrls !== 'object') delete ov.baseUrls;
  if (!ov.apiKeys || typeof ov.apiKeys !== 'object') ov.apiKeys = {};

  if (patch.provider !== undefined) {
    if (!isAllowedPublicProvider(patch.provider)) throw new Error('Bu AI sağlayıcısı bu sitede kullanılamıyor.');
    ov.provider = patch.provider;
  }
  const provider = ov.provider && isAllowedPublicProvider(ov.provider) ? ov.provider : pickProvider(base, {});
  if (patch.model !== undefined) {
    ov.models[provider] = String(patch.model || '').trim().slice(0, 200);
  }
  if (patch.baseUrl !== undefined) {
    const given = String(patch.baseUrl || '').trim();
    const official = providerMeta(provider).defaultBaseUrl || '';
    if (given && given.replace(/\/+$/, '') !== official.replace(/\/+$/, '')) {
      throw new Error('Güvenlik nedeniyle taban URL değiştirilemez.');
    }
    // Resmi varsayılan kullanılır; kullanıcı geçersiz kılması saklanmaz.
    delete ov.baseUrls[provider];
  }
  if (patch.clearKey === true) {
    delete ov.apiKeys[provider];
  } else if (typeof patch.apiKey === 'string' && patch.apiKey.trim()) {
    ov.apiKeys[provider] = sealSecret(patch.apiKey.trim().slice(0, 500));
  }
  if (patch.clearNcbiKey === true) {
    ov.ncbiApiKey = '';
  } else if (patch.ncbiApiKey !== undefined && String(patch.ncbiApiKey).trim()) {
    ov.ncbiApiKey = sealSecret(String(patch.ncbiApiKey).trim().slice(0, 200));
  }
  if (patch.maxSources !== undefined) ov.maxSources = clampInt(patch.maxSources, 6, 24, base.maxSources);
  if (patch.recencyYears !== undefined) ov.recencyYears = clampInt(patch.recencyYears, 3, 20, base.recencyYears);

  writeOverrides(userId, ov);
  return loadConfigForUser(userId);
}

export function isSafeOverrideKey(key) {
  return CONFIG_OVERRIDE_RE.test(String(key || ''));
}
