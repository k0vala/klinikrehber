// KlinikRehber — Türkçe sesli dikte metnini yapılandırılmış hasta alanlarına dönüştürür.
// Tarayıcıda (Web Speech API) ve testlerde ortak kullanılır; dış bağımlılık yoktur.

import { interpretLabs } from './labs.mjs';

const NUM_WORDS = {
  'sıfır': 0, 'bir': 1, 'iki': 2, 'üç': 3, 'dört': 4, 'beş': 5, 'altı': 6, 'yedi': 7, 'sekiz': 8, 'dokuz': 9,
  'on': 10, 'yirmi': 20, 'otuz': 30, 'kırk': 40, 'elli': 50, 'altmış': 60, 'yetmiş': 70, 'seksen': 80, 'doksan': 90,
  'yüz': 100, 'bin': 1000
};
const NUM_WORD_LIST = Object.keys(NUM_WORDS).sort((a, b) => b.length - a.length);
const NUM_PHRASE_RE = new RegExp(`(?<![\\p{L}\\p{N}])(?:${NUM_WORD_LIST.join('|')}|buçuk|virgül|nokta)(?:\\s+(?:${NUM_WORD_LIST.join('|')}|buçuk|virgül|nokta))*(?![\\p{L}\\p{N}])`, 'giu');

function parseNumberPhrase(phrase) {
  const words = String(phrase).toLocaleLowerCase('tr-TR').split(/\s+/).filter(Boolean);
  const nums = [];
  let total = 0;
  let current = 0;
  let started = false;
  let dec = 0;
  const flush = () => {
    if (started) {
      nums.push(total + current);
      total = 0;
      current = 0;
      started = false;
    }
  };
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (w === 'buçuk') { dec = 0.5; continue; }
    if (w === 'nokta' || w === 'virgül') {
      let digits = '';
      while (i + 1 < words.length && NUM_WORDS[words[i + 1]] !== undefined && NUM_WORDS[words[i + 1]] < 10) {
        digits += String(NUM_WORDS[words[++i]]);
      }
      if (digits) dec = Number(`0.${digits}`);
      continue;
    }
    const v = NUM_WORDS[w];
    if (v === undefined) continue;
    if (v === 100) {
      total += (current || 1) * 100;
      current = 0;
      started = true;
    } else if (v === 1000) {
      total += (current || 1) * 1000;
      current = 0;
      started = true;
    } else if (v >= 10) {
      if (current >= 10) flush();
      else if (current > 0 && current < 10) { if (started && total > 0) { flush(); } }
      current = v;
      started = true;
    } else {
      if (current >= 10) {
        if (current % 10 !== 0) flush();
        current += v;
        started = true;
      } else if (current > 0) {
        flush();
        current = v;
        started = true;
      } else {
        current = v;
        started = true;
      }
    }
  }
  flush();
  if (!nums.length) return String(phrase);
  if (dec && nums.length >= 1) nums[nums.length - 1] = Number((nums[nums.length - 1] + dec).toFixed(3));
  return nums.join(' ');
}

export function normalizeVoiceText(raw) {
  let t = String(raw ?? '')
    .replace(/\u00a0/g, ' ')
    .replace(/[−–]/g, '-')
    .toLocaleLowerCase('tr-TR');
  // Türkçe sayı sözcüklerini rakama çevir (kırk beş -> 45, yüz yirmi -> 120, otuz sekiz buçuk -> 38.5)
  t = t.replace(NUM_PHRASE_RE, (m) => parseNumberPhrase(m));
  // Ondalık virgül / binlik ayraç
  t = t.replace(/\b\d{1,3}(?:\.\d{3})+(?:,\d+)?\b/g, (m) => m.replace(/\./g, '').replace(',', '.'));
  t = t.replace(/(\d),(\d)/g, '$1.$2');
  return t.replace(/\s+/g, ' ').trim();
}

function toNumber(v, min, max) {
  const n = Number(String(v).replace(',', '.'));
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
}
function fmtNum(n) {
  if (!Number.isFinite(n)) return '';
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10);
}

