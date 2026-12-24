// KlinikRehber — literatür taraması, güvenilirlik filtreleri, atıf/uygunluk sıralaması.
// Kaynaklar: PubMed, Europe PMC, WHO IRIS, NICE, CDC + klinisyenin eklediği lisanslı kaynaklar.

import { cached } from './cache.mjs';
import { feedbackStatsFor, feedbackBonusForSource } from './feedback.mjs';
import {
  searchPubMed,
  searchEuropePmc,
  enrichPubMedEntries,
  searchWho,
  searchNice,
  searchCdc,
  searchNhs,
  searchOpenFda,
  plainQuery,
  stripHtml,
  typeLabelFor
} from './sources.mjs';

const CACHE_TTL_MS = 6 * 60 * 60 * 1000;

const GENERIC_QUERY_TERMS = new Set([
  'the', 'and', 'for', 'with', 'without', 'in', 'on', 'of', 'to', 'a', 'an', 'or', 'vs', 'versus', 'from', 'by', 'at', 'as',
  'is', 'are', 'be', 'use', 'using', 'new', 'current', 'latest', 'guideline', 'guidelines', 'recommendation', 'recommendations',
  'consensus', 'statement', 'management', 'treatment', 'therapy', 'therapies', 'diagnosis', 'diagnostic', 'evaluation', 'assessment',
  'approach', 'clinical', 'practice', 'systematic', 'review', 'reviews', 'meta', 'analysis', 'analyses', 'randomized', 'randomised',
  'controlled', 'trial', 'trials', 'patients', 'patient', 'adults', 'adult', 'children', 'child', 'pediatric', 'paediatric',
  'update', 'evidence', 'care', 'disease', 'diseases', 'disorder', 'disorders', 'condition', 'conditions', 'clinicalpractice',
  'society', 'association', 'college', 'academy', 'american', 'european', 'international', 'national', 'task', 'force', 'panel',
  'expert', 'position', 'paper', 'report', 'reports', 'study', 'studies', 'reviewed', 'based', 'level', 'quality', 'outcomes',
  'prognosis', 'epidemiology', 'pathophysiology', 'screening', 'prevention', 'risk', 'factors', 'primary', 'secondary', 'tertiary',
  'special', 'article', 'abstract', 'summary', 'full', 'text', 'pdf', 'doi', 'pubmed',
  'high', 'low', 'sensitivity', 'sensitive', 'hour', 'hours', 'algorithm', 'algorithmic', 'timing', 'strategy',
  'standard', 'optimal', 'early', 'late', 'initial', 'first', 'line', 'compared', 'comparison', 'efficacy',
  'safety', 'effectiveness', 'benefit', 'benefits', 'role', 'value', 'impact', 'effect', 'effects', 'versus'
]);

const MAJOR_ORGS = new Set([
  'ESC', 'ACC/AHA', 'AHA/ASA', 'ACG', 'AGA', 'AASLD', 'ASGE', 'ECCO', 'BSG', 'ESPGHAN', 'EASL', 'IDSA', 'ATS/ERS', 'GOLD',
  'GINA', 'KDIGO', 'ADA', 'ACOG', 'RCOG', 'AAP', 'AAN', 'EAN/ESO', 'ACEP', 'WSES', 'SCCM/ESICM', 'NCCN', 'ASCO', 'ESMO',
  'ASH', 'EHA', 'ISTH', 'EULAR', 'ACR', 'AUA', 'EAU', 'AAOS', 'APA', 'USPSTF', 'ACP', 'WHO', 'CDC', 'NICE'
]);

