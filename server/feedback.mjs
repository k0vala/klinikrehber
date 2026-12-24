// KlinikRehber — kaynak uygunluk geri bildirimi (1–10) ve öğrenilen tercihler.
// Yalnızca puan + uzmanlık/ortam + kaynak üst verisi saklanır; hasta metni/verisi saklanmaz.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const MAX_ENTRIES = 600;
const NEUTRAL_SCORE = 7;
const DIM_WEIGHTS = { provider: 1.4, org: 2.6, kind: 1.2 };

function emptyFeedback() {
  return { version: 1, updatedAt: '', entries: {} };
}

export function readFeedback(file) {
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!raw || typeof raw !== 'object' || !raw.entries || typeof raw.entries !== 'object') return emptyFeedback();
    return { version: 1, updatedAt: String(raw.updatedAt || ''), entries: raw.entries };
  } catch {
    return emptyFeedback();
  }
}

function cleanStr(v, max = 80) {
  return String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, max);
}

function sanitizeSources(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  const seen = new Set();
  for (const raw of list.slice(0, 16)) {
    if (!raw || typeof raw !== 'object') continue;
    const src = {
      provider: cleanStr(raw.provider, 40).toLowerCase(),
      org: cleanStr(raw.org, 80),
      kind: cleanStr(raw.kind, 40).toLowerCase()
    };
    const key = `${src.provider}|${src.org.toLowerCase()}|${src.kind}`;
    if (seen.has(key)) continue;
    if (!src.provider && !src.org && !src.kind) continue;
    seen.add(key);
    out.push(src);
    if (out.length >= 12) break;
  }
  return out;
}

export function recordFeedback(file, { entryId, score, specialty = '', setting = '', sources = [] } = {}) {
  const value = Number(score);
  if (!Number.isFinite(value) || value < 1 || value > 10) throw new Error('Puan 1–10 arasında olmalıdır.');
  const data = readFeedback(file);
  let id = cleanStr(entryId, 80);
  if (!/^[a-zA-Z0-9_-]{6,80}$/.test(id)) id = `fb_${crypto.randomBytes(10).toString('hex')}`;
  const now = new Date().toISOString();
  data.entries[id] = {
    score: Math.round(value),
    specialty: cleanStr(specialty, 60),
    setting: cleanStr(setting, 60),
    sources: sanitizeSources(sources),
    at: now
  };
  // En eski kayıtları kırp
  const entries = Object.entries(data.entries).sort((a, b) => String(b[1]?.at || '').localeCompare(String(a[1]?.at || '')));
  if (entries.length > MAX_ENTRIES) {
    data.entries = Object.fromEntries(entries.slice(0, MAX_ENTRIES));
  }
  data.updatedAt = now;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmp, file);
  try { fs.chmodSync(file, 0o600); } catch { /* yoksay */ }
  return data;
}

function selectEntries(data, { specialty = '', setting = '' } = {}) {
  const all = Object.values(data?.entries || {}).filter((e) => e && Number.isFinite(Number(e.score)));
  if (!all.length) return { entries: [], scope: 'none' };
  const sp = cleanStr(specialty, 60);
  const st = cleanStr(setting, 60);
  if (sp && st) {
    const exact = all.filter((e) => e.specialty === sp && e.setting === st);
    if (exact.length) return { entries: exact, scope: 'context' };
  }
  if (sp) {
    const bySpec = all.filter((e) => e.specialty === sp);
    if (bySpec.length) return { entries: bySpec, scope: 'specialty' };
  }
  return { entries: all, scope: 'overall' };
}

function addStat(bucket, key, score) {
  if (!key) return;
  if (!bucket[key]) bucket[key] = { sum: 0, n: 0, avg: 0 };
  bucket[key].sum += score;
  bucket[key].n += 1;
  bucket[key].avg = Math.round((bucket[key].sum / bucket[key].n) * 100) / 100;
}

function aggregate(entries) {
  const stats = { provider: {}, org: {}, kind: {} };
  for (const e of entries) {
    const score = Number(e.score);
    const seen = { provider: new Set(), org: new Set(), kind: new Set() };
    for (const src of Array.isArray(e.sources) ? e.sources : []) {
      for (const dim of ['provider', 'org', 'kind']) {
        const val = cleanStr(src?.[dim], 80);
        if (!val) continue;
        const key = dim === 'provider' || dim === 'kind' ? val.toLowerCase() : val;
        if (seen[dim].has(key)) continue;
        seen[dim].add(key);
        addStat(stats[dim], key, score);
      }
    }
  }
  return stats;
}