function parseVitals(t) {
  const vitals = {};
  // Ateş
  let m = t.match(/(?:ateş(?:i)?|vücut ısısı|ısı|temperatür)\s*(?:değeri|ölçümü|ise)?\s*[:=]?\s*(\d{2}(?:\.\d+)?)/);
  if (!m) m = t.match(/(\d{2}(?:\.\d+)?)\s*(?:derece|°)?\s*ateş/);
  if (m) {
    const v = toNumber(m[1], 32, 45);
    if (v !== null) vitals.temp = fmtNum(v);
  }
  // Tansiyon: 120/80, 120 80, 120'ye 80, büyük/küçük tansiyon
  m = t.match(/(?:tansiyon(?:u)?|kan basıncı|arteriyel tansiyon|\bta\b|t\.a\.?)\s*(?:değeri|ölçümü)?\s*[:=]?\s*(\d{2,3})\s*(?:\/|\\|-|üzeri|bölü|'?ye|'?ya)?\s*(\d{2,3})/);
  if (!m) m = t.match(/b(?:ü|u)y(?:ü|u)k tansiyon\s*[:=]?\s*(\d{2,3}).*?k(?:ü|u)(?:ç|c)(?:ü|u)k tansiyon\s*[:=]?\s*(\d{2,3})/);
  if (m) {
    const sbp = toNumber(m[1], 50, 300);
    const dbp = toNumber(m[2], 30, 200);
    if (sbp !== null && dbp !== null && sbp > dbp) {
      vitals.sbp = String(sbp);
      vitals.dbp = String(dbp);
    }
  }
  const sys = t.match(/sistolik(?: kan basıncı)?\s*[:=]?\s*(\d{2,3})/);
  if (sys) {
    const sbp = toNumber(sys[1], 50, 300);
    if (sbp !== null) vitals.sbp = String(sbp);
  }
  const dia = t.match(/diyastolik(?: kan basıncı)?\s*[:=]?\s*(\d{2,3})/);
  if (dia) {
    const dbp = toNumber(dia[1], 30, 200);
    if (dbp !== null) vitals.dbp = String(dbp);
  }
  // Nabız
  m = t.match(/(?:nab(?:ı|i)?z(?:ı|i)?|kalp hız(?:ı|i)|kalp at(?:ı|i)(?:ş|s)(?:ı|i)|\bhr\b|pulse)\s*(?:değeri)?\s*[:=]?\s*(\d{2,3})/);
  if (m) {
    const v = toNumber(m[1], 20, 260);
    if (v !== null) vitals.hr = String(v);
  }
  // Solunum sayısı
  m = t.match(/(?:solunum(?: say(?:ı|i)s(?:ı|i)| h(?:ı|i)z(?:ı|i))?|\bss\b|\brr\b)\s*(?:değeri)?\s*[:=]?\s*(\d{1,2})/);
  if (m) {
    const v = toNumber(m[1], 4, 80);
    if (v !== null) vitals.rr = String(v);
  }
  // SpO2 / oksijen satürasyonu
  m = t.match(/(?:spo2|sp02|oksijen sat(?:ü|u)rasyonu|sat(?:ü|u)rasyon|saturasyon|oksijen(?:i)?|\bo2\b)\s*(?:değeri)?\s*[:=]?\s*(?:yüzde|%)?\s*(\d{2,3})/);
  if (m) {
    const v = toNumber(m[1], 40, 100);
    if (v !== null) vitals.spo2 = String(v);
  }
  return vitals;
}

const CHRONIC_MAP = [
  [/hipertansiyon|y(?:ü|u)ksek tansiyon/, 'Hipertansiyon'],
  [/diyabet|(?:ş|s)eker hastal(?:ı|i)(?:ğ|g)(?:ı|i)/, 'Diyabet'],
  [/\bkoah\b/, 'KOAH'],
  [/ast(?:ı|i)m/, 'Astım'],
  [/kalp yetmezli(?:ğ|g)i|kalp yetersizli(?:ğ|g)i/, 'Kalp yetmezliği'],
  [/koroner arter|kalp hastal(?:ı|i)(?:ğ|g)(?:ı|i)/, 'Koroner kalp hastalığı'],
  [/siroz|karaci(?:ğ|g)er yetmezli(?:ğ|g)i/, 'Karaciğer hastalığı / siroz'],
  [/b(?:ö|o)brek yetmezli(?:ğ|g)i|kronik b(?:ö|o)brek/, 'Kronik böbrek hastalığı'],
  [/tiroid|hipotiroid|hipertiroid/, 'Tiroid hastalığı'],
  [/epilepsi/, 'Epilepsi'],
  [/inme|fel(?:ç|c)/, 'İnme öyküsü'],
  [/kanser|malignite|t(?:ü|u)m(?:ö|o)r/, 'Malignite öyküsü']
];

const HISTORY_RE = /(hipertansiyon|y(?:ü|u)ksek tansiyon|tansiyon hastal|diyabet|(?:ş|s)eker hastal|koah|ast(?:ı|i)m|kalp yetmezli|kalp hastal|koroner|siroz|karaci(?:ğ|g)er|b(?:ö|o)brek|kbh|tiroid|hipotiroid|hipertiroid|epilepsi|inme|fel(?:ç|c)|kanser|malignite|alerji|sigara|alkol|ila(?:ç|c)|kullan(?:ı|i)yor|d(?:ü|u)zenli|ge(?:ç|c)irilmi(?:ş|s)|operasyon|ameliyat)/;

function splitSegments(text) {
  return String(text || '')
    .split(/[;\n]+|,\s*(?=[\p{L}])|\.(?=\s|$)/u)
    .map((s) => s.trim())
    .filter(Boolean);
}

