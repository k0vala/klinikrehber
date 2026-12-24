// KlinikRehber — güvenilir kaynak bağlayıcıları:
// PubMed (NCBI E-utilities), Europe PMC, WHO IRIS, NICE (kamu arama) ve CDC (resmi arama).
// Tümü yalnızca herkese açık, resmi API'ler / kamuya açık arama sonuçları üzerinden meta veri ve özet alır.

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 KlinikRehber/1.0';

export function decodeEntities(s) {
  return String(s ?? '')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'");
}

export function stripHtml(s) {
  return decodeEntities(String(s ?? '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function truncate(s, n) {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
}

async function fetchWithTimeout(url, opts = {}, timeoutMs = 14000) {
  const res = await fetch(url, {
    ...opts,
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      'User-Agent': UA,
      ...(opts.headers || {})
    }
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`HTTP ${res.status} (${new URL(url).hostname}): ${text.slice(0, 160)}`);
  }
  return res;
}

async function fetchJson(url, opts = {}, timeoutMs = 14000) {
  const res = await fetchWithTimeout(url, opts, timeoutMs);
  return res.json();
}

async function fetchText(url, opts = {}, timeoutMs = 16000) {
  const res = await fetchWithTimeout(url, opts, timeoutMs);
  return res.text();
}

async function fetchJsonRetry(url, opts = {}, timeoutMs = 8000, attempts = 1) {
  let lastErr;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fetchJson(url, opts, timeoutMs);
    } catch (err) {
      lastErr = err;
      if (i < attempts - 1) await new Promise((r) => setTimeout(r, 300));
    }
  }
  throw lastErr;
}

// ——— Sınıflandırma yardımcıları ————————————————————————————————————————

const GUIDELINE_TITLE = /\b(guideline|guidelines|consensus statement|consensus report|consensus document|recommendations|practice parameter|position statement|standards of care|clinical practice guideline|expert consensus)\b/i;
const GUIDELINE_STUDY_TITLE = /\b(adherence to|compliance with|impact of|following|implementation of|awareness of|knowledge of|use of|uptake of)\b/i;

export function classifyKind(pubTypes = [], title = '') {
  const types = pubTypes.map((t) => String(t).toLowerCase()).join(' | ');
  const t = String(title || '');
  const isGuidelineType = /(practice guideline|^guideline$|\| guideline|consensus development conference|consensus statement|guideline)/.test(types) && !/randomized controlled trial/.test(types);
  const isGuidelineTitle = GUIDELINE_TITLE.test(t);
  if (isGuidelineType) return 'guideline';
  if (isGuidelineTitle && !GUIDELINE_STUDY_TITLE.test(t)) return 'guideline';
  if (/meta-analysis/.test(types) || /\bmeta-analysis\b/i.test(t)) return 'meta_analysis';
  if (/systematic review/.test(types) || /\bsystematic review\b/i.test(t)) return 'systematic_review';
  if (/randomized controlled trial/.test(types) || /\brandomi[sz]ed\b/i.test(t)) return 'rct';
  if (/(^|\| )review( \||$)/.test(types) || /\breview\b/i.test(t)) return 'review';
  return 'other';
}