/** Verilen uzmanlık/ortam için kaynak boyutlarına göre ortalama puan istatistikleri. */
export function feedbackStatsFor(data, profile = {}) {
  const { entries, scope } = selectEntries(data, profile);
  if (!entries.length) return null;
  return { count: entries.length, scope, ...aggregate(entries) };
}

/** Bir kaynağa, kullanıcının geçmiş puanlarına göre sıralama bonusu/cezası (−18…+18). */
export function feedbackBonusForSource(src, stats) {
  if (!stats || !stats.count) return 0;
  let bonus = 0;
  for (const dim of ['provider', 'org', 'kind']) {
    const raw = cleanStr(src?.[dim], 80);
    if (!raw) continue;
    const key = dim === 'provider' || dim === 'kind' ? raw.toLowerCase() : raw;
    const st = stats[dim]?.[key];
    if (!st || !st.n) continue;
    const confidence = st.n / (st.n + 1.5);
    bonus += DIM_WEIGHTS[dim] * (st.avg - NEUTRAL_SCORE) * confidence;
  }
  return Math.max(-18, Math.min(18, Math.round(bonus * 10) / 10));
}

const PROVIDER_LABELS = {
  pubmed: 'PubMed', europepmc: 'Europe PMC', who: 'WHO IRIS', nice: 'NICE', cdc: 'CDC',
  fda: 'FDA', nhs: 'NHS', clinician: 'Klinisyen kaynağı'
};

/** Prompt ve arayüz için kısa, okunabilir tercih özeti. */
export function summarizeFeedback(data, profile = {}) {
  const stats = feedbackStatsFor(data, profile);
  if (!stats || !stats.count) return '';
  const entriesOf = (bucket) => Object.entries(bucket || {}).map(([key, v]) => ({ key, ...v }));
  const orgs = entriesOf(stats.org).sort((a, b) => b.avg - a.avg || b.n - a.n);
  const provs = entriesOf(stats.provider).sort((a, b) => b.avg - a.avg || b.n - a.n);
  const fmtProv = (p) => PROVIDER_LABELS[p.key] || p.key;
  const highOrgs = orgs.filter((o) => o.avg >= 8).slice(0, 3);
  const lowOrgs = orgs.filter((o) => o.avg <= 5).slice(-2).reverse();
  const highProv = provs.filter((p) => p.avg >= 8).slice(0, 2);
  const lowProv = provs.filter((p) => p.avg <= 5).slice(-2).reverse();
  const fmtHigh = (arr, fn) => arr.map((x) => `${fn(x)} (ort. ${x.avg}/10, n=${x.n})`).join(', ');
  const fmtLow = (arr, fn) => arr.map((x) => `${fn(x)} (ort. ${x.avg}/10)`).join(', ');
  const bits = [];
  if (highOrgs.length) bits.push(`Yüksek puanlı dernek/kaynak kurumları: ${fmtHigh(highOrgs, (x) => x.key)}.`);
  if (highProv.length) bits.push(`Yüksek puanlı kaynak türleri: ${fmtHigh(highProv, fmtProv)}.`);
  if (lowOrgs.length) bits.push(`Düşük puanlı kurumlar: ${fmtLow(lowOrgs, (x) => x.key)}.`);
  if (lowProv.length) bits.push(`Düşük puanlı kaynak türleri: ${fmtLow(lowProv, fmtProv)}.`);
  if (!bits.length) return '';
  const scopeText = stats.scope === 'context' ? 'bu uzmanlık/ortam' : stats.scope === 'specialty' ? 'bu uzmanlık' : 'genel';
  return `KULLANICI KAYNAK GERİ BİLDİRİMİ (${stats.count} değerlendirme, ${scopeText}): ${bits.join(' ')} Kaynak seçiminde ve vurgulamada yüksek puanlıları öne al; düşük puanlıları ancak gerçekten gerekliyse ve gerekçeli kullan.`.slice(0, 620);
}