function escapeRe(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function stableKey(obj) {
  return JSON.stringify(obj);
}

export function cleanQueries(queries = []) {
  const seen = new Set();
  const out = [];
  for (const raw of queries) {
    if (typeof raw !== 'string') continue;
    const q = raw
      .replace(/[\u0000-\u001f]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 240);
    if (!q) continue;
    const k = q.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(q);
    if (out.length >= 5) break;
  }
  return out;
}

export function extractConceptTerms(query) {
  const tokens = String(query || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/[\s-]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 3 && !/^\d+$/.test(t) && !GENERIC_QUERY_TERMS.has(t));
  return [...new Set(tokens)].slice(0, 10);
}

function termVariants(term) {
  const set = new Set([term]);
  const sansPlural = term.replace(/s$/, '');
  if (sansPlural.length >= 3) set.add(sansPlural);
  const sansIng = term.replace(/ing$/, '');
  if (sansIng.length >= 4) set.add(sansIng);
  const sansEd = term.replace(/ed$/, '');
  if (sansEd.length >= 4) set.add(sansEd);
  const sansIon = term.replace(/ions?$/, '');
  if (sansIon.length >= 4) set.add(sansIon);
  const ise = term.replace(/ise$/, 'is');
  if (ise !== term) set.add(ise);
  const y = term.replace(/ies$/, 'y');
  if (y !== term) set.add(y);
  return [...set];
}

function countMatches(terms, hay) {
  let n = 0;
  for (const term of terms) {
    const variants = termVariants(term);
    if (variants.some((v) => v.length >= 3 && hay.includes(v))) n++;
  }
  return n;
}

function sourceHayTitle(src) {
  return `${src.title || ''}`.toLowerCase();
}

function sourceHayAll(src) {
  return `${src.title || ''} ${src.abstract || ''} ${(src.pubTypes || []).join(' ')} ${src.org || ''}`.toLowerCase();
}

function normalizeTitleKey(title) {
  return String(title || '')
    .toLowerCase()
    .replace(/<[^>]*>/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/^(the|a|an)\s+/, '')
    .trim()
    .split(/\s+/)
    .slice(0, 14)
    .join(' ');
}

function providerRank(p) {
  if (p === 'clinician') return 5;
  if (p === 'nice' || p === 'who' || p === 'cdc') return 4;
  if (p === 'europepmc' || p === 'nhs' || p === 'fda') return 3;
  if (p === 'pubmed') return 2;
  return 0;
}

function isOfficialProvider(p) {
  return p === 'who' || p === 'nice' || p === 'cdc' || p === 'nhs' || p === 'fda';
}

function mergeSource(existing, incoming) {
  const keepNew = providerRank(incoming.provider) > providerRank(existing.provider);
  const base = keepNew ? { ...incoming } : { ...existing };
  const other = keepNew ? existing : incoming;
  base.databases = [...new Set([...(existing.databases || []), ...(incoming.databases || [])])];
  base.links = { ...(existing.links || {}), ...(incoming.links || {}), ...(base.links || {}) };
  base.pubTypes = [...new Set([...(existing.pubTypes || []), ...(incoming.pubTypes || [])])].slice(0, 10);
  base.retrievedBy = [...new Set([...(existing.retrievedBy || []), ...(incoming.retrievedBy || [])])].sort((a, b) => a - b);
  if (!base.abstract && other.abstract) base.abstract = other.abstract;
  if ((base.citationCount === null || base.citationCount === undefined) && Number.isFinite(other.citationCount)) base.citationCount = other.citationCount;
  if (!base.doi && other.doi) base.doi = other.doi;
  if (!base.pmid && other.pmid) base.pmid = other.pmid;
  if (!base.pmcid && other.pmcid) base.pmcid = other.pmcid;
  if (!base.journal && other.journal) base.journal = other.journal;
  if (!base.year && other.year) base.year = other.year;
  if (!base.org && other.org) base.org = other.org;
  if (!base.authors && other.authors) base.authors = other.authors;
  if (!base.dateText && other.dateText) base.dateText = other.dateText;
  if (!base.guidelineRef && other.guidelineRef) base.guidelineRef = other.guidelineRef;
  if (!base.niceType && other.niceType) base.niceType = other.niceType;
  if (base.kind === 'other' && other.kind && other.kind !== 'other') base.kind = other.kind;
  if (other.kind === 'guideline' && base.kind !== 'guideline') base.kind = 'guideline';
  if (other.official) base.official = true;
  if (other.isOpenAccess) base.isOpenAccess = true;
  // daha zengin abstract'ı koru
  if ((other.abstract || '').length > (base.abstract || '').length) base.abstract = other.abstract;
  return base;
}

function finalizeBaseFields(src, currentYear) {
  const s = { ...src };
  s.org = s.org || '';
  s.year = Number.isFinite(Number(s.year)) ? Number(s.year) : null;
  s.citationCount = s.citationCount === null || s.citationCount === undefined ? null : Number(s.citationCount);
  s.typeLabel = typeLabelFor(s);
  s.evidenceTier = isOfficialProvider(s.provider) ? 'official' : s.kind;
  const age = s.year ? Math.max(0, currentYear - s.year) : 4;
  s._age = age;
  s._hayTitle = sourceHayTitle(s);
  s._hayAll = sourceHayAll(s);
  return s;
}

function dedupeSources(rawSources, currentYear) {
  const map = new Map();
  const order = [];
  const findKeys = (s) => {
    const keys = [];
    if (s.pmid) keys.push(`pmid:${s.pmid}`);
    if (s.doi) keys.push(`doi:${String(s.doi).toLowerCase()}`);
    const tk = normalizeTitleKey(s.title);
    if (tk.length >= 18) keys.push(`title:${tk}`);
    if (s.provider === 'nice' && s.guidelineRef) keys.push(`nice:${s.guidelineRef}`);
    return keys;
  };
  for (const raw of rawSources) {
    if (!raw || !raw.title) continue;
    const s = finalizeBaseFields(raw, currentYear);
    const keys = findKeys(s);
    let idx = -1;
    for (const k of keys) {
      if (map.has(k)) {
        idx = map.get(k);
        break;
      }
    }
    if (idx >= 0) {
      order[idx] = mergeSource(order[idx], s);
    } else {
      order.push(s);
      idx = order.length - 1;
    }
    for (const k of findKeys(order[idx])) map.set(k, idx);
  }
  return order.map((s) => finalizeBaseFields(s, currentYear));
}

function societyMatches(src, profile = {}) {
  const societies = Array.isArray(profile.societies) ? profile.societies : [];
  if (!societies.length) return false;
  const hay = `${src.title || ''} ${src.journal || ''} ${src.org || ''}`;
  for (const soc of societies) {
    if (!soc) continue;
    const re = new RegExp(`(^|[^A-Za-z])${escapeRe(soc)}([^A-Za-z]|$)`, 'i');
    if (re.test(hay)) return true;
  }
  return false;
}

function relevanceFor(src, terms) {
  if (!terms.length) return 0.5;
  const titleMatched = countMatches(terms, src._hayTitle);
  const allMatched = countMatches(terms, src._hayAll);
  return (2 * titleMatched + allMatched) / (3 * terms.length);
}

function shouldDropForQuality(src, currentYear) {
  const official = isOfficialProvider(src.provider);
  if (!official) {
    if (src.kind === 'other') return true;
    if (src.kind === 'review') {
      if ((src.citationCount ?? 0) < 60) return true;
    } else {
      const c = src.citationCount;
      const age = src._age;
      if (c !== null) {
        if (age >= 5 && c < 15) return true;
        if (age >= 3 && c < 8) return true;
        if (age >= 2 && c < 4) return true;
        if (age >= 1 && c < 1) return true;
      }
    }
    if (/retracted|retraction/i.test(src.title)) return true;
  }
  if (src.year && src.year < currentYear - 25 && src.kind !== 'guideline') return true;
  return false;
}

function scoreSource(src, queryTerms, profile, currentYear, patientAge = null, fbStats = null) {
  // Yaş grubuna uymayan ve klinik kılavuz olmayan eğitim/idari içerikleri ele
  if (/curriculum|competency|training program|nursing|nurse-led|medical education|simulation-based/i.test(src.title || '')) return null;
  if (patientAge !== null && patientAge !== undefined) {
    if (Number(patientAge) >= 18 && /\b(paediatric|pediatric|neonatal|neonates|infants?|children|childhood|adolescent)\b/i.test(src.title || '')) return null;
    if (Number(patientAge) < 18 && /\b(adults?|elderly|geriatric)\b/i.test(src.title || '') && !/\b(paediatric|pediatric|child|children|adolescent|neonatal)\b/i.test(src.title || '')) return null;
  }
  let bestRel = 0;
  let titleMatchedAny = false;
  const official = isOfficialProvider(src.provider);
  let titleCheckOk = false;
  for (let i = 0; i < queryTerms.length; i++) {
    const terms = queryTerms[i];
    const rel = relevanceFor(src, terms);
    if (rel > bestRel) bestRel = rel;
    if (!terms.length) continue;
    const matched = countMatches(terms, src._hayTitle);
    if (matched > 0) titleMatchedAny = true;
    // Başlık uygunluğu: kısa sorgularda tüm kavramlar, uzun sorgularda en az yarısı (veya güçlü özet uyumu)
    if (official) {
      titleCheckOk = true;
    } else if (terms.length <= 2) {
      if (matched === terms.length) titleCheckOk = true;
    } else if (terms.length === 3) {
      if (matched >= 2 || (matched >= 1 && rel >= 0.65)) titleCheckOk = true;
    } else {
      const need = Math.max(2, Math.ceil(terms.length * 0.5));
      if (matched >= need || (matched >= 1 && rel >= 0.65)) titleCheckOk = true;
    }
  }
  const hasTerms = queryTerms.some((t) => t.length > 0);
  // Konu dışı yüksek atıflı yayınları ele
  if (hasTerms && !titleMatchedAny) return null;
  if (hasTerms && !official && !titleCheckOk) return null;
  if (bestRel < (official ? 0.4 : 0.25)) return null; // konuyla ilgisiz
  // WHO IRIS tam metin araması çok geniş eşleşir; başlıkta kavramların çoğunu zorunlu tut
  if (src.provider === 'who' && hasTerms) {
    const ok = queryTerms.some((t) => {
      if (!t.length) return false;
      const need = t.length <= 3 ? t.length : Math.ceil(t.length * 0.75);
      return countMatches(t, src._hayTitle) >= need;
    });
    if (!ok) return null;
  }

  let score = 0;
  switch (src.kind) {
    case 'guideline':
      score += 100;
      break;
    case 'meta_analysis':
      score += 62;
      break;
    case 'systematic_review':
      score += 58;
      break;
    case 'rct':
      score += 46;
      break;
    case 'review':
      score += 24;
      break;
    case 'official_info':
      score += 34;
      break;
    case 'drug_label':
      score += 28;
      break;
    default:
      score += 8;
  }
  if (official) score += 14;
  if (src.provider === 'nice') {
    if (/NICE guideline|Clinical guideline/i.test(src.niceType || '')) score += 12;
    else if (/Quality standard/i.test(src.niceType || '')) score -= 5;
  }
  if (societyMatches(src, profile)) score += 24;
  else if (src.org && MAJOR_ORGS.has(src.org)) score += 10;
  if (src.kind === 'guideline' && /\bguideline|consensus|recommendation/i.test(src.title)) score += 6;
  // En güncel tedavi: son 3 yılın kılavuzları ek puan alır
  if (src.kind === 'guideline' && src._age <= 3) score += 9;
  if (official && src._age <= 3) score += 4;

  const citations = src.citationCount;
  if (citations !== null && citations !== undefined) {
    score += Math.min(40, Math.log10(citations + 1) * 11);
  }
  score += Math.max(0, 26 - src._age * 2.4);
  score += bestRel * 45;
  score += Math.max(0, (src.retrievedBy?.length || 1) - 1) * 4;
  if (src.abstract) score += 6;
  if (src.isOpenAccess) score += 2;

  // Kanıt düzeyi ağırlığı: kılavuzlar her zaman en üstte kalabilsin
  if (src.kind === 'guideline' && src.citationCount !== null && src.citationCount >= 100) score += 4;

  // Kullanıcının 1–10 kaynak puanlarından öğrenilen tercih (yüksek puan öne alır, düşük puan geri iter)
  if (fbStats) score += feedbackBonusForSource(src, fbStats);

  return { score, bestRel };
}

function normalizeCustomSources(list = []) {
  if (!Array.isArray(list)) return [];
  const out = [];
  const seen = new Set();
  for (const raw of list.slice(0, 8)) {
    if (!raw || typeof raw !== 'object') continue;
    const title = stripHtml(String(raw.title || '')).slice(0, 300);
    if (!title) continue;
    const url = String(raw.url || '').trim().slice(0, 600);
    const key = `${title.toLowerCase()}|${url.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const yearNum = Number.parseInt(raw.year, 10);
    const kindRaw = String(raw.sourceType || '').toLowerCase();
    const kind = /kılavuz|guideline|consensus|rehber/.test(kindRaw) ? 'guideline' : 'guideline';
    const sourceType = String(raw.sourceType || '').trim().slice(0, 80) || 'Klinisyen kaynağı';
    const safeUrl = /^https?:\/\//i.test(url) ? url : '';
    out.push({
      id: `clinician:${out.length + 1}:${title.slice(0, 30)}`,
      provider: 'clinician',
      databases: ['Klinisyen kaynağı'],
      kind,
      title,
      authors: String(raw.authors || '').trim().slice(0, 160),
      journal: String(raw.journal || '').trim().slice(0, 120),
      year: Number.isFinite(yearNum) ? yearNum : null,
      dateText: raw.dateText ? String(raw.dateText).slice(0, 40) : Number.isFinite(yearNum) ? String(yearNum) : '',
      pmid: '',
      pmcid: '',
      doi: '',
      org: String(raw.org || '').trim().slice(0, 80),
      citationCount: null,
      abstract: String(raw.abstract || '').replace(/\s+/g, ' ').trim().slice(0, 4000),
      url: safeUrl,
      links: safeUrl ? { source: safeUrl } : {},
      pubTypes: ['Klinisyen tarafından sağlanan kaynak'],
      isOpenAccess: false,
      retrievedBy: [],
      official: false,
      custom: true,
      sourceType,
      typeLabel: sourceType,
      evidenceTier: 'clinician'
    });
  }
  return out;
}

function buildUptodateLinks(terms = [], queries = []) {
  const cleaned = [];
  for (const t of terms) {
    if (typeof t !== 'string') continue;
    const s = t.replace(/\s+/g, ' ').trim().slice(0, 80);
    if (s && !cleaned.some((x) => x.toLowerCase() === s.toLowerCase())) cleaned.push(s);
    if (cleaned.length >= 4) break;
  }
  if (!cleaned.length) {
    for (const q of queries) {
      const p = plainQuery(q) || String(q || '').trim();
      if (p && !cleaned.some((x) => x.toLowerCase() === p.toLowerCase())) cleaned.push(p.slice(0, 80));
      if (cleaned.length >= 3) break;
    }
  }
  return cleaned.map((term) => ({
    term,
    url: `https://www.uptodate.com/contents/search?search=${encodeURIComponent(term)}`
  }));
}