const ORG_PATTERNS = [
  [/\bESC\b|European Society of Cardiology/i, 'ESC'],
  [/\bACC\b.*\bAHA\b|\bAHA\b.*\bACC\b|American College of Cardiology|American Heart Association/i, 'ACC/AHA'],
  [/\bAHA\/ASA\b|American Heart Association\/American Stroke Association/i, 'AHA/ASA'],
  [/\bACG\b|American College of Gastroenterology/i, 'ACG'],
  [/\bAGA\b|American Gastroenterological Association/i, 'AGA'],
  [/\bAASLD\b|American Association for the Study of Liver Diseases/i, 'AASLD'],
  [/\bASGE\b|American Society for Gastrointestinal Endoscopy/i, 'ASGE'],
  [/\bECCO\b|European Crohn'?s and Colitis Organisation/i, 'ECCO'],
  [/\bBSG\b|British Society of Gastroenterology/i, 'BSG'],
  [/\bESPGHAN\b/i, 'ESPGHAN'],
  [/\bESGE\b|European Society of Gastrointestinal Endoscopy/i, 'ESGE'],
  [/\bESVS\b|European Society for Vascular Surgery/i, 'ESVS'],
  [/\bEASL\b|European Association for the Study of the Liver/i, 'EASL'],
  [/\bIDSA\b|Infectious Diseases Society of America/i, 'IDSA'],
  [/\bATS\b|\bERS\b|American Thoracic Society|European Respiratory Society/i, 'ATS/ERS'],
  [/\bGOLD\b|Global Initiative for Chronic Obstructive Lung Disease/i, 'GOLD'],
  [/\bGINA\b|Global Initiative for Asthma/i, 'GINA'],
  [/\bKDIGO\b/i, 'KDIGO'],
  [/\bADA\b|American Diabetes Association|Standards of Care in Diabetes/i, 'ADA'],
  [/\bACOG\b|American College of Obstetricians and Gynecologists/i, 'ACOG'],
  [/\bRCOG\b|Royal College of Obstetricians/i, 'RCOG'],
  [/\bAAP\b|American Academy of Pediatrics/i, 'AAP'],
  [/\bAAN\b|American Academy of Neurology/i, 'AAN'],
  [/\bEAN\b|\bESO\b|European Academy of Neurology|European Stroke Organisation/i, 'EAN/ESO'],
  [/\bACEP\b|American College of Emergency Physicians/i, 'ACEP'],
  [/\bWSES\b|World Society of Emergency Surgery/i, 'WSES'],
  [/\bSCCM\b|\bESICM\b|Surviving Sepsis Campaign/i, 'SCCM/ESICM'],
  [/\bNCCN\b/i, 'NCCN'],
  [/\bASCO\b|American Society of Clinical Oncology/i, 'ASCO'],
  [/\bESMO\b|European Society for Medical Oncology/i, 'ESMO'],
  [/\bASH\b|American Society of Hematology/i, 'ASH'],
  [/\bEHA\b|European Hematology Association/i, 'EHA'],
  [/\bISTH\b/i, 'ISTH'],
  [/\bEULAR\b/i, 'EULAR'],
  [/\bACR\b|American College of Rheumatology/i, 'ACR'],
  [/\bAUA\b|American Urological Association/i, 'AUA'],
  [/\bEAU\b|European Association of Urology/i, 'EAU'],
  [/\bAAOS\b|American Academy of Orthopaedic Surgeons/i, 'AAOS'],
  [/\bAPA\b|American Psychiatric Association/i, 'APA'],
  [/\bUSPSTF\b|U\.S\. Preventive Services Task Force/i, 'USPSTF'],
  [/\bACP\b|American College of Physicians/i, 'ACP'],
  [/\bWHO\b|World Health Organization/i, 'WHO'],
  [/\bCDC\b|Centers for Disease Control and Prevention/i, 'CDC'],
  [/\bNICE\b/i, 'NICE'],
  [/\bFDA\b|U\.S\. Food and Drug Administration/i, 'FDA']
];

export function detectOrg(title = '', journal = '') {
  const hay = `${title} ${journal}`;
  for (const [re, label] of ORG_PATTERNS) {
    re.lastIndex = 0;
    if (re.test(hay)) return label;
  }
  return '';
}

export function typeLabelFor(src) {
  if (src.provider === 'nice') return /^NICE/i.test(src.niceType || '') ? src.niceType : `NICE ${src.niceType || 'guideline'}`;
  if (src.provider === 'who') return 'WHO resmi yayını';
  if (src.provider === 'cdc') return 'CDC resmi klinik içerik';
  if (src.provider === 'nhs') return 'NHS resmi hasta bilgisi';
  if (src.provider === 'fda') return 'FDA ürün etiketi (openFDA)';
  if (src.provider === 'clinician') return 'Klinisyen kaynağı';
  const org = src.org ? `${src.org} ` : '';
  switch (src.kind) {
    case 'guideline':
      return src.org ? `${src.org} kılavuzu` : 'Klinik kılavuz';
    case 'systematic_review':
      return 'Sistematik derleme';
    case 'meta_analysis':
      return 'Meta-analiz';
    case 'rct':
      return 'Randomize kontrollü çalışma';
    case 'review':
      return 'Derleme';
    default:
      return 'Hakemli çalışma';
  }
}

function isNoise(pubTypes = [], title = '') {
  const types = pubTypes.map((t) => String(t).toLowerCase()).join(' | ');
  const t = String(title || '');
  if (/(retraction|retracted|erratum|comment on|reply to|editorial|news|letter to the editor|published erratum)/.test(types) && !/guideline/.test(types)) return true;
  if (/^(retraction|retracted|erratum|comment on|reply to|correction to)/i.test(t)) return true;
  if (/(study protocol|protocol for a (systematic review|randomized)|trial protocol)\b/i.test(t) && !/guideline/i.test(t)) return true;
  return false;
}

// ——— Europe PMC ————————————————————————————————————————————————————

export function plainQuery(query, { keepGeneric = false, stripModifiers = false } = {}) {
  let q = String(query || '')
    .replace(/["'()]/g, ' ')
    .replace(/\b(AND|OR|NOT)\b/g, ' ')
    .replace(/[^\p{L}\p{N}\s/-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!keepGeneric) {
    q = q
      .replace(/\b(guidelines?|systematic reviews?|meta-?analys[ie]s|randomi[sz]ed controlled trials?|consensus( statement)?|recommendations?|clinical practice|practice guidelines?|treatment|management|therapy|diagnosis|diagnostic|evaluation|update|review)\b/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
  if (stripModifiers) {
    q = q
      .replace(/\b(acute|chronic|severe|mild|moderate|adults?|pediatric|paediatric|elderly|new[- ]onset|recent[- ]onset)\b/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
  return truncate(q, 150);
}

function epmcDateFilter(years) {
  const now = new Date();
  const from = now.getFullYear() - years;
  const to = now.getFullYear();
  return `(FIRST_PDATE:[${from}-01-01 TO ${to}-12-31])`;
}

function mapEpmcResult(r, queryIndex = 0) {
  const pubTypes = r.pubTypeList?.pubType || [];
  const title = stripHtml(r.title || '');
  if (!title || isNoise(pubTypes, title)) return null;
  const journal = r.journalTitle || r.journalInfo?.journal?.title || r.bookOrReportDetails?.publisher || '';
  const kind = classifyKind(pubTypes, title);
  const year = Number.parseInt(r.pubYear, 10) || null;
  const pmid = r.pmid || '';
  const pmcid = r.pmcid || '';
  const doi = r.doi || '';
  const links = {};
  if (pmid) links.pubmed = `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`;
  if (doi) links.doi = `https://doi.org/${doi}`;
  if (pmcid) links.pmcid = `https://www.ncbi.nlm.nih.gov/pmc/articles/${pmcid}/`;
  const epmcUrl = pmid
    ? `https://europepmc.org/article/MED/${pmid}`
    : pmcid
      ? `https://europepmc.org/article/PMC/${pmcid}`
      : doi
        ? `https://doi.org/${doi}`
        : `https://europepmc.org/article/${r.source || 'MED'}/${r.id}`;
  links.europepmc = epmcUrl;
  return {
    id: pmid ? `pmid:${pmid}` : `epmc:${r.source || 'MED'}:${r.id}`,
    provider: 'europepmc',
    databases: ['Europe PMC'],
    kind,
    title,
    authors: truncate(r.authorString || '', 140),
    journal: String(journal || '').slice(0, 120),
    year,
    dateText: r.firstPublicationDate || (year ? String(year) : ''),
    pmid,
    pmcid,
    doi,
    org: detectOrg(title, journal),
    citationCount: Number.isFinite(Number(r.citedByCount)) ? Number(r.citedByCount) : null,
    abstract: truncate(stripHtml(r.abstractText || ''), 2600),
    url: epmcUrl,
    links,
    pubTypes: pubTypes.slice(0, 6),
    isOpenAccess: Boolean(r.isOpenAccess === 'Y' || r.isOpenAccess === true),
    retrievedBy: [queryIndex]
  };
}

export async function searchEuropePmc(query, { years = 10, kind = 'guideline', pageSize = 8, queryIndex = 0, titleAbsTerms = null, sort = 'CITED desc' } = {}) {
  const date = epmcDateFilter(years);
  const q = String(query || '').trim();
  if (!q) return [];
  const terms = Array.isArray(titleAbsTerms) ? titleAbsTerms.filter((t) => /^[a-z0-9]+$/i.test(t)) : [];
  const conceptClause = terms.length
    ? `(${terms.map((t) => `TITLE_ABS:${t}`).join(' AND ')})`
    : `(${q})`;
  let pubFilter;
  if (kind === 'guideline') {
    pubFilter = '(PUB_TYPE:"guideline" OR PUB_TYPE:"practice guideline" OR PUB_TYPE:"consensus statement" OR TITLE:"guideline" OR TITLE:"guidelines" OR TITLE:"consensus" OR TITLE:"recommendations" OR TITLE:"standards of care")';
  } else {
    pubFilter = '(PUB_TYPE:"systematic-review" OR PUB_TYPE:"meta-analysis" OR PUB_TYPE:"randomized controlled trial" OR TITLE:"systematic review" OR TITLE:"meta-analysis")';
  }
  const full = `${conceptClause} AND ${pubFilter} AND ${date}`;
  const url = `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent(full)}&format=json&pageSize=${pageSize}&resultType=core&sort=${encodeURIComponent(sort)}`;
  const data = await fetchJsonRetry(url, {}, 4800);
  const results = data?.resultList?.result || [];
  const out = [];
  for (const r of results) {
    const mapped = mapEpmcResult(r, queryIndex);
    if (!mapped) continue;
    mapped.provider = 'europepmc';
    out.push(mapped);
  }
  return out;
}

/**
 * PubMed'den gelen PMID'ler için Europe PMC'den özet, atıf sayısı ve tam metadata çeker.
 */
export async function enrichPmidsFromEpmc(pmids = []) {
  const ids = [...new Set(pmids.filter(Boolean).map(String))];
  const map = new Map();
  if (!ids.length) return map;
  const chunks = [];
  for (let i = 0; i < ids.length; i += 12) chunks.push(ids.slice(i, i + 12));
  for (const chunk of chunks) {
    const query = `(${chunk.map((id) => `EXT_ID:${id}`).join(' OR ')}) AND SRC:MED`;
    const url = `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent(query)}&format=json&pageSize=${Math.min(100, chunk.length + 5)}&resultType=core`;
    try {
      const data = await fetchJson(url);
      for (const r of data?.resultList?.result || []) {
        if (r.pmid) map.set(String(r.pmid), r);
      }
    } catch {
      /* zenginleştirme başarısız olursa PubMed meta verisiyle devam */
    }
  }
  return map;
}

// ——— PubMed (NCBI E-utilities) ————————————————————————————————————

let ncbiChain = Promise.resolve();
let ncbiNextSlot = 0;

function ncbiFetch(url, { apiKey = '', gapMs = 380 } = {}) {
  const full = apiKey ? `${url}&api_key=${encodeURIComponent(apiKey)}` : url;
  const run = async () => {
    const wait = Math.max(0, ncbiNextSlot - Date.now());
    if (wait) await new Promise((r) => setTimeout(r, wait));
    ncbiNextSlot = Date.now() + gapMs;
    const res = await fetch(full, {
      signal: AbortSignal.timeout(15000),
      headers: { 'User-Agent': UA, Accept: 'application/json' }
    });
    if (!res.ok) throw new Error(`NCBI HTTP ${res.status}`);
    return res.json();
  };
  const p = ncbiChain.then(run, run);
  ncbiChain = p.then(
    () => undefined,
    () => undefined
  );
  return p;
}

function mapEsum(uid, doc) {
  const title = stripHtml(doc.title || '').replace(/\.$/, '');
  const pubTypes = Array.isArray(doc.pubtype) ? doc.pubtype : [];
  if (!title || isNoise(pubTypes, title)) return null;
  const ids = Array.isArray(doc.articleids) ? doc.articleids : [];
  const doi = ids.find((x) => x.idtype === 'doi')?.value || '';
  const pmcid = ids.find((x) => x.idtype === 'pmc')?.value || '';
  const pubdate = String(doc.pubdate || '');
  const year = Number.parseInt(pubdate, 10) || Number.parseInt(String(doc.sortpubdate || '').slice(0, 4), 10) || null;
  const authors = (doc.authors || [])
    .slice(0, 4)
    .map((a) => a.name)
    .filter(Boolean)
    .join(', ');
  const journal = doc.fulljournalname || doc.source || '';
  const kind = classifyKind(pubTypes, title);
  const links = { pubmed: `https://pubmed.ncbi.nlm.nih.gov/${uid}/` };
  if (doi) links.doi = `https://doi.org/${doi}`;
  if (pmcid) links.pmcid = `https://www.ncbi.nlm.nih.gov/pmc/articles/${pmcid}/`;
  return {
    id: `pmid:${uid}`,
    provider: 'pubmed',
    databases: ['PubMed'],
    kind,
    title,
    authors: truncate(authors, 140),
    journal: String(journal).slice(0, 120),
    year,
    dateText: pubdate,
    pmid: String(uid),
    pmcid,
    doi,
    org: detectOrg(title, journal),
    citationCount: null,
    abstract: '',
    url: `https://pubmed.ncbi.nlm.nih.gov/${uid}/`,
    links,
    pubTypes: pubTypes.slice(0, 6),
    isOpenAccess: false,
    retrievedBy: []
  };
}

export async function searchPubMed(query, { years = 10, apiKey = '', maxResults = 9, queryIndex = 0 } = {}) {
  const q = String(query || '').trim();
  if (!q) return [];
  const now = new Date();
  const from = now.getFullYear() - years;
  const to = now.getFullYear() + 1;
  const term = `(${q}) AND (guideline[pt] OR "practice guideline"[pt] OR "consensus development conference"[pt] OR "systematic review"[pt] OR "meta-analysis"[pt] OR "randomized controlled trial"[pt])`;
  const esearch = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&retmode=json&retmax=${maxResults}&sort=relevance&mindate=${from}/01/01&maxdate=${to}/12/31&datetype=pdat&term=${encodeURIComponent(term)}`;
  const opts = { apiKey, gapMs: apiKey ? 120 : 380 };
  const search = await ncbiFetch(esearch, opts);
  const ids = search?.esearchresult?.idlist || [];
  if (!ids.length) return [];
  const summary = await ncbiFetch(
    `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&retmode=json&id=${ids.join(',')}`,
    opts
  );
  const result = summary?.result || {};
  const out = [];
  for (const uid of ids) {
    const doc = result[uid];
    if (!doc) continue;
    const mapped = mapEsum(uid, doc);
    if (!mapped) continue;
    mapped.retrievedBy = [queryIndex];
    out.push(mapped);
  }
  return out;
}

/**
 * PubMed kayıtlarını Europe PMC özet/atıf bilgisiyle zenginleştirir (yerinde değiştirir).
 */
export async function enrichPubMedEntries(entries = []) {
  const pmids = entries.filter((e) => e.provider === 'pubmed' && e.pmid && !e.abstract).map((e) => e.pmid);
  if (!pmids.length) return entries;
  const map = await enrichPmidsFromEpmc(pmids);
  for (const e of entries) {
    if (e.provider !== 'pubmed') continue;
    const r = map.get(String(e.pmid));
    if (!r) continue;
    const em = mapEpmcResult(r, 0);
    if (!em) continue;
    e.abstract = em.abstract || e.abstract;
    if (e.citationCount === null) e.citationCount = em.citationCount;
    if (!e.doi && em.doi) e.doi = em.doi;
    if (!e.pmcid && em.pmcid) e.pmcid = em.pmcid;
    if (!e.journal && em.journal) e.journal = em.journal;
    if (!e.year && em.year) e.year = em.year;
    if (!e.org && em.org) e.org = em.org;
    if (!e.authors && em.authors) e.authors = em.authors;
    e.isOpenAccess = em.isOpenAccess;
    e.databases = ['PubMed', 'Europe PMC'];
    e.links = { ...em.links, ...e.links };
    // DOI/URL gibi alanlarda eksik kalanları Europe PMC'den tamamla
    if (em.url && !e.url) e.url = em.url;
    if (!e.doi && em.doi) e.doi = em.doi;
    // Tür/atıf bilgisi Europe PMC'de daha zengin olabilir
    if (e.kind === 'other' || e.kind === 'review') e.kind = em.kind;
    e.pubTypes = [...new Set([...(e.pubTypes || []), ...(em.pubTypes || [])])].slice(0, 8);
  }
  return entries;
}

// ——— WHO IRIS (DSpace REST) ————————————————————————————————————————

export async function searchWho(query, { years = 10, queryIndex = 0, limit = 4 } = {}) {
  const topic = plainQuery(query) || String(query || '').trim();
  if (!topic) return [];
  const full = `${topic} guideline`;
  const url = `https://iris.who.int/server/api/discover/search/objects?query=${encodeURIComponent(full)}&size=10&dsoType=ITEM`;
  const data = await fetchJson(url, { headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0 KlinikRehber/1.0' } });
  const objs = data?._embedded?.searchResult?._embedded?.objects || [];
  const cutoff = new Date().getFullYear() - years;
  const out = [];
  for (const o of objs) {
    const it = o?._embedded?.indexableObject;
    if (!it) continue;
    const md = it.metadata || {};
    const title = stripHtml(md['dc.title']?.[0]?.value || it.name || '');
    if (!title) continue;
    const types = (md['dc.type'] || []).map((x) => x.value).join(', ');
    const isJournalArticle = /journal articles?/i.test(types);
    const isGuidelineTitle = /\b(guideline|guidelines|recommendation|recommendations|consensus|strategy|action plan|standards|framework|roadmap|position paper|technical report)\b/i.test(title);
    if (!isGuidelineTitle) continue;
    if (isJournalArticle) continue;
    const dateRaw = md['dc.date.issued']?.[0]?.value || '';
    const year = Number.parseInt(dateRaw, 10) || null;
    if (year && year < cutoff) continue;
    const abstract = stripHtml(md['dc.description.abstract']?.[0]?.value || md['dc.description']?.[0]?.value || '');
    const urlMain = md['dc.identifier.uri']?.[0]?.value || (it.handle ? `https://iris.who.int/handle/${it.handle}` : 'https://iris.who.int/');
    const doi = md['dc.identifier.doi']?.[0]?.value || '';
    const authors = (md['dc.contributor.author'] || []).map((x) => x.value).join(', ');
    const finalTitle = title.replace(/\s*:\s*$/, '');
    out.push({
      id: `who:${it.uuid || it.handle || finalTitle}`,
      provider: 'who',
      databases: ['WHO IRIS'],
      kind: 'guideline',
      title: finalTitle,
      authors: truncate(authors || 'World Health Organization', 120),
      journal: md['dc.relation.ispartofjournal']?.[0]?.value || 'WHO IRIS',
      year,
      dateText: dateRaw ? String(dateRaw).slice(0, 10) : year ? String(year) : '',
      pmid: '',
      pmcid: '',
      doi: String(doi).replace(/^https?:\/\/(dx\.)?doi\.org\//i, ''),
      org: 'WHO',
      citationCount: null,
      abstract: truncate(abstract, 1800),
      url: urlMain,
      links: { who: urlMain, ...(doi ? { doi: `https://doi.org/${String(doi).replace(/^https?:\/\/(dx\.)?doi\.org\//i, '')}` } : {}) },
      pubTypes: ['WHO publication'],
      isOpenAccess: true,
      retrievedBy: [queryIndex],
      official: true
    });
    if (out.length >= limit) break;
  }
  return out;
}

// ——— NICE (kamu arama sayfası; resmi __NEXT_DATA__ sonuçları) ————————

const NICE_EXCLUDED_TYPES = /^(Evidence summary|Research recommendation|Topic page|Medicines evidence commentary|Forward view|Shared learning|Local practice example|Consultation|Interim process|Awaiting development|In development|Proposed|Suspended|Discontinued|Withdrawn)$/i;

export async function searchNice(query, { queryIndex = 0, limit = 3, years = 10 } = {}) {
  const topic = plainQuery(query, { stripModifiers: true }) || String(query || '').trim();
  if (!topic) return [];
  const url = `https://www.nice.org.uk/search?q=${encodeURIComponent(topic)}`;
  const html = await fetchText(url, { headers: { Accept: 'text/html' } });
  const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) return [];
  let json;
  try {
    json = JSON.parse(m[1]);
  } catch {
    return [];
  }
  const docs = json?.props?.pageProps?.results?.documents || [];
  const cutoff = new Date().getFullYear() - years;
  const out = [];
  for (const d of docs) {
    const path = String(d.pathAndQuery || '');
    if (!/^\/guidance\/[a-z]{1,4}\d+(?:[\/?#]|$)/i.test(path)) continue;
    const niceType = stripHtml(d.niceResultType || d.type || 'Guidance');
    if (NICE_EXCLUDED_TYPES.test(niceType)) continue;
    const title = stripHtml(d.title || d.titleNoHtml || '');
    if (!title) continue;
    const pub = d.publicationDate ? String(d.publicationDate).slice(0, 10) : '';
    const upd = d.lastUpdated ? String(d.lastUpdated).slice(0, 10) : '';
    const effective = upd || pub;
    const year = Number.parseInt(effective.slice(0, 4), 10) || Number.parseInt(String(pub).slice(0, 4), 10) || null;
    if (year && year < cutoff) continue;
    const canonical = d.url && /^https?:\/\//.test(d.url) ? d.url : `https://www.nice.org.uk${path}`;
    const summary = stripHtml(d.metaDescription || d.teaser || d.abstract || d.staticAbstract || '');
    const ref = d.guidanceRef || '';
    out.push({
      id: `nice:${ref || path.replace(/[^a-z0-9]+/gi, '-')}`,
      provider: 'nice',
      databases: ['NICE'],
      kind: 'guideline',
      title,
      authors: 'National Institute for Health and Care Excellence (NICE)',
      journal: 'NICE Guidance',
      year,
      dateText: upd ? `Son güncelleme: ${upd}` : pub ? `Yayın: ${pub}` : '',
      guidelineRef: ref,
      niceType,
      pmid: '',
      pmcid: '',
      doi: '',
      org: 'NICE',
      citationCount: null,
      abstract: truncate(summary, 1500),
      url: canonical,
      links: { nice: canonical },
      pubTypes: [`NICE ${niceType}`],
      isOpenAccess: true,
      retrievedBy: [queryIndex],
      official: true
    });
    if (out.length >= limit) break;
  }
  return out;
}

// ——— CDC (resmi arama API'si) ——————————————————————————————————————

const CDC_TOPIC_QUERY = 'clinical guidelines recommendations';
const CDC_SIGNAL = /\b(guideline|guidelines|guidance|recommendation|recommendations|treatment guidelines|clinical guidance|clinical practice|standards of care|immunization schedule|acip|prophylaxis|prep|pep|infection control|isolation|screening|sexually transmitted infections treatment|sti treatment|tb treatment|tuberculosis treatment|hepatitis|hiv|pneumonia|sepsis|vaccination)\b/i;

export async function searchCdc(query, { queryIndex = 0, limit = 3, years = 10 } = {}) {
  const topic = plainQuery(query, { stripModifiers: true }) || String(query || '').trim();
  if (!topic) return [];
  const search = `${topic} ${CDC_TOPIC_QUERY}`;
  const url = `https://search.cdc.gov/srch/internet/browse2?q=${encodeURIComponent(search)}&wt=json&rows=25&fl=id,title,url,description,dc_date3,type`;
  const data = await fetchJson(url, { headers: { Accept: 'application/json', Referer: 'https://www.cdc.gov/' } });
  const docs = data?.response?.docs || [];
  const cutoff = new Date().getFullYear() - years;
  const out = [];
  const seen = new Set();
  for (const d of docs) {
    const title = stripHtml(d.title || '').replace(/\s*\|\s*CDC\s*$/i, '').trim();
    const link = String(d.url || '');
    if (!title || !link) continue;
    const descRaw = Array.isArray(d.description) ? d.description.join(' ') : d.description || '';
    const desc = stripHtml(descRaw);
    let host = '';
    try {
      host = new URL(link).hostname.toLowerCase();
    } catch {
      continue;
    }
    if (!/(^|\.)cdc\.gov$/.test(host)) continue;
    const lc = link.toLowerCase();
    if (/\/(eid|newsroom|media|press|podcast|video|socialmedia|museum)\//.test(lc)) continue;
    if (/-f\d+(_article)?$/i.test(lc) || /\/eid\//.test(lc)) continue;
    const hay = `${title} ${desc} ${lc}`;
    const isHcpPath = /\/hcp\//.test(lc) || /\/professional\//.test(lc);
    const isGuidelinePath = /\/(clinical-guidance|guidelines?|recommendations?|treatment-guidelines?|std\/treatment-guidelines|acip|immunization-schedules?|infection-control|tb\/|tuberculosis|hepatitis|hiv\/|prep|pep)\b/.test(lc);
    const isSignal = CDC_SIGNAL.test(hay);
    if (!(isGuidelinePath || (isHcpPath && isSignal) || (/\b(guideline|guidance|recommendation|treatment guidelines|clinical practice|standards of care|acip)\b/i.test(title + ' ' + desc) && isSignal))) continue;
    if (seen.has(link)) continue;
    const dateRaw = d.dc_date3 ? String(d.dc_date3) : '';
    const year = Number.parseInt(dateRaw.slice(0, 4), 10) || null;
    if (year && year < cutoff) continue;
    // MMWR: yalnızca öneri/rapor niteliğindekiler
    if (/mmwr/i.test(title + ' ' + lc) && !/(recommendation|guideline|acip|rr\/|mmwr\/volumes\/\d+\/rr|surveillance|update)/i.test(title + ' ' + lc)) continue;
    seen.add(link);
    out.push({
      id: `cdc:${link}`,
      provider: 'cdc',
      databases: ['CDC'],
      kind: 'guideline',
      title,
      authors: 'Centers for Disease Control and Prevention (CDC)',
      journal: 'CDC',
      year,
      dateText: dateRaw ? String(dateRaw).slice(0, 10) : year ? String(year) : '',
      pmid: '',
      pmcid: '',
      doi: '',
      org: 'CDC',
      citationCount: null,
      abstract: truncate(desc, 1200),
      url: link,
      links: { cdc: link },
      pubTypes: ['CDC resmi içerik'],
      isOpenAccess: true,
      retrievedBy: [queryIndex],
      official: true
    });
    if (out.length >= limit) break;
  }
  return out;
}

// ——— NHS UK (resmi hasta bilgisi; kamu arama sayfası) ————————————————

export async function searchNhs(query, { queryIndex = 0, limit = 2 } = {}) {
  const topic = plainQuery(query, { stripModifiers: true }) || String(query || '').trim();
  if (!topic) return [];
  const url = `https://www.nhs.uk/search/results?q=${encodeURIComponent(topic)}`;
  const html = await fetchText(url, { headers: { Accept: 'text/html' } }, 5000);
  const out = [];
  const seen = new Set();
  const re = /<a[^>]*class="app-search-results-item"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>\s*<p[^>]*>([\s\S]*?)<\/p>/gi;
  let m;
  while ((m = re.exec(html)) && out.length < limit) {
    let canonical = '';
    try {
      const u = new URL(decodeEntities(m[1]), 'https://www.nhs.uk');
      if (u.pathname === '/search/click') {
        const target = u.searchParams.get('url') || '';
        canonical = /^https?:\/\//i.test(target) ? target : `https://www.nhs.uk${target.startsWith('/') ? '' : '/'}${target}`;
      } else {
        canonical = u.href;
      }
      const cu = new URL(canonical);
      if (!/(^|\.)nhs\.uk$/i.test(cu.hostname)) continue;
      if (!/^\/(conditions|medicines|tests-and-treatments|symptoms)\//i.test(cu.pathname)) continue;
      canonical = cu.origin + cu.pathname;
    } catch {
      continue;
    }
    if (seen.has(canonical)) continue;
    seen.add(canonical);
    const title = stripHtml(m[2]).replace(/\s+/g, ' ').trim();
    const summary = stripHtml(m[3]).replace(/\s+/g, ' ').trim();
    if (!title) continue;
    out.push({
      id: `nhs:${canonical}`,
      provider: 'nhs',
      databases: ['NHS UK'],
      kind: 'official_info',
      title: title.slice(0, 180),
      authors: 'NHS UK',
      journal: 'NHS',
      year: null,
      dateText: '',
      pmid: '',
      pmcid: '',
      doi: '',
      org: 'NHS',
      citationCount: null,
      abstract: truncate(summary, 900),
      url: canonical,
      links: { nhs: canonical },
      pubTypes: ['NHS resmi hasta bilgisi'],
      isOpenAccess: true,
      retrievedBy: [queryIndex],
      official: true
    });
  }
  return out;
}

// ——— FDA / openFDA (güncel ilaç etiketleri; endikasyon, doz, kontrendikasyon) ————

const OPENFDA_STOP = new Set([
  'acute', 'chronic', 'severe', 'mild', 'moderate', 'adult', 'adults', 'pediatric', 'paediatric', 'elderly',
  'clinical', 'guideline', 'guidelines', 'treatment', 'management', 'therapy', 'diagnosis', 'disease', 'diseases',
  'patients', 'patient', 'primary', 'secondary', 'initial', 'early', 'care', 'update', 'review', 'practice',
  'evidence', 'randomized', 'controlled', 'trial', 'systematic', 'meta', 'analysis', 'infection', 'infections',
  'community', 'acquired', 'hospital', 'upper', 'lower', 'with', 'without', 'versus', 'from', 'into'
]);

function firstText(v) {
  if (Array.isArray(v)) return String(v[0] || '');
  return String(v || '');
}

export async function searchOpenFda(query, { queryIndex = 0, limit = 2, years = 10 } = {}) {
  const topic = plainQuery(query, { stripModifiers: true }) || String(query || '').trim();
  const terms = [...new Set(
    topic.toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').split(/[\s-]+/)
      .filter((t) => t.length >= 4 && !/^\d+$/.test(t) && !OPENFDA_STOP.has(t))
  )].slice(0, 3);
  if (!terms.length) return [];
  const now = new Date();
  const toYear = now.getFullYear();
  const fromYear = toYear - Math.max(3, Math.min(Number(years) || 10, 10));
  const search = `(${terms.map((t) => `indications_and_usage:"${t}"`).join(' OR ')}) AND effective_time:[${fromYear}0101 TO ${toYear}1231]`;
  let url = `https://api.fda.gov/drug/label.json?search=${encodeURIComponent(search)}&limit=${Math.min(limit + 2, 5)}`;
  if (process.env.OPENFDA_API_KEY) url += `&api_key=${encodeURIComponent(process.env.OPENFDA_API_KEY)}`;
  let data;
  try {
    data = await fetchJson(url, { headers: { Accept: 'application/json' } }, 5000);
  } catch {
    return [];
  }
  const results = Array.isArray(data?.results) ? data.results : [];
  const out = [];
  for (const x of results) {
    if (out.length >= limit) break;
    const effective = String(x.effective_time || '');
    const year = Number.parseInt(effective.slice(0, 4), 10) || null;
    if (year && year < fromYear) continue;
    const openfda = x.openfda && typeof x.openfda === 'object' ? x.openfda : {};
    const brand = firstText(openfda.brand_name);
    const generic = firstText(openfda.generic_name);
    const desc = stripHtml(firstText(x.description)).replace(/^DESCRIPTION\s*/i, '').trim();
    const nameFromDesc = (desc.match(/^[A-Z][A-Za-z0-9-]{2,40}(?:\s+[A-Za-z0-9-]{2,30}){0,2}/) || [''])[0];
    const name = brand || generic || nameFromDesc || 'FDA onaylı ürün';
    const displayName = brand && generic && brand.toLowerCase() !== generic.toLowerCase() ? `${brand} (${generic})` : name;
    const indications = stripHtml(firstText(x.indications_and_usage));
    const dosage = stripHtml(firstText(x.dosage_and_administration));
    const contra = stripHtml(firstText(x.contraindications));
    const warnings = stripHtml(firstText(x.boxed_warning) || firstText(x.warnings));
    const bits = [
      indications,
      dosage ? `Doz: ${truncate(dosage, 380)}` : '',
      contra ? `Kontrendikasyon: ${truncate(contra, 240)}` : '',
      warnings ? `Uyarı: ${truncate(warnings, 340)}` : ''
    ].filter(Boolean);
    const abstract = truncate(bits.join(' '), 1700);
    if (!abstract) continue;
    const link = `https://dailymed.nlm.nih.gov/dailymed/search.cfm?labeltype=all&query=${encodeURIComponent(name)}`;
    out.push({
      id: `fda:${x.id || x.set_id || name}`,
      provider: 'fda',
      databases: ['FDA openFDA'],
      kind: 'drug_label',
      title: `FDA ürün etiketi: ${displayName}`.slice(0, 180),
      authors: 'U.S. Food and Drug Administration (FDA)',
      journal: 'FDA Ürün Etiketi (openFDA)',
      year,
      dateText: effective.length === 8 ? `Etiket güncellemesi: ${effective.slice(0, 4)}-${effective.slice(4, 6)}-${effective.slice(6, 8)}` : '',
      pmid: '',
      pmcid: '',
      doi: '',
      org: 'FDA',
      citationCount: null,
      abstract,
      url: link,
      links: { fda: link },
      pubTypes: ['FDA ürün etiketi'],
      isOpenAccess: true,
      retrievedBy: [queryIndex],
      official: true
    });
  }
  return out;
}

// ——— Kaynak listesi / UI bilgisi ————————————————————————————————————

export const LITERATURE_SOURCE_INFO = [
  { id: 'pubmed', label: 'PubMed (NCBI E-utilities)', description: 'Hakemli literatür; kılavuz, sistematik derleme, meta-analiz ve RKÇ filtresiyle.' },
  { id: 'europepmc', label: 'Europe PMC', description: 'Özetler, atıf sayıları, açık erişim bağlantıları; yüksek atıflı yayınlara öncelik.' },
  { id: 'who', label: 'WHO IRIS', description: 'Dünya Sağlık Örgütü resmi yayın ve kılavuzları.' },
  { id: 'nice', label: 'NICE', description: 'İngiltere ulusal klinik kılavuzları (kamu arama sonuçları; yalnızca başlık/özet/link).' },
  { id: 'cdc', label: 'CDC', description: 'ABD Hastalık Kontrol ve Korunma Merkezleri resmi klinik içerikleri.' },
  { id: 'fda', label: 'FDA (openFDA / DailyMed)', description: 'Güncel FDA onaylı ilaç etiketleri: endikasyon, doz, kontrendikasyon ve uyarılar.' },
  { id: 'nhs', label: 'NHS UK', description: 'NHS resmi hasta bilgisi; takip, hasta eğitimi ve pratik yönetim desteği.' },
  { id: 'societies', label: 'Uzmanlık dernekleri', description: 'ESC, ACC/AHA, ACG, AGA, AASLD, IDSA, ATS/ERS, GOLD, GINA, KDIGO, ADA, ACOG, AAP, NCCN, ASCO, EULAR, ACR, AUA vb. kılavuzları PubMed/Europe PMC üzerinden.' },
  { id: 'textbooks', label: 'Referans tıp kitapları', description: 'Harrison’s, Goldman-Cecil, Braunwald, Sleisenger, Mandell, Nelson, Williams, Sabiston vb. model bilgi tabanı; doğrudan alıntı yapılmaz.' },
  { id: 'uptodate', label: 'UpToDate (abonelik)', description: 'İçerik lisanslıdır ve otomatik taranamaz; arama bağlantısı sağlanır, abonelikten kopyalanan özet “Kaynak ekle” ile değerlendirmeye dahil edilebilir.' },
  { id: 'alternatives', label: 'Alternatif klinik başvuru kaynakları', description: 'Merck Manual Professional, BMJ Best Practice, NCBI Bookshelf/StatPearls, Cochrane Library, DailyMed (FDA etiket) ve USPSTF için konuya özel dış arama bağlantıları; içerikleri otomatik taranmaz.' }
];
