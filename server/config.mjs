import fs from 'node:fs';
import { PROVIDER_IDS, providerMeta, DEFAULT_LITERATURE } from './providers.mjs';
import { hasDeepSeekHighAuth } from './opencode-auth.mjs';
import { openSecret, sealSecret } from './secrets.mjs';
import {
  PROJECT_ROOT,
  PUBLIC_DIR,
  SHARED_DIR,
  DATA_DIR,
  CASES_DIR,
  CACHE_DIR,
  CONFIG_FILE
} from './paths.mjs';

export { PROJECT_ROOT, PUBLIC_DIR, SHARED_DIR, DATA_DIR, CASES_DIR, CACHE_DIR, CONFIG_FILE };

function ensureDirs() {
  for (const dir of [DATA_DIR, CASES_DIR, CACHE_DIR]) {
    fs.mkdirSync(dir, { recursive: true });
  }
}
ensureDirs();

const DEFAULT_CONFIG = {
  provider: 'deepseek_high',
  models: {},
  baseUrls: {},
  apiKeys: {},
  ncbiApiKey: '',
  maxSources: DEFAULT_LITERATURE.maxSources,
  recencyYears: DEFAULT_LITERATURE.recencyYears
};

function readRaw() {
  try {
    return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
  } catch {
    return {};
  }
}

export function loadConfig() {
  const raw = readRaw();
  const cfg = {
    ...DEFAULT_CONFIG,
    ...raw,
    models: { ...(raw.models || {}) },
    baseUrls: { ...(raw.baseUrls || {}) },
    apiKeys: { ...(raw.apiKeys || {}) }
  };
  if (!PROVIDER_IDS.includes(cfg.provider)) cfg.provider = DEFAULT_CONFIG.provider;
  cfg.maxSources = clampInt(cfg.maxSources, 6, 24, DEFAULT_LITERATURE.maxSources);
  cfg.recencyYears = clampInt(cfg.recencyYears, 3, 20, DEFAULT_LITERATURE.recencyYears);
  return cfg;
}

function clampInt(v, min, max, fallback) {
  const n = Number.parseInt(v, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function saveConfigFile(cfg) {
  ensureDirs();
  const tmp = `${CONFIG_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(cfg, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmp, CONFIG_FILE);
}

export function activeModel(cfg, provider = cfg.provider) {
  const meta = providerMeta(provider);
  return (cfg.models?.[provider] || '').trim() || meta.defaultModel;
}

export function activeBaseUrl(cfg, provider = cfg.provider) {
  const meta = providerMeta(provider);
  return (cfg.baseUrls?.[provider] || '').trim() || meta.defaultBaseUrl;
}

export function envApiKey(provider) {
  for (const name of providerMeta(provider).keyEnv || []) {
    if (process.env[name]) return process.env[name];
  }
  return '';
}

export function activeApiKey(cfg, provider = cfg.provider) {
  return openSecret(cfg.apiKeys?.[provider] || '').trim() || envApiKey(provider);
}

export function ncbiApiKey(cfg = loadConfig()) {
  return openSecret(cfg.ncbiApiKey || '').trim() || process.env.NCBI_API_KEY || '';
}

export function isProviderConfigured(cfg, provider = cfg.provider) {
  const meta = providerMeta(provider);
  const model = activeModel(cfg, provider);
  const base = activeBaseUrl(cfg, provider);
  if (!model || !base) return false;
  const key = activeApiKey(cfg, provider);
  if (meta.needsKey && !key) return false;
  if (meta.autoAuth && !key && !hasDeepSeekHighAuth()) return false;
  return true;
}

export function publicConfig(cfg = loadConfig()) {
  const provider = cfg.provider;
  const meta = providerMeta(provider);
  return {
    provider,
    model: activeModel(cfg, provider),
    baseUrl: activeBaseUrl(cfg, provider),
    hasKey: Boolean(activeApiKey(cfg, provider)),
    hasEnvKey: Boolean(envApiKey(provider)) && !(cfg.apiKeys?.[provider] || '').trim(),
    keyIsEnvOnly: Boolean(envApiKey(provider)) && !(cfg.apiKeys?.[provider] || '').trim(),
    hasNcbiKey: Boolean(ncbiApiKey(cfg)),
    maxSources: cfg.maxSources,
    recencyYears: cfg.recencyYears,
    configured: isProviderConfigured(cfg),
    providerMeta: meta
  };
}

/**
 * Ayarları günceller. `apiKey` boş/verilmemişse mevcut anahtar korunur.
 * `clearKey: true` aktif sağlayıcının kayıtlı anahtarını siler.
 */
export function updateConfig(patch = {}) {
  const cfg = loadConfig();
  if (patch.provider !== undefined) {
    if (!PROVIDER_IDS.includes(patch.provider)) throw new Error('Geçersiz sağlayıcı.');
    cfg.provider = patch.provider;
  }
  const provider = cfg.provider;
  if (patch.model !== undefined) {
    cfg.models[provider] = String(patch.model || '').trim().slice(0, 200);
  }
  if (patch.baseUrl !== undefined) {
    const raw = String(patch.baseUrl || '').trim().slice(0, 500);
    if (raw && !/^https?:\/\//i.test(raw)) throw new Error('Taban URL http:// veya https:// ile başlamalı.');
    cfg.baseUrls[provider] = raw;
  }
  if (patch.clearKey === true) {
    delete cfg.apiKeys[provider];
  } else if (typeof patch.apiKey === 'string' && patch.apiKey.trim()) {
    cfg.apiKeys[provider] = sealSecret(patch.apiKey.trim().slice(0, 500));
  }
  if (patch.ncbiApiKey !== undefined && String(patch.ncbiApiKey).trim()) {
    cfg.ncbiApiKey = sealSecret(String(patch.ncbiApiKey).trim().slice(0, 200));
  }
  if (patch.clearNcbiKey === true) {
    cfg.ncbiApiKey = '';
  }
  if (patch.maxSources !== undefined) cfg.maxSources = clampInt(patch.maxSources, 6, 24, cfg.maxSources);
  if (patch.recencyYears !== undefined) cfg.recencyYears = clampInt(patch.recencyYears, 3, 20, cfg.recencyYears);
  saveConfigFile(cfg);
  return cfg;
}