function buildAlternativeLinks(terms = [], queries = []) {
  const topics = [];
  const pushTopic = (t) => {
    const s = String(t || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    if (s && !topics.some((x) => x.toLowerCase() === s.toLowerCase())) topics.push(s);
  };
  for (const t of terms) {
    pushTopic(t);
    if (topics.length >= 2) break;
  }
  if (!topics.length) {
    for (const q of queries) {
      pushTopic(plainQuery(q) || q);
      if (topics.length >= 2) break;
    }
  }
  const enc = (s) => encodeURIComponent(s);
  const makers = [
    { id: 'merck', label: 'Merck Manual Professional', note: 'Ücretsiz klinik başvuru', url: (t) => `https://www.merckmanuals.com/professional/searchresults?query=${enc(t)}` },
    { id: 'bmj', label: 'BMJ Best Practice', note: 'Abonelik / kısmi ücretsiz', url: (t) => `https://bestpractice.bmj.com/search?q=${enc(t)}` },
    { id: 'bookshelf', label: 'NCBI Bookshelf / StatPearls', note: 'Ücretsiz klinik başvuru', url: (t) => `https://www.ncbi.nlm.nih.gov/books/?term=${enc(t)}` },
    { id: 'cochrane', label: 'Cochrane Library', note: 'Sistematik derleme özetleri', url: (t) => `https://www.cochranelibrary.com/search?q=${enc(t)}` },
    { id: 'dailymed', label: 'DailyMed (FDA etiket)', note: 'Resmi ilaç bilgisi', url: (t) => `https://dailymed.nlm.nih.gov/dailymed/search.cfm?labeltype=all&query=${enc(t)}` },
    { id: 'uspstf', label: 'USPSTF', note: 'Koruyucu hekimlik önerileri', url: (t) => `https://www.uspreventiveservicestaskforce.org/uspstf/search?search=${enc(t)}` },
    { id: 'uptodate', label: 'UpToDate', note: 'Abonelik (erişim varsa)', url: (t) => `https://www.uptodate.com/contents/search?search=${enc(t)}` }
  ];
  return topics.map((term) => ({
    term,
    links: makers.map((m) => ({ id: m.id, label: m.label, note: m.note, url: m.url(term) }))
  }));
}

/**
 * Literatür taraması yapar; kaynakları güvenilirlik, atıf, güncellik ve konu uygunluğuna göre sıralar.
 */
export async function runLiteratureSearch({
  queries = [],
  years = 10,
  maxSources = 14,
  profile = {},
  uptodateTerms = [],
  customSources = [],
  patientAge = null,
  feedback = null
} = {}) {
  const clean = cleanQueries(queries);
  const custom = normalizeCustomSources(customSources);
  const uptodate = buildUptodateLinks(uptodateTerms, clean);
  const alternatives = buildAlternativeLinks(uptodateTerms, clean);
  if (!clean.length) {
    return { sources: custom, queriesUsed: [], providers: {}, errors: ['Arama sorgusu üretilemedi.'], tookMs: 0, uptodate, alternatives, cached: false };
  }
  const socKey = [...(profile.societies || [])].sort();
  const ageGroup = patientAge === null || patientAge === undefined ? 'unknown' : Number(patientAge) < 18 ? 'child' : 'adult';
  const cacheKey = stableKey({
    v: 6,
    queries: clean,
    years,
    maxSources,
    specialty: profile.specialty || '',
    societies: socKey,
    ageGroup,
    feedbackRev: feedback?.updatedAt || ''
  });
  const started = Date.now();
  let base;
  try {
    base = await cached(cacheKey, CACHE_TTL_MS, () => retrieveAndRank({ clean, years, maxSources, profile, patientAge, feedback }));
  } catch (err) {
    base = { sources: [], queriesUsed: clean, providers: {}, errors: [`Literatür taraması başarısız: ${err.message}`], tookMs: Date.now() - started };
  }
  // Klinisyen kaynakları her zaman en başta ve her durumda dahil edilir
  const merged = [...custom, ...(base.sources || [])];
  const final = merged.slice(0, Math.max(maxSources, custom.length + Math.min(10, base.sources?.length || 0)));
  final.forEach((s, i) => {
    s.rank = i + 1;
  });
  return {
    sources: final,
    queriesUsed: clean,
    providers: base.providers || {},
    errors: base.errors || [],
    tookMs: Date.now() - started,
    uptodate,
    alternatives,
    cached: Boolean(base.cached)
  };
}

async function retrieveAndRank({ clean, years, maxSources, profile, patientAge = null, feedback = null }) {
  const currentYear = new Date().getFullYear();
  const fbStats = feedback ? feedbackStatsFor(feedback, profile) : null;
  const queries = clean.slice(0, 3);
  const officialQueries = clean.slice(0, 2);
  const errors = [];
  const raw = [];
  const providers = { pubmed: 0, europepmc: 0, who: 0, nice: 0, cdc: 0, fda: 0, nhs: 0 };
  const tasks = [];
  const apiKey = process.env.NCBI_API_KEY || '';
  const queryTerms = queries.map((q) => extractConceptTerms(q));
  let stopped = false;
  const wrap = (label, key, promise) =>
    promise
      .then((items) => {
        if (stopped) return items;
        providers[key] = (providers[key] || 0) + items.length;
        raw.push(...items);
        return items;
      })
      .catch((err) => {
        if (!stopped) errors.push(`${label}: ${err.message}`);
        return [];
      });

  queries.forEach((q, i) => {
    tasks.push(wrap('PubMed', 'pubmed', searchPubMed(q, { years, apiKey, maxResults: 8, queryIndex: i })));
    tasks.push(wrap('Europe PMC (kılavuz)', 'europepmc', searchEuropePmc(q, { years, kind: 'guideline', pageSize: 8, queryIndex: i, titleAbsTerms: queryTerms[i], sort: 'CITED desc' })));
    // En güncel tedavi/kılavuz yaklaşımını yakalamak için tarihe göre sıralı ek arama (ilk 2 sorgu).
    // Kanıt çalışmaları (meta-analiz/RKÇ) PubMed tarafından zaten getirilir; EPMC çağrı sayısını düşük tutmak hızı artırır.
    if (i < 2) {
      tasks.push(wrap('Europe PMC (en güncel)', 'europepmc', searchEuropePmc(q, { years, kind: 'guideline', pageSize: 6, queryIndex: i, titleAbsTerms: queryTerms[i], sort: 'P_PDATE_D desc' })));
    }
  });
  officialQueries.forEach((q, i) => {
    tasks.push(wrap('WHO IRIS', 'who', searchWho(q, { years, queryIndex: i, limit: 4 })));
    tasks.push(wrap('NICE', 'nice', searchNice(q, { queryIndex: i, limit: 2, years })));
    tasks.push(wrap('CDC', 'cdc', searchCdc(q, { queryIndex: i, limit: 2, years })));
    tasks.push(wrap('NHS UK', 'nhs', searchNhs(q, { queryIndex: i, limit: 2 })));
    tasks.push(wrap('FDA openFDA', 'fda', searchOpenFda(q, { queryIndex: i, limit: 2, years })));
  });
  // Toplam tarama süresini sınırla (yavaş kaynaklar tüm değerlendirmeyi bekletmesin)
  let timer = null;
  try {
    await Promise.race([
      Promise.allSettled(tasks),
      new Promise((resolve) => { timer = setTimeout(() => { stopped = true; resolve(); }, 5000); })
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
  stopped = true;

  // PubMed kayıtlarına Europe PMC'den özet/atıf bilgisi ekle (en fazla ~1,1 sn)
  const pubmedEntries = raw.filter((r) => r.provider === 'pubmed');
  if (pubmedEntries.length) {
    let enrichTimer = null;
    try {
      await Promise.race([
        enrichPubMedEntries(pubmedEntries),
        new Promise((resolve) => { enrichTimer = setTimeout(resolve, 950); })
      ]);
    } catch {
      /* zenginleştirme başarısız olsa da temel PubMed kayıtları kullanılabilir */
    } finally {
      if (enrichTimer) clearTimeout(enrichTimer);
    }
  }

  // Tekrarları birleştir
  let sources = dedupeSources(raw, currentYear);

  // Kalite filtreleri (güvenilir, yeterince atıflı veya resmi)
  sources = sources.filter((s) => !shouldDropForQuality(s, currentYear));

  // Sorgu bazlı kavram terimleri
  const scored = [];
  for (const s of sources) {
    const res = scoreSource(s, queryTerms, profile, currentYear, patientAge, fbStats);
    if (!res) continue;
    s._score = res.score;
    s._relevance = Number(res.bestRel.toFixed(2));
    scored.push(s);
  }
  scored.sort((a, b) => {
    if (b._score !== a._score) return b._score - a._score;
    const ac = a.citationCount ?? -1;
    const bc = b.citationCount ?? -1;
    return bc - ac;
  });

  // Sıralama sonrası erişilebilir alanları bırak
  const top = scored.slice(0, Math.max(6, Math.min(maxSources, 24)));
  const final = top.map((s, i) => {
    const { _score, _relevance, _age, _hayTitle, _hayAll, ...cleanSrc } = s;
    cleanSrc.rank = i + 1;
    return cleanSrc;
  });
  return { sources: final, queriesUsed: queries, providers, errors, tookMs: 0 };
}

export { normalizeCustomSources };