function parseHistory(text) {
  const segs = splitSegments(text);
  const hist = segs.filter((seg) => HISTORY_RE.test(seg));
  const dx = new Set();
  for (const seg of hist) for (const [re, label] of CHRONIC_MAP) if (re.test(seg)) dx.add(label);
  return { historyText: hist.join('. ').slice(0, 1500), knownDiagnosis: [...dx].join(', ').slice(0, 500) };
}

function extractLabsText(text, sex) {
  const segs = splitSegments(text);
  const labSegs = segs.filter((seg) => interpretLabs(seg, { sex }).items.length > 0);
  const joined = labSegs.join(', ');
  if (joined) return joined.slice(0, 1500);
  return interpretLabs(text, { sex }).items.length ? text.slice(0, 1500) : '';
}

/**
 * Türkçe dikte metnini hasta alanlarına dönüştürür.
 * @param {string} raw
 * @param {{scope?: 'initial'|'followup', sex?: string}} [opts]
 */
export function parseVoiceDictation(raw, opts = {}) {
  const original = String(raw ?? '').trim();
  const normalizedRaw = normalizeVoiceText(original);
  const t = normalizedRaw.toLocaleLowerCase('tr-TR');
  const vitals = parseVitals(t);
  const patientPatch = {};
  const changed = [];

  // Yaş
  let age = null;
  let m = t.match(/\b(\d{1,3})\s*(?:ya(?:ş|s)(?:ı|i)?(?:nda|n(?:ı|i)n))\b/);
  if (!m) m = t.match(/\bya(?:ş|s)(?:ı|i)?\s*[:=]?\s*(\d{1,3})\b/);
  if (m) {
    const v = toNumber(m[1], 0, 130);
    if (v !== null) { age = String(Math.round(v)); patientPatch.age = age; changed.push(`yaş ${age}`); }
  }

  // Cinsiyet
  let sex = '';
  if (/\b(kad(?:ı|i)n|bayan|k(?:ı|i)z)\b/.test(t) && !/\b(erkek|bay)\b/.test(t)) sex = 'female';
  else if (/\b(erkek|bay)\b/.test(t) && !/\b(kad(?:ı|i)n|bayan)\b/.test(t)) sex = 'male';
  else if (/\b(erkek|bay)\b/.test(t) && /\b(kad(?:ı|i)n|bayan)\b/.test(t)) {
    // İlk geçen cinsiyet ifadesini kullan
    const maleIdx = t.search(/\b(erkek|bay)\b/);
    const femaleIdx = t.search(/\b(kad(?:ı|i)n|bayan)\b/);
    sex = maleIdx >= 0 && maleIdx < femaleIdx ? 'male' : 'female';
  }
  if (sex) { patientPatch.sex = sex; changed.push(sex === 'female' ? 'kadın' : 'erkek'); }

  // Gebelik / emzirme (kadın)
  if (sex === 'female' || /gebe|hamile|emzir/.test(t)) {
    if (/(gebe|hamile)\s*(de(?:ğ|g)il|yok)|gebelik\s*(yok|de(?:ğ|g)il)/.test(t)) { patientPatch.pregnancy = 'yok'; changed.push('gebe değil'); }
    else if (/emzir/.test(t)) { patientPatch.pregnancy = 'emzirme'; changed.push('emzirme'); }
    else if (/\b(gebe|hamile)\b/.test(t)) { patientPatch.pregnancy = 'var'; changed.push('gebe'); }
  }

  // Vital bulgular
  const vitalLabels = { temp: 'ateş', sbp: 'TA', dbp: 'TA', hr: 'nabız', rr: 'solunum', spo2: 'SpO2' };
  for (const [k, v] of Object.entries(vitals)) {
    if (k === 'dbp') continue;
    if (k === 'sbp' && vitals.dbp) changed.push(`TA ${vitals.sbp}/${vitals.dbp}`);
    else changed.push(`${vitalLabels[k]} ${v}`);
  }

  const sexForLabs = patientPatch.sex || opts.sex || '';
  const history = parseHistory(normalizedRaw);
  if (history.historyText) {
    patientPatch.history = history.historyText;
    changed.push('öykü/ilaç/alerji');
  }
  if (history.knownDiagnosis) {
    patientPatch.knownDiagnosis = history.knownDiagnosis;
    changed.push('bilinen tanı');
  }
  const labsText = extractLabsText(normalizedRaw, sexForLabs === 'male' || sexForLabs === 'female' ? sexForLabs : undefined);
  if (labsText) changed.push('lab değerleri');

  return {
    scope: opts.scope === 'followup' ? 'followup' : 'initial',
    normalizedText: normalizedRaw || original,
    vitals,
    patientPatch,
    labsText,
    historyText: history.historyText,
    changed: [...new Set(changed)],
    summary: [...new Set(changed)].slice(0, 8).join(', ')
  };
}
