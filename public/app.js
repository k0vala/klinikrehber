// KlinikRehber — hızlı hasta bakımı odaklı tek sayfa uygulama mantığı

import { SPECIALTIES, CARE_SETTINGS, DEFAULT_PROFILE, describeProfile } from '/shared/specialties.mjs';
import { interpretLabs } from '/shared/labs.mjs';
import { icon, BRAND_SVG } from '/js/icons.js';
import { escapeHtml as esc, renderMarkdown, stripMarkdown } from '/js/markdown.js';
import { SAMPLES } from '/js/samples.js';
import { parseVoiceDictation, normalizeVoiceText } from '/shared/voice.mjs';

const LS_PROFILE = 'klinik_rehber_profile_v1';
const LS_LAST_CASE = 'klinik_rehber_last_case_v1';
const LS_THEME = 'klinik_rehber_theme_v1';

const EMPTY_VITALS = { temp: '', sbp: '', dbp: '', hr: '', rr: '', spo2: '' };
const emptyPatient = () => ({
  age: '', sex: '', pregnancy: '', pregnancyWeek: '', vitals: { ...EMPTY_VITALS },
  complaints: '', history: '', knownDiagnosis: '', labs: ''
});

const ACUITY_LABEL = { acil: 'Acil', ivedi: 'İvedi', planli: 'Planlı' };
const PRIORITY_LABEL = { acil: 'Acil', hemen: 'Hemen', opsiyonel: 'Opsiyonel' };
const OPTION_TYPE_LABEL = {
  antibiyotik: 'Antibiyotik seçeneği', semptomatik: 'Semptomatik', takip: 'Takip',
  alternatif: 'Alternatif', tetkik: 'Ek tetkik', uyari: 'Dikkat', oneriler: 'Öneri'
};
const PROVIDER_FALLBACK_LABEL = {
  deepseek_high: 'DeepSeek High (OpenCode Go)', gemini: 'Google Gemini', openai: 'OpenAI', anthropic: 'Anthropic Claude',
  openrouter: 'OpenRouter', ollama: 'Ollama (yerel)', custom: 'OpenAI uyumlu (özel)'
};

const state = {
  meta: null,
  config: null,
  cases: [],
  caseData: null,
  activeEntryIndex: null,
  profile: loadProfile(),
  busy: false,
  progress: null,
  liveEvidence: null,
  pendingMode: null,
  pendingFollowup: '',
  followupDraft: '',
  error: null,
  drawer: null,
  modal: null,
  testState: null,
  modalSourceType: 'Klinik kılavuz / uzmanlık derneği',
  showKey: false,
  confirmCaseId: null,
  confirmCaseTitle: '',
  caseQuery: '',
  copyText: '',
  lastFailedMode: null,
  ratingBusy: false,
  voiceFallback: null,
  pendingImages: [],
  initialImages: [],
  modalImage: '',
  auth: { mode: 'local', authRequired: false, user: null, registrationOpen: false, inviteRequired: false },
  authMode: 'login',
  authError: '',
  authBusy: false,
  deleteAccountError: '',
  theme: loadTheme()
};

function loadTheme() {
  try { return localStorage.getItem(LS_THEME) === 'light' ? 'light' : 'dark'; } catch { return 'dark'; }
}
function applyTheme() {
  document.documentElement.dataset.theme = state.theme === 'light' ? 'light' : 'dark';
}
function persistTheme() {
  try { localStorage.setItem(LS_THEME, state.theme); } catch { /* yoksay */ }
}

let abortController = null;
let elapsedTimer = null;
let draftSaveTimer = null;
let profileSaveTimer = null;

const LS_VOICE_AUTO = 'klinik_rehber_voice_auto_v1';
function loadVoiceAuto() { try { return localStorage.getItem(LS_VOICE_AUTO) !== '0'; } catch { return true; } }
const voice = {
  enabled: false,
  listening: false,
  scope: 'initial',
  finalText: '',
  interimText: '',
  basePatient: null,
  baseFollowup: '',
  autoRun: loadVoiceAuto(),
  error: '',
  silenceTimer: null,
  restartTimer: null,
  recognition: null,
  lastSummary: '',
  engine: '',
  recognizing: false,
  speechActive: false,
  recorder: null,
  recordChunks: [],
  stream: null,
  audioCtx: null,
  sourceNode: null,
  analyser: null,
  meterBuf: null,
  meterStream: null,
  meterDown: 0,
  rmsTimer: null,
  captureTimer: null,
  turnToken: 0,
  hadSpeech: false,
  speechFrames: 0,
  silenceFrames: 0,
  noiseFloor: 0.012,
  speechStartAt: 0,
  turnStartedAt: 0,
  recFailures: 0,
  startFailures: 0
};

// ——— Yardımcılar ————————————————————————————————————————————————

function uid() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID().replace(/-/g, '');
  return 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
}
function $(sel, root = document) { return root.querySelector(sel); }
function $$(sel, root = document) { return [...root.querySelectorAll(sel)]; }

function fmtDateTime(iso) {
  const d = iso ? new Date(iso) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  try { return d.toLocaleString('tr-TR', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch { return d.toLocaleString(); }
}
function fmtRelative(iso) {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return '';
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return 'Dün';
  try { return d.toLocaleDateString('tr-TR', { day: '2-digit', month: 'short' }); } catch { return ''; }
}
function fmtNumber(n) {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return '';
  try { return new Intl.NumberFormat('tr-TR').format(Number(n)); } catch { return String(n); }
}
function debounce(fn, ms) {
  return (...args) => {
    clearTimeout(fn._t);
    fn._t = setTimeout(() => fn(...args), ms);
  };
}
function providerMeta(id) { return state.meta?.providers?.find((p) => p.id === id) || null; }
function providerLabel(id) { return providerMeta(id)?.label || PROVIDER_FALLBACK_LABEL[id] || id || 'AI'; }

function toast(message, type = 'info', ms = 3600) {
  const root = $('#toastRoot');
  if (!root) return;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  const ic = type === 'ok' ? 'check' : type === 'err' ? 'alert' : 'info';
  el.innerHTML = `<span class="toast-icon">${icon(ic)}</span><div>${esc(message)}</div>`;
  root.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateY(6px)';
    el.style.transition = 'opacity .18s, transform .18s';
    setTimeout(() => el.remove(), 220);
  }, ms);
}

async function api(path, opts = {}) {
  const headers = { ...(opts.headers || {}) };
  if (opts.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
  let res;
  try {
    res = await fetch(path, { ...opts, headers });
  } catch {
    throw new Error('Sunucuya ulaşılamadı. Uygulamanın açık olduğundan emin olun.');
  }
  if (!res.ok) {
    let msg = `İstek başarısız (HTTP ${res.status})`;
    try { const j = await res.json(); if (j?.error) msg = j.error; } catch { /* yoksay */ }
    if (res.status === 401 && state.auth?.authRequired && !String(path).startsWith('/api/auth/') && !String(path).startsWith('/api/account')) {
      state.auth.user = null;
      state.cases = [];
      state.caseData = null;
      state.activeEntryIndex = null;
      state.modal = null;
      state.drawer = null;
      state.busy = false;
      state.progress = null;
      state.error = null;
      renderAll();
    }
    throw new Error(msg);
  }
  const ct = res.headers.get('content-type') || '';
  if (ct.includes('application/json')) return res.json();
  return res.text();
}

// ——— Profil ——————————————————————————————————————————————————

function normalizeProfile(p) {
  const raw = p && typeof p === 'object' ? p : {};
  return {
    specialty: SPECIALTIES.some((s) => s.id === raw.specialty) ? raw.specialty : DEFAULT_PROFILE.specialty,
    setting: CARE_SETTINGS.some((s) => s.id === raw.setting) ? raw.setting : DEFAULT_PROFILE.setting,
    roleNote: String(raw.roleNote || '').slice(0, 400)
  };
}
function loadProfile() {
  try { return normalizeProfile(JSON.parse(localStorage.getItem(LS_PROFILE) || 'null') || DEFAULT_PROFILE); } catch { return { ...DEFAULT_PROFILE }; }
}
function persistProfile() { try { localStorage.setItem(LS_PROFILE, JSON.stringify(state.profile)); } catch { /* yoksay */ } }
function currentProfilePayload() { return { specialty: state.profile.specialty, setting: state.profile.setting, roleNote: state.profile.roleNote || '' }; }
function updateProfileDOM() {
  const sp = $('#profileSpecialty'); if (sp) sp.value = state.profile.specialty;
  const st = $('#profileSetting'); if (st) st.value = state.profile.setting;
}

// ——— Üst bar ————————————————————————————————————————————————

function renderTopbar() {
  const el = $('#topbar');
  if (!el) return;
  const cfg = state.config;
  const ready = Boolean(cfg?.configured);
  const dotTitle = ready ? `AI hazır: ${providerLabel(cfg.provider)}${cfg.model ? ' · ' + cfg.model : ''}` : 'AI yapılandırılmadı — yerel güvenlik modu';
  el.innerHTML = `
    <button type="button" class="tb-brand tb-brand-btn" data-action="go-home" title="Ana sayfa" aria-label="Ana sayfaya dön">
      ${BRAND_SVG}
      <span class="tb-name">KlinikRehber</span>
      <span class="status-dot ${ready ? 'ready' : ''}" title="${esc(dotTitle)}" aria-label="${esc(dotTitle)}"></span>
    </button>
    <div class="tb-profile">
      <select id="profileSpecialty" class="select select-compact" title="Uzmanlık / birim" aria-label="Uzmanlık / birim">
        ${SPECIALTIES.map((s) => `<option value="${s.id}" ${s.id === state.profile.specialty ? 'selected' : ''}>${esc(s.label)}</option>`).join('')}
      </select>
      <select id="profileSetting" class="select select-compact" title="Bakım ortamı" aria-label="Bakım ortamı">
        ${CARE_SETTINGS.map((s) => `<option value="${s.id}" ${s.id === state.profile.setting ? 'selected' : ''}>${esc(s.label)}</option>`).join('')}
      </select>
    </div>
    <div class="tb-actions">
      <button type="button" class="btn btn-primary btn-sm" data-action="new-case">${icon('plus')} <span>Yeni hasta</span></button>
      <button type="button" class="btn btn-ghost btn-sm" data-action="open-cases" title="Kayıtlı vakalar">${icon('clipboard')} <span class="btn-label">Vakalar</span> <span class="count-badge" id="caseCountBadge">${state.cases.length}</span></button>
      <button type="button" class="icon-btn voice-top-btn ${voice.enabled ? 'active' : ''}" data-action="voice-toggle" title="${voice.enabled ? 'Sesli mod açık — kapat' : 'Sesli modu başlat (eller serbest)'}" aria-label="Sesli mod" aria-pressed="${voice.enabled ? 'true' : 'false'}">${icon('mic')}</button>
      ${state.auth?.authRequired && state.auth.user ? `<button type="button" class="user-chip" data-action="open-settings" title="${esc(state.auth.user.email)} — Hesap ve ayarlar">${icon('user')} <span class="user-chip-text">${esc(state.auth.user.name || state.auth.user.email)}</span></button><button type="button" class="icon-btn" data-action="logout" title="Çıkış yap" aria-label="Çıkış yap">${icon('logout')}</button>` : ''}
      <button type="button" class="icon-btn" data-action="toggle-theme" title="${state.theme === 'light' ? 'Siyah temaya geç' : 'Beyaz temaya geç'}" aria-label="Tema değiştir">${icon(state.theme === 'light' ? 'moon' : 'sun')}</button>
      <button type="button" class="icon-btn" data-action="open-settings" title="Ayarlar" aria-label="Ayarlar">${icon('sliders')}</button>
    </div>`;
  const cfgReady = ready;
  if (!cfgReady) {
    // durum noktası zaten başlıkta; ek işlem gerekmez
  }
}

function updateCaseCountBadge() {
  const el = $('#caseCountBadge');
  if (el) el.textContent = String(state.cases.length);
}

// ——— Vakalar çekmecesi ————————————————————————————————————

function filteredCases() {
  const q = String(state.caseQuery || '').toLocaleLowerCase('tr-TR').trim();
  if (!q) return state.cases;
  const tokens = q.split(/\s+/).filter(Boolean);
  return state.cases.filter((c) => {
    const prof = c.profile ? describeProfile(normalizeProfile(c.profile)).label : '';
    const hay = `${c.title || ''} ${prof} ${c.patientSummary?.line || ''} ${c.entryCount || ''}`.toLocaleLowerCase('tr-TR');
    return tokens.every((t) => hay.includes(t));
  });
}

function caseRowsHtml(list) {
  const activeId = state.caseData?.id;
  if (!list.length) {
    return state.cases.length
      ? `<div class="drawer-empty">Aramanızla eşleşen vaka bulunamadı.</div>`
      : `<div class="drawer-empty">Henüz kayıtlı vaka yok. Üstteki “Yeni hasta” ile başlayın; her değerlendirme ${state.auth?.authRequired ? 'yalnızca sizin hesabınıza' : 'otomatik olarak'} kaydedilir.</div>`;
  }
  return list.map((c) => {
    const prof = c.profile ? describeProfile(normalizeProfile(c.profile)).specialtyLabel : '';
    const dot = c.acil ? 'acil' : c.aciliyet === 'ivedi' ? 'ivedi' : c.entryCount ? 'planli' : '';
    const meta = [prof, fmtRelative(c.updatedAt), c.entryCount ? `${c.entryCount} değ.` : ''].filter(Boolean).join(' · ');
    return `<div class="case-row ${c.id === activeId ? 'active' : ''}">
      <button type="button" class="case-main" data-action="load-case" data-id="${esc(c.id)}">
        <span class="case-dot ${dot}"></span>
        <span class="case-text"><span class="case-title">${esc(c.title || 'İsimsiz vaka')}</span><span class="case-meta">${esc(meta)}</span></span>
      </button>
      <button type="button" class="icon-btn sm danger" data-action="delete-case" data-id="${esc(c.id)}" title="Vakayı sil" aria-label="Vakayı sil">${icon('trash')}</button>
    </div>`;
  }).join('');
}

function renderCasesDrawer() {
  const el = $('#casesDrawer');
  if (!el) return;
  el.innerHTML = `
    <div class="drawer-head">
      <div><div class="drawer-title">${icon('clipboard')} Vakalar <span class="count-badge">${state.cases.length}</span></div><div class="drawer-sub">${state.auth?.authRequired ? 'Yalnızca sizin hesabınızdaki değerlendirmeler.' : 'Son değerlendirmeler; açmak için tıklayın.'}</div></div>
      <button type="button" class="icon-btn" data-action="close-drawers" aria-label="Kapat">${icon('x')}</button>
    </div>
    <div class="drawer-body">
      ${state.cases.length ? `<input id="caseSearch" class="input case-search" type="search" placeholder="Vaka ara: başlık, yaş, şikayet…" value="${esc(state.caseQuery)}" aria-label="Vaka ara">` : ''}
      <div id="caseListBody">${caseRowsHtml(filteredCases())}</div>
    </div>`;
}

// ——— Kanıt çekmecesi ——————————————————————————————————————

function sourceTypeClass(src) {
  if (src.provider === 'clinician') return 'clinician';
  if (src.provider === 'nice' || src.provider === 'who' || src.provider === 'cdc' || src.provider === 'nhs' || src.provider === 'fda') return 'official';
  if (src.kind === 'guideline') return 'guideline';
  return 'evidence';
}
function providerLinkLabel(src) {
  if (src.provider === 'nice') return 'Kılavuz sayfası';
  if (src.provider === 'who') return 'WHO IRIS';
  if (src.provider === 'cdc') return 'CDC sayfası';
  if (src.provider === 'nhs') return 'NHS sayfası';
  if (src.provider === 'fda') return 'FDA / DailyMed etiketi';
  return 'Kaynağı aç';
}
function sourceLinks(src) {
  const links = src.links || {};
  const labels = { pubmed: 'PubMed', doi: 'DOI', europepmc: 'Europe PMC', pmcid: 'PMC', nice: 'NICE', who: 'WHO IRIS', cdc: 'CDC', fda: 'FDA / DailyMed', nhs: 'NHS UK', source: 'Bağlantı' };
  const seen = new Set();
  const out = [];
  const add = (url, label) => {
    if (!url || !/^https?:\/\//i.test(url) || seen.has(url)) return;
    seen.add(url);
    out.push(`<a class="source-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)} ${icon('external')}</a>`);
  };
  for (const [k, label] of Object.entries(labels)) if (links[k]) add(links[k], label);
  if (src.url) add(src.url, providerLinkLabel(src));
  return out.join('');
}
function renderSourceItem(src, i) {
  const cls = sourceTypeClass(src);
  const metaBits = [];
  if (src.authors) metaBits.push(String(src.authors).slice(0, 100));
  if (src.journal && src.journal !== 'NICE Guidance') metaBits.push(src.journal);
  if (src.guidelineRef) metaBits.push(src.guidelineRef);
  if (src.dateText && !String(src.dateText).includes(String(src.year || ''))) metaBits.push(src.dateText);
  const title = src.url
    ? `<a class="source-title" href="${esc(src.url)}" target="_blank" rel="noopener noreferrer">${esc(src.title || 'Kaynak')}</a>`
    : `<span class="source-title">${esc(src.title || 'Kaynak')}</span>`;
  const citation = src.citationCount !== null && src.citationCount !== undefined
    ? `<span class="source-cite-count">${esc(fmtNumber(src.citationCount))} atıf</span>`
    : src.provider === 'clinician' ? `<span class="source-cite-count" style="color:var(--good)">Klinisyen kaynağı</span>` : '';
  return `<article class="source-item" id="source-${i + 1}" data-provider="${esc(src.provider || '')}" data-rank="${i + 1}">
    <div class="source-rank">${i + 1}</div>
    <div class="source-main">
      <div class="source-top">
        <span class="source-type ${cls}">${esc(src.typeLabel || 'Kaynak')}</span>
        ${src.year ? `<span class="source-year">${esc(String(src.year))}</span>` : ''}
        ${citation}
      </div>
      ${title}
      ${metaBits.length ? `<div class="source-meta">${esc(metaBits.join(' · '))}</div>` : ''}
      <div class="source-links">${sourceLinks(src)}</div>
      ${src.abstract ? `<details class="source-abstract"><summary>Özeti gör</summary><div class="abstract-text">${esc(src.abstract)}</div></details>` : ''}
      ${src.provider === 'clinician' ? `<button type="button" class="source-remove" data-action="remove-custom-source" data-source-id="${esc(src.id || '')}">Bu kaynağı kaldır</button>` : ''}
    </div>
  </article>`;
}

function getDisplayEvidence() {
  if (state.busy && state.liveEvidence) return state.liveEvidence;
  const entries = state.caseData?.entries || [];
  if (!entries.length) return null;
  const idx = state.activeEntryIndex ?? entries.length - 1;
  const entry = entries[idx];
  if (!entry) return null;
  const log = entry.searchLog || {};
  return {
    sources: entry.sources || [],
    queriesUsed: log.queriesUsed || [],
    providers: log.providers || {},
    errors: log.errors || [],
    alternatives: log.alternatives || [],
    uptodate: log.uptodate || [],
    cached: Boolean(log.cached),
    tookMs: log.tookMs || 0
  };
}

function providersHtml(providers = {}) {
  const labels = { pubmed: 'PubMed', europepmc: 'Europe PMC', who: 'WHO IRIS', nice: 'NICE', cdc: 'CDC', fda: 'FDA', nhs: 'NHS' };
  const bits = Object.entries(labels).filter(([k]) => providers[k]).map(([k, label]) => `<span class="provider-pill"><b>${label}</b> ${providers[k]}</span>`);
  return bits.length ? `<div class="provider-line">${bits.join('')}</div>` : '';
}

function customSourcesBlock(c, existingSources) {
  const list = c?.customSources || [];
  if (!list.length) return '';
  const existingTitles = new Set((existingSources || []).filter((s) => s.provider === 'clinician').map((s) => String(s.title || '').toLowerCase()));
  const pending = list.filter((s) => !existingTitles.has(String(s.title || '').toLowerCase()));
  if (!pending.length) return '';
  return `<div class="evidence-block">
    <div class="evidence-block-title">${icon('clipboard')} Sonraki değerlendirme için eklenen kaynaklar</div>
    <div class="source-list">${pending.map((s) => `<article class="source-item" data-provider="clinician">
      <div class="source-rank">+</div>
      <div class="source-main">
        <div class="source-top"><span class="source-type clinician">${esc(s.sourceType || 'Klinisyen kaynağı')}</span>${s.year ? `<span class="source-year">${esc(String(s.year))}</span>` : ''}</div>
        <span class="source-title">${esc(s.title || '')}</span>
        ${s.abstract ? `<div class="source-meta" style="margin-top:4px">${esc(String(s.abstract).slice(0, 170))}${String(s.abstract).length > 170 ? '…' : ''}</div>` : ''}
        <button type="button" class="source-remove" data-action="remove-custom-source" data-source-id="${esc(s.id || '')}">Kaldır</button>
      </div>
    </article>`).join('')}</div>
    <div class="alt-note">Bu kaynaklar bir sonraki değerlendirmede [n] atıfıyla kullanılabilir.</div>
  </div>`;
}

function literatureInfoBlock() {
  const list = state.meta?.literatureSources || [];
  if (!list.length) return '';
  return `<div class="evidence-block">
    <details class="source-abstract"><summary>Hangi kaynaklar kullanılıyor?</summary>
      <div style="display:flex;flex-direction:column;gap:7px;margin-top:8px">${list.map((s) => `<div><div style="font-size:11.3px;font-weight:650;color:var(--text-soft)">${esc(s.label)}</div><div style="font-size:10.5px;color:var(--faint);line-height:1.5">${esc(s.description)}</div></div>`).join('')}</div>
    </details>
  </div>`;
}

function renderEvidenceDrawer() {
  const el = $('#evidenceDrawer');
  if (!el) return;
  const c = state.caseData;
  if (!c) { el.innerHTML = ''; return; }
  const ev = getDisplayEvidence();
  const sources = ev?.sources || [];
  const errors = [...new Set((ev?.errors || []).filter((e) => !/Planlayıcı:.*(JSON|ayrıştırılamadı)/i.test(e)))];
  const searchSec = ev?.tookMs ? `${(ev.tookMs / 1000).toFixed(1)} sn` : '';
  const head = `<div class="drawer-head">
    <div><div class="drawer-title">${icon('book')} Kaynaklar <span class="count-badge">${sources.length}</span></div><div class="drawer-sub">PubMed · Europe PMC · WHO IRIS · NICE · CDC · uzmanlık dernekleri${ev?.cached ? ' · önbellek' : ''}${searchSec ? ` · ${searchSec}` : ''}</div></div>
    <div class="drawer-head-actions">
      <button type="button" class="btn btn-ghost btn-sm" data-action="open-source-modal">${icon('plus')} Kaynak ekle</button>
      <button type="button" class="icon-btn" data-action="close-drawers" aria-label="Kapat">${icon('x')}</button>
    </div>
  </div>`;
  let body = '';
  if (!ev) {
    body += `<div class="evidence-placeholder">${icon('book')}<div>Değerlendirme başladığında taranan kaynaklar, atıf sayıları, özetler ve alternatif başvuru bağlantıları burada listelenir.</div></div>`;
  } else if (!sources.length) {
    body += `<div class="evidence-empty">${errors.length ? 'Bu turda kaynaklara erişilemedi veya uygun kaynak bulunamadı.' : 'Bu turda güvenilir kaynak bulunamadı.'}</div>`;
  } else {
    body += `<div class="source-list">${sources.map(renderSourceItem).join('')}</div>`;
  }
  if (ev?.queriesUsed?.length) {
    body += `<div class="evidence-block" style="margin-top:12px"><div class="evidence-block-title">${icon('search')} Literatür arama sorguları</div><div class="query-list">${ev.queriesUsed.map((q) => `<span class="query-chip">${esc(q)}</span>`).join('')}</div>${providersHtml(ev.providers)}</div>`;
  }
  if (ev?.alternatives?.length) {
    body += `<div class="evidence-block"><div class="evidence-block-title">${icon('external')} Alternatif klinik başvuru kaynakları</div>
      ${ev.alternatives.map((alt) => `<div class="alt-topic"><div class="alt-topic-name">${esc(alt.term)}</div><div class="alt-links">${alt.links.map((l) => `<a class="alt-link" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer" title="${esc(l.note || '')}">${esc(l.label)} ${icon('external')}</a>`).join('')}</div></div>`).join('')}
      <div class="alt-note">UpToDate’e erişim yokken kullanılabilecek ücretsiz/resmi veya yaygın kabul gören kaynaklara götürür; içerikleri otomatik taranmaz. Kendi erişiminizden özet eklemek için “Kaynak ekle”yi kullanın.</div>
    </div>`;
  }
  body += customSourcesBlock(c, sources);
  if (errors.length) {
    body += `<div class="evidence-block"><details class="source-abstract"><summary>Tarama notları (${errors.length})</summary><div class="evidence-error">${errors.map((e) => esc(e)).join('<br>')}</div></details></div>`;
  }
  body += literatureInfoBlock();
  el.innerHTML = `${head}<div class="drawer-body">${body}</div>`;
}

function applyDrawerState() {
  const backdrop = $('#drawerBackdrop');
  const cases = $('#casesDrawer');
  const evidence = $('#evidenceDrawer');
  if (backdrop) backdrop.classList.toggle('show', Boolean(state.drawer));
  if (cases) { cases.classList.toggle('open', state.drawer === 'cases'); cases.setAttribute('aria-hidden', state.drawer === 'cases' ? 'false' : 'true'); }
  if (evidence) { evidence.classList.toggle('open', state.drawer === 'evidence'); evidence.setAttribute('aria-hidden', state.drawer === 'evidence' ? 'false' : 'true'); }
  document.body.classList.toggle('drawer-open', Boolean(state.drawer));
}

function setDrawer(name) {
  state.drawer = name || null;
  if (state.drawer === 'cases') renderCasesDrawer();
  if (state.drawer === 'evidence') renderEvidenceDrawer();
  applyDrawerState();
}

function highlightSource(n) {
  const num = String(n || '').trim();
  if (!num || !state.caseData) return;
  if (state.drawer !== 'evidence') { state.drawer = 'evidence'; applyDrawerState(); renderEvidenceDrawer(); }
  setTimeout(() => {
    const target = document.getElementById(`source-${num}`);
    if (!target) { toast(`Kaynak [${num}] bu değerlendirmede bulunamadı.`, 'info'); return; }
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    $$('.source-item.highlight').forEach((el) => el.classList.remove('highlight'));
    target.classList.add('highlight');
    setTimeout(() => target.classList.remove('highlight'), 2400);
  }, 70);
}

// ——— Karşılama ————————————————————————————————————————————

function renderHome() {
  return `<section class="home">
    <span class="home-eyebrow">${icon('shield')} Hızlı klinik karar desteği</span>
    <h1>Anamnezi yazın; kararı, tetkiki ve tedaviyi saniyeler içinde alın.</h1>
    <p class="home-lead">Kısa ön tanı (en fazla 3), gerekli tetkikler, skor (CURB-65, Glasgow-Blatchford…), net yatış/taburcu kararı ve reçete/tedavi. Güncel kılavuzlara dayalı, <b>[n]</b> atıflı ve gereksiz kalabalık olmadan.</p>
    <div class="samples-head"><h2>Örnek vakalarla dene</h2><span>Karta tıklayın, form hazır gelsin</span></div>
    <div class="samples-grid">
      ${SAMPLES.map((s) => `<button type="button" class="sample-card" data-action="use-sample" data-id="${esc(s.id)}">
        <span class="sample-icon">${icon(s.icon || 'clipboard')}</span>
        <span class="sample-body"><span class="sample-title">${esc(s.label)}</span><span class="sample-badge">${esc(s.badge)}</span><span class="sample-desc">${esc(s.description)}</span></span>
        <span class="sample-arrow">${icon('chevronRight')}</span>
      </button>`).join('')}
    </div>
    <div class="home-note">${icon('alert')}<div>Klinik karar desteğidir; tanı ve tedavi sorumluluğu hekimdedir. <b>Vaka başlığına hasta adı yazabilirsiniz</b> (${state.auth?.authRequired ? 'yalnızca siz görürsünüz' : 'bu bilgisayarda saklanır'}, AI’a gönderilmez); anamnez metnine kimlik bilgisi girmeyin. Acil durumlarda stabilizasyon ve yerel protokoller önceliklidir.</div></div>
  </section>`;
}

// ——— Hasta formu ——————————————————————————————————————————

function isAutoCaseTitle(title) {
  const t = String(title || '').trim().toLocaleLowerCase('tr-TR');
  return !t || t === 'yeni vaka' || t === 'isimsiz vaka';
}
function caseTitleFromForm() {
  const el = document.getElementById('f-caseTitle');
  if (!el) return state.caseData?.title || '';
  return String(el.value || '').trim().slice(0, 140);
}

function renderPatientForm() {
  const p = state.caseData?.patient || emptyPatient();
  const v = p.vitals || EMPTY_VITALS;
  const isFemale = p.sex === 'female';
  const retryBtn = state.lastFailedMode ? `<button type="button" class="btn btn-ghost btn-xs" data-action="retry-analysis">${icon('refresh')} Tekrar dene</button>` : '';
  const err = state.error ? `<div class="form-error" role="alert">${icon('alert')}<div class="err-body"><div>${esc(state.error)}</div>${retryBtn}</div></div>` : '';
  const sexOpts = [['', 'Seçiniz'], ['female', 'Kadın'], ['male', 'Erkek'], ['other', 'Diğer']].map(([val, label]) => `<option value="${val}" ${p.sex === val ? 'selected' : ''}>${label}</option>`).join('');
  const pregOpts = [['bilinmiyor', 'Gebelik?'], ['yok', 'Gebelik yok'], ['var', 'Gebe'], ['emzirme', 'Emziriyor']].map(([val, label]) => `<option value="${val}" ${(p.pregnancy || 'bilinmiyor') === val ? 'selected' : ''}>${label}</option>`).join('');
  const vit = (id, label, wide = false) => `<div class="vf ${wide ? 'wide' : ''}"><label for="${id}">${label}</label><input id="${id}" type="number" step="any" inputmode="decimal" value="${esc(v[id.replace(/^v-/, '')] ?? '')}"></div>`;
  const titleValue = isAutoCaseTitle(state.caseData?.title) ? '' : state.caseData?.title || '';
  return `<form id="caseForm" class="quick-card" novalidate>
    ${err}
    <div class="case-title-field">
      <label for="f-caseTitle">Vaka / hasta adı <span>${state.auth?.authRequired ? 'opsiyonel · yalnızca siz görürsünüz, AI’a gönderilmez' : 'opsiyonel · bu bilgisayarda saklanır, AI’a gönderilmez'}</span></label>
      <input id="f-caseTitle" class="input" type="text" maxlength="140" autocomplete="off" value="${esc(titleValue)}">
    </div>
    <div class="quick-row">
      <div class="qf qf-age"><label for="f-age">Yaş</label><input id="f-age" class="input" type="number" min="0" max="130" inputmode="numeric" value="${esc(p.age)}"></div>
      <div class="qf qf-sex"><label for="f-sex">Cinsiyet</label><select id="f-sex" class="select">${sexOpts}</select></div>
      <div class="qf qf-preg ${isFemale ? '' : 'hidden'}" id="pregnancyField"><label for="f-pregnancy">Gebelik / laktasyon</label><select id="f-pregnancy" class="select">${pregOpts}</select></div>
      ${vit('v-temp', 'Ateş °C')}
      ${vit('v-sbp', 'Sistolik', true)}
      ${vit('v-dbp', 'Diyastolik', true)}
      ${vit('v-hr', 'Nabız')}
      ${vit('v-rr', 'Solunum')}
      ${vit('v-spo2', 'SpO2 %')}
    </div>
    <div class="quick-story-wrap">
      <div class="quick-story-head">
        <label class="quick-story-label" for="f-complaints">Anamnez, muayene, tetkikler</label>
        <button type="button" class="btn btn-ghost btn-sm voice-inline-btn ${voice.enabled ? 'active' : ''}" data-action="voice-toggle" aria-pressed="${voice.enabled ? 'true' : 'false'}" title="Eller serbest sesli modu aç/kapat">${icon('mic')} <span class="voice-btn-label">${voice.enabled ? (voice.listening ? 'Dinleniyor…' : 'Sesli mod açık') : 'Sesle doldur'}</span></button>
      </div>
      <textarea id="f-complaints" class="quick-story" aria-label="Anamnez, muayene, tetkikler">${esc(p.complaints)}</textarea>
    </div>
    <div class="attach-row">
      <label class="btn btn-ghost btn-sm attach-btn" for="initialPhotoInput">${icon('camera')} Tetkik / görüntüleme fotoğrafı ekle</label>
      <input id="initialPhotoInput" class="file-input" type="file" accept="image/*" multiple>
      <span class="attach-hint">İsteğe bağlı · en fazla 4 · yapıştır / sürükle-bırak · otomatik sıkıştırma (EXIF silinir)</span>
    </div>
    <div id="pendingInitialImages" class="pending-images-wrap">${renderPendingImages('initial')}</div>
    <details class="more-fields" ${p.history || p.knownDiagnosis ? 'open' : ''}>
      <summary>Özgeçmiş, ilaçlar, alerjiler, bilinen tanı <span>(opsiyonel)</span></summary>
      <div class="more-grid">
        <div class="field"><label class="field-label" for="f-history">Özgeçmiş, ilaçlar, alerjiler</label><textarea id="f-history" class="textarea" rows="2">${esc(p.history)}</textarea></div>
        <div class="field"><label class="field-label" for="f-known">Bilinen tanı / ön değerlendirme</label><input id="f-known" class="input" type="text" maxlength="2000" value="${esc(p.knownDiagnosis)}"></div>
      </div>
    </details>
    <div class="quick-actions">
      <button type="submit" class="btn btn-primary btn-lg">${icon('sparkles')} Değerlendir</button>
      <span class="kbd-hint">Ctrl+Enter</span>
      <span class="quick-hint">${icon('shield')} Boş bırakılan alanlar normal kabul edilir · Güncel kılavuzlar · [n] atıflı</span>
      <button type="button" class="btn btn-ghost btn-xs" data-action="open-source-modal">${icon('plus')} Kaynak ekle</button>
    </div>
  </form>`;
}

function readPatientForm() {
  const g = (id) => (document.getElementById(id)?.value ?? '').trim();
  const sex = g('f-sex');
  return {
    age: g('f-age'), sex,
    pregnancy: sex === 'female' ? (g('f-pregnancy') || 'bilinmiyor') : '',
    pregnancyWeek: '',
    vitals: { temp: g('v-temp'), sbp: g('v-sbp'), dbp: g('v-dbp'), hr: g('v-hr'), rr: g('v-rr'), spo2: g('v-spo2') },
    complaints: g('f-complaints'), history: g('f-history'), knownDiagnosis: g('f-known'), labs: state.caseData?.patient?.labs || ''
  };
}
function refreshPregnancyFields() {
  const female = $('#f-sex')?.value === 'female';
  $('#pregnancyField')?.classList.toggle('hidden', !female);
}
function renderPendingImages(scope) {
  const list = scope === 'initial' ? state.initialImages || [] : state.pendingImages || [];
  if (!list.length) return '';
  return `<div class="pending-images">${list.map((img, i) => `<div class="pending-img">
    <img src="${esc(img.dataUrl)}" alt="${esc(img.name || 'Fotoğraf')}">
    <button type="button" class="pending-img-remove" data-action="remove-image" data-scope="${scope}" data-index="${i}" aria-label="Fotoğrafı kaldır" title="Kaldır">${icon('x', 'icon-sm')}</button>
  </div>`).join('')}</div>`;
}
function refreshPendingImages(scope) {
  const el = document.getElementById(scope === 'initial' ? 'pendingInitialImages' : 'pendingFollowupImages');
  if (el) el.innerHTML = renderPendingImages(scope);
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result || ''));
    fr.onerror = () => reject(new Error('Dosya okunamadı.'));
    fr.readAsDataURL(file);
  });
}
function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Görsel açılamadı. Desteklenen bir fotoğraf (JPEG/PNG) deneyin.'));
    img.src = src;
  });
}
async function compressImageFile(file) {
  if (!file || !String(file.type || '').startsWith('image/')) throw new Error('Yalnızca fotoğraf eklenebilir.');
  if (file.size > 25 * 1024 * 1024) throw new Error('Fotoğraf 25 MB’tan büyük olamaz.');
  const src = await fileToDataUrl(file);
  const img = await loadImageElement(src);
  const maxEdge = 1800;
  const scale = Math.min(1, maxEdge / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height));
  const w = Math.max(1, Math.round((img.naturalWidth || img.width) * scale));
  const h = Math.max(1, Math.round((img.naturalHeight || img.height) * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Fotoğraf işlenemedi.');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  let dataUrl = canvas.toDataURL('image/jpeg', 0.86);
  if (dataUrl.length > 2_000_000) dataUrl = canvas.toDataURL('image/jpeg', 0.72);
  if (dataUrl.length > 2_400_000) dataUrl = canvas.toDataURL('image/jpeg', 0.6);
  if (dataUrl.length > 2_400_000) throw new Error('Fotoğraf sıkıştırıldıktan sonra hâlâ çok büyük.');
  return {
    name: String(file.name || 'foto.jpg').slice(0, 100),
    mime: 'image/jpeg',
    dataUrl,
    width: w,
    height: h
  };
}
async function addImageFiles(files, scope) {
  const list0 = [...(files || [])];
  if (!list0.length) return;
  const key = scope === 'initial' ? 'initialImages' : 'pendingImages';
  const list = state[key] || (state[key] = []);
  if (list.length >= 4) { toast('En fazla 4 fotoğraf eklenebilir.', 'info'); return; }
  const room = 4 - list.length;
  let added = 0;
  for (const file of list0.slice(0, room)) {
    try {
      list.push(await compressImageFile(file));
      added++;
    } catch (err) {
      toast(err.message || 'Fotoğraf eklenemedi.', 'err', 4200);
    }
  }
  if (list0.length > room) toast('En fazla 4 fotoğraf eklenebilir; fazlası eklenmedi.', 'info', 3600);
  if (added) {
    refreshPendingImages(scope);
    if (scope === 'followup') {
      const lbl = document.querySelector('label[for="followupPhotoInput"]');
      if (lbl) lbl.innerHTML = `${icon('camera')} Fotoğraf ekle (${list.length}/4)`;
    }
    toast(`${added} fotoğraf eklendi.`, 'ok', 1800);
  }
}
async function handleImageSelect(input, scope) {
  const files = [...(input?.files || [])];
  if (input) input.value = '';
  await addImageFiles(files, scope);
}

function currentImageScope() {
  if (!state.caseData || state.busy || state.modal) return null;
  if (state.auth?.authRequired && !state.auth.user) return null;
  return (state.caseData.entries || []).length ? 'followup' : 'initial';
}
function clipboardImageFiles(e) {
  const out = [];
  for (const item of [...(e.clipboardData?.items || [])]) {
    if (item.kind === 'file' && String(item.type || '').startsWith('image/')) {
      const f = item.getAsFile();
      if (f) out.push(f);
    }
  }
  return out;
}
function handlePasteImages(e) {
  const files = clipboardImageFiles(e);
  if (!files.length) return;
  const scope = currentImageScope();
  if (!scope) return;
  e.preventDefault();
  addImageFiles(files, scope).catch((err) => toast(err.message || 'Fotoğraf eklenemedi.', 'err'));
}
function isImageDropZone(target) {
  return Boolean(target?.closest?.('#caseForm, #followupForm, .followup-bar'));
}
function handleDragOverImages(e) {
  if (![...(e.dataTransfer?.types || [])].includes('Files')) return;
  if (!isImageDropZone(e.target)) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = 'copy';
}
function handleDropImages(e) {
  if (![...(e.dataTransfer?.types || [])].includes('Files')) return;
  if (!isImageDropZone(e.target)) return;
  e.preventDefault();
  const scope = currentImageScope();
  const files = [...(e.dataTransfer?.files || [])].filter((f) => String(f.type || '').startsWith('image/'));
  if (!scope || !files.length) { toast('Yalnızca görsel dosyaları bırakabilirsiniz (JPEG/PNG/WebP).', 'info', 3000); return; }
  addImageFiles(files, scope).catch((err) => toast(err.message || 'Fotoğraf eklenemedi.', 'err'));
}

const debouncedDraftSave = debounce(() => { if (state.caseData && !state.busy) saveCaseNow(state.caseData).then(refreshCases).catch(() => {}); }, 700);
const scheduleProfileSave = debounce(() => { if (state.caseData) saveCaseNow(state.caseData).catch(() => {}); }, 700);

// ——— İlerleme ————————————————————————————————————————————

function elapsedSec() { return state.progress?.startedAt ? Math.max(0, Math.round((Date.now() - state.progress.startedAt) / 1000)) : 0; }
function renderProgress() {
  const pr = state.progress || { stage: 'plan', message: 'Hazırlanıyor…', startedAt: Date.now() };
  const idx = pr.stage === 'synthesize' ? 2 : pr.stage === 'literature' ? 1 : 0;
  const srcN = state.liveEvidence?.sources?.length;
  const steps = [
    { label: 'Kısa analiz' },
    { label: srcN !== undefined ? `Kaynaklar (${srcN})` : 'Kaynak taraması' },
    { label: 'Karar & tedavi' }
  ];
  const title = state.pendingMode === 'followup' ? 'Sonuçlar değerlendiriliyor' : 'Değerlendiriliyor';
  return `<section class="progress-card" id="progressCard" aria-live="polite">
    <div class="progress-orb">${icon('pulse', 'icon-lg')}</div>
    <div class="progress-body">
      <div class="progress-title">${title} <span class="progress-time" id="elapsedTimer">${elapsedSec()} sn</span></div>
      <div class="progress-msg" id="progressMsg">${esc(pr.message || 'Çalışıyor…')}</div>
      <div class="progress-steps">${steps.map((s, i) => `<span class="pstep ${i < idx ? 'done' : i === idx ? 'active' : ''}">${esc(s.label)}</span>`).join('')}</div>
    </div>
    <button type="button" class="btn btn-ghost btn-sm" data-action="cancel-analysis">${icon('x')} İptal</button>
  </section>`;
}
function refreshProgressDOM() {
  const el = $('#progressCard');
  if (el) {
    const tmp = document.createElement('div');
    tmp.innerHTML = renderProgress();
    el.replaceWith(tmp.firstElementChild);
  } else if (state.busy) {
    renderContent();
  }
}
function startElapsedTimer() {
  stopElapsedTimer();
  elapsedTimer = setInterval(() => { const t = $('#elapsedTimer'); if (t) t.textContent = `${elapsedSec()} sn`; }, 500);
}
function stopElapsedTimer() { if (elapsedTimer) clearInterval(elapsedTimer); elapsedTimer = null; }

// ——— Sonuç bileşenleri ————————————————————————————————————

function renderDecision(a) {
  const d = a.disposition || {};
  const karar = d.karar || 'Klinik değerlendirme';
  let tone = 'neutral';
  if (a.acil_mudahale) tone = 'critical';
  else if (/taburcu|ayaktan|reçete|recete/i.test(karar)) tone = 'discharge';
  else if (/yüb|yogun|yoğun|yatış|yatis|gözlem|gozlem|sevk|konsült|konsult/i.test(karar)) tone = 'admit';
  const decIcon = tone === 'critical' ? 'alert' : tone === 'discharge' ? 'check' : tone === 'admit' ? 'layers' : 'info';
  const aciliyet = a.aciliyet || 'planli';
  const acChip = { acil: 'chip-red', ivedi: 'chip-amber', planli: 'chip-teal' }[aciliyet] || 'chip-muted';
  const kriterler = (d.kriterler || []).slice(0, 3).filter(Boolean);
  return `<section class="decision tone-${tone}" aria-label="Karar">
    <div class="decision-main">
      <div class="decision-eyebrow">Karar</div>
      <div class="decision-title">${icon(decIcon, 'icon-lg')} ${esc(karar)}</div>
      ${d.gerekce ? `<div class="decision-reason md-content">${renderMarkdown(d.gerekce)}</div>` : ''}
    </div>
    <div class="decision-aside">
      <span class="chip ${acChip}">Aciliyet: ${esc(ACUITY_LABEL[aciliyet] || aciliyet)}</span>
      ${a.acil_mudahale ? `<span class="chip chip-red">Acil müdahale</span>` : ''}
    </div>
    ${kriterler.length ? `<ul class="decision-criteria">${kriterler.map((k) => `<li>${renderInlineSimple(k)}</li>`).join('')}</ul>` : ''}
  </section>`;
}

function renderActionBoard(a) {
  const simdi = (a.simdi_yapilacaklar || a.hemen_adimlar || []).slice(0, 4).filter(Boolean);
  const hazir = (a.hazirda_bekletilecekler || []).slice(0, 3).filter(Boolean);
  const sonra = (a.sonra_yapilacaklar || []).slice(0, 3).filter(Boolean);
  if (!simdi.length && !hazir.length && !sonra.length) return '';
  const col = (cls, iconName, title, sub, items) => `<section class="action-col ${cls}">
    <div class="action-col-head"><span class="action-ico">${icon(iconName)}</span><div><div class="action-col-title">${title}</div><div class="action-col-sub">${sub}</div></div></div>
    <ul class="action-list">${items.map((x) => `<li>${renderInlineSimple(x)}</li>`).join('')}</ul>
  </section>`;
  const cols = [];
  if (simdi.length) cols.push(col('now', 'alert', 'ŞİMDİ', 'Hemen yap', simdi));
  if (hazir.length) cols.push(col('standby', 'bed', 'HAZIRDA BEKLET', 'Yedekte tut', hazir));
  if (sonra.length) cols.push(col('later', 'clock', 'SONRA', 'Sonraki adım', sonra));
  return `<div class="action-board cols-${cols.length}">${cols.join('')}</div>`;
}

function timingClass(zamanlama) {
  const t = String(zamanlama || '').toLocaleLowerCase('tr-TR');
  if (/hemen|acil|stat|immediate|şimdi/.test(t)) return 'urgent';
  if (/24|saat|ivedi|kısa|kisa/.test(t)) return 'soon';
  if (/gerek|opsiyon|konsult|değerlendir|degerlendir/.test(t)) return 'elective';
  return 'routine';
}

function renderKonsultasyonlar(a) {
  const list = (a.konsultasyonlar || a.konsultasyon || []).slice(0, 4).map((k) => {
    if (typeof k === 'string') return { bolum: k, zamanlama: '', neden: '' };
    return { bolum: k.bolum || k.department || k.name || '', zamanlama: k.zamanlama || k.timing || '', neden: k.neden || k.gerekce || k.rationale || '' };
  }).filter((k) => k.bolum);
  if (!list.length) return '';
  return `<section class="consult-block" aria-label="Konsültasyonlar">
    <div class="consult-block-title">${icon('stethoscope')} Konsültasyonlar</div>
    <div class="consult-list">${list.map((k) => {
      const cls = timingClass(k.zamanlama);
      return `<div class="consult-item ${cls}">
        <div class="consult-head"><span class="consult-dept">${esc(k.bolum)}</span>${k.zamanlama ? `<span class="consult-time ${cls}">${esc(k.zamanlama)}</span>` : ''}</div>
        ${k.neden ? `<div class="consult-why">${renderInlineSimple(k.neden)}</div>` : ''}
      </div>`;
    }).join('')}</div>
  </section>`;
}

function renderDikkat(a) {
  const list = (a.dikkat || []).slice(0, 4).filter(Boolean);
  if (!list.length) return '';
  return `<div class="alert-strip ${a.acil_mudahale || a.aciliyet === 'acil' ? 'critical' : ''}" role="note">
    <span class="alert-label">${icon('alert', 'icon-sm')} Dikkat</span>
    <ul>${list.map((x) => `<li>${renderInlineSimple(x)}</li>`).join('')}</ul>
  </div>`;
}

function labValueClass(parametre, deger) {
  const t = `${parametre || ''} ${deger || ''}`;
  if (/kritik/i.test(t)) return 'critical';
  if (/[↑]|yüksek/i.test(t)) return 'high';
  if (/[↓]|düşük/i.test(t)) return 'low';
  if (/pozitif|anormal/i.test(t)) return 'anormal';
  return 'normal';
}

function renderLabYorumlari(a) {
  const list = (a.lab_yorumlari || []).slice(0, 12);
  if (!list.length) return '';
  return `<section class="qcard full">
    <div class="qcard-title teal">${icon('flask')} Tetkik sonuçları yorumu</div>
    <div>${list.map((l) => {
      const cls = labValueClass(l.parametre, l.deger);
      return `<div class="lab-line"><div class="lab-line-main">
        <div class="lab-line-head"><span class="lab-line-name">${esc(l.parametre || 'Değer')}</span>${l.deger ? `<span class="lab-line-val ${cls}">${esc(l.deger)}</span>` : ''}</div>
        ${l.yorum ? `<div class="lab-line-yorum md-content">${renderMarkdown(l.yorum)}</div>` : ''}
        ${l.yonlendirme ? `<div class="lab-line-action"><b>→</b> ${renderInlineSimple(l.yonlendirme)}</div>` : ''}
      </div></div>`;
    }).join('')}</div>
  </section>`;
}

function probKey(v) {
  const t = String(v || '').toLocaleLowerCase('tr-TR');
  if (/yüksek|yuksek|high/.test(t)) return 'high';
  if (/düşük|dusuk|low/.test(t)) return 'low';
  if (/orta|mid|moderate/.test(t)) return 'mid';
  return '';
}

function renderPrediagnoses(a) {
  const items = (a.on_tani || []).slice(0, 3).map((x) => {
    if (typeof x === 'string') return { tani: x, olasilik: '', neden: '' };
    return { tani: x.tani || x.tanı || '', olasilik: x.olasilik || x.olasılık || '', neden: x.neden || x.gerekce || x.gerekçe || '' };
  }).filter((x) => x.tani);
  if (!items.length) return '';
  const list = items.map((d, i) => {
    const pk = probKey(d.olasilik);
    const probLabel = pk === 'high' ? 'Yüksek olasılık' : pk === 'mid' ? 'Orta olasılık' : pk === 'low' ? 'Düşük olasılık' : '';
    return `<div class="dx-item ${i === 0 ? 'top' : ''}">
      <span class="dx-rank">${i + 1}</span>
      <div class="dx-main">
        <div class="dx-head"><span class="dx-name">${esc(d.tani)}</span>${i === 0 ? '<span class="dx-top-badge">EN OLASI</span>' : ''}${probLabel ? `<span class="dx-prob ${pk}">${probLabel}</span>` : ''}</div>
        ${d.neden ? `<div class="dx-reason">${renderInlineSimple(d.neden)}</div>` : ''}
      </div>
    </div>`;
  }).join('');
  return `<div class="dx-wrap"><div class="dx-heading">Ön tanılar <span>olasılığa göre sıralı</span></div><div class="dx-list">${list}</div></div>`;
}

function renderAlternatifSenaryolar(a) {
  const list = (a.alternatif_senaryolar || []).map((x) => {
    if (typeof x === 'string') return { durum: '', dusunce: x };
    return { durum: String(x?.durum || '').trim(), dusunce: String(x?.dusunce || '').trim() };
  }).filter((x) => x.durum || x.dusunce);
  if (!list.length) return '';
  return `<details class="whatif-box">
    <summary class="whatif-summary">${icon('search')} <span>Başka ne düşünebilirdik?</span><span class="whatif-count">${list.length} senaryo</span><span class="whatif-chev">${icon('chevronDown')}</span></summary>
    <div class="whatif-body">
      ${list.map((x) => `<div class="whatif-item">
        ${x.durum ? `<div class="whatif-cond"><span class="whatif-label">Şu olsaydı</span> <span class="md-content">${renderInlineSimple(x.durum)}</span></div>` : ''}
        ${x.dusunce ? `<div class="whatif-then"><span class="whatif-label">Şunu düşünürdük</span> <span class="md-content">${renderInlineSimple(x.dusunce)}</span></div>` : ''}
      </div>`).join('')}
    </div>
  </details>`;
}

function renderSummaryCard(a) {
  const dxHtml = renderPrediagnoses(a);
  const missing = (a.eksik_bilgi || []).slice(0, 3).filter(Boolean);
  return `<section class="qcard">
    <div class="qcard-title blue">${icon('file')} Kısa değerlendirme</div>
    <div class="summary-text md-content">${renderMarkdown(a.ozet || '')}</div>
    ${dxHtml}
    ${renderAlternatifSenaryolar(a)}
    ${missing.length ? `<div class="missing-line"><b>Not:</b> ${missing.map((x) => esc(x)).join(' · ')}</div>` : ''}
  </section>`;
}

const SCORE_PURPOSE = [
  [/curb-?65|crb-?65/i, 'Toplum kökenli pnömonide mortalite riskini tahmin eder; ayaktan tedavi/yatış kararını destekler.'],
  [/qsofa/i, 'Enfeksiyon şüphesinde kötü prognozu hızlı tarar; sepsis tanısı koydurmaz, klinik değerlendirmeyi destekler.'],
  [/şok indeksi|shock index/i, 'Nabız / sistolik TA oranıyla hipoperfüzyon ve şok riskini hızlı tarar; dolaşım değerlendirmesini destekler.'],
  [/glasgow[- ]?blatchford/i, 'Üst GIS kanamasında yatış ve müdahale ihtiyacını tahmin eder; erken endoskopi/yatış kararını destekler.'],
  [/rockall/i, 'Üst GIS kanamasında mortalite ve rekanama riskini tahmin eder.'],
  [/child[- ]?pugh/i, 'Sirozda karaciğer rezervini ve prognozu evrelendirir.'],
  [/meld/i, 'Karaciğer hastalığında kısa dönem mortalite riskini tahmin eder; transplantasyon önceliğini destekler.'],
  [/^heart\b|heart skoru/i, 'Göğüs ağrısında majör kardiyak olay riskini tahmin eder; taburcu/gözlem kararını destekler.'],
  [/wells/i, 'Pulmoner emboli veya DVT olasılığını ön test olarak tahmin eder; D-dimer/görüntüleme kararını destekler.'],
  [/nihss/i, 'Akut inmede nörolojik defisit şiddetini ölçer; tedavi ve prognoz kararını destekler.'],
  [/alvarado/i, 'Apandisit olasılığını tahmin eder; görüntüleme/cerrahi değerlendirmeyi destekler.'],
  [/cha2ds2|chads/i, 'Atriyal fibrillasyonda tromboemboli riskini tahmin eder; antikoagülasyon kararını destekler.'],
  [/has[- ]?bled/i, 'Antikoagülasyon altında kanama riskini tahmin eder; izlem sıklığını destekler.'],
  [/sofa/i, 'Organ disfonksiyonu şiddetini ve sepsis prognozunu değerlendirir.'],
  [/news2/i, 'Vital bulgulardan klinik kötüleşme riskini tarar; erken müdahale eşiğini destekler.'],
  [/centor|mcisaac/i, 'Streptokok farenjiti olasılığını tahmin eder; antibiyotik/test kararını destekler.'],
  [/perc/i, 'Pulmoner embolide ek tetkik gerekmeden düşük riski dışlamaya yardımcı olur.'],
  [/ottawa/i, 'Travmada kırık olasılığını dışlamak için görüntüleme gerekliliğini değerlendirir.'],
  [/canadian ct|kanada bt/i, 'Kafa travmasında BT gerekliliğini değerlendirir.'],
  [/abcd2/i, 'Geçici iskemik atak sonrası inme riskini tahmin eder.'],
  [/timi|grace/i, 'Akut koroner sendromda risk ve tedavi yoğunluğunu belirler.'],
  [/padua|caprini/i, 'Yatan hastada venöz tromboemboli riskini tarar; profilaksi kararını destekler.']
];
function scorePurpose(s) {
  const own = String(s?.amac || '').trim();
  if (own) return own;
  const name = String(s?.ad || '');
  for (const [re, text] of SCORE_PURPOSE) if (re.test(name)) return text;
  return '';
}

function renderScores(a) {
  const list = (a.skorlar || []).slice(0, 4);
  if (!list.length) return '';
  return `<section class="qcard">
    <div class="qcard-title blue">${icon('layers')} Skor / indeks</div>
    ${list.map((s) => {
      const purpose = scorePurpose(s);
      return `<div class="score-row">
      <div class="score-head">${s.ad ? `<span class="score-name">${esc(s.ad)}</span>` : ''}${s.sonuc ? `<span class="score-value">${esc(s.sonuc)}</span>` : ''}${s.dogrulandi ? `<span class="score-verified">${icon('check', 'icon-sm')} Yerel doğrulandı</span>` : ''}</div>
      ${purpose ? `<div class="score-purpose">${icon('info', 'icon-sm')}<span><b>Ne için:</b> ${esc(purpose)}</span></div>` : ''}
      ${s.yorum ? `<div class="score-comment md-content">${renderMarkdown(s.yorum)}</div>` : ''}
      ${(s.eksik_veri || []).length ? `<div class="score-missing"><b>Eksik veri:</b> ${s.eksik_veri.map((x) => esc(x)).join(', ')}</div>` : ''}
    </div>`;
    }).join('')}
  </section>`;
}

function renderTests(a, entry) {
  const list = (a.tetkikler || []).slice(0, 7);
  if (!list.length) return '';
  const title = entry.type === 'followup' ? 'Ek tetkikler' : 'İstenmesi gereken tetkikler';
  return `<section class="qcard">
    <div class="qcard-title">${icon('flask')} ${title}</div>
    ${list.map((t) => `<div class="test-line">
      <span class="prio-dot ${t.oncelik || 'hemen'}"></span>
      <div class="test-line-main"><div class="test-line-name">${esc(t.tetkik)}</div>${t.amac ? `<div class="test-line-sub">${esc(t.amac)}</div>` : ''}</div>
      <span class="prio-label ${t.oncelik || 'hemen'}">${esc(PRIORITY_LABEL[t.oncelik] || t.oncelik || '')}</span>
    </div>`).join('')}
  </section>`;
}

const INTERVENTION_RE = /(primer PCI|perkütan koroner girişim|PCI|fibrinolitik tedavi|fibrinolitik|tromboliz|endoskopik hemostaz|endoskopi|bant ligasyonu|ERCP|MRCP|kardiyoversiyon|defibrilasyon|entübasyon|mekanik ventilasyon|noninvaziv ventilasyon|NIV|CPAP|kateter laboratuvarı|kateter labı|kateter labi|ablasyon|cerrahi|operasyon|drenaj|torasentez|parasentez|lomber ponksiyon|transfüzyon|eritrosit süspansiyonu|trombosit süspansiyonu|kristalloid|sıvı resüsitasyonu|resüsitasyon|hemodiyaliz|diyaliz|TIPS|balon tamponadı|biyopsi|radyoterapi|kemoterapi|immünoterapi|hemostaz|monitörizasyon|gözlem|hastane yatışı|yoğun bakım yatışı)/giu;

/**
 * Tedavi metninde modelin italik yapmayı atladığı girişim/müdahaleleri de turuncu vurgular.
 * Yalnızca düz metin düğümlerinde çalışır; mevcut etiketlerin içine girmez.
 */
function emphasizeInterventions(html) {
  if (!html) return '';
  const parts = String(html).split(/(<[^>]+>)/g);
  let skip = 0;
  return parts.map((part) => {
    if (part.startsWith('<')) {
      if (/^<(em|strong|a|code)\b/i.test(part) || /^<span[^>]*class="[^"]*kw-act/i.test(part)) skip++;
      else if (/^<\/(em|strong|a|code|span)>/i.test(part)) skip = Math.max(0, skip - 1);
      return part;
    }
    if (skip > 0) return part;
    return part.replace(INTERVENTION_RE, '<span class="kw-act">$&</span>');
  }).join('');
}

function renderTreatment(a) {
  const list = (a.tedavi || []).slice(0, 4);
  if (!list.length) {
    if (a._fallback || a._raw) return '';
    return `<section class="qcard"><div class="qcard-title">${icon('heart')} Tedavi / reçete</div><div class="muted-line">Bu değerlendirmede tedavi önerisi üretilmedi.</div></section>`;
  }
  return `<section class="qcard">
    <div class="qcard-title">${icon('heart')} Tedavi / reçete <span class="tx-legend"><span class="lg lg-drug">● İlaç</span><span class="lg lg-act">● Müdahale</span></span></div>
    ${list.map((t) => `<div class="tx-block"><div class="tx-title">${esc(t.baslik || 'Tedavi')}</div><div class="md-content">${emphasizeInterventions(renderMarkdown(t.icerik || ''))}</div></div>`).join('')}
  </section>`;
}

function renderIleriTedaviTakip(a) {
  const list = (a.ileri_tedavi_takip || []).map((x) => {
    if (typeof x === 'string') return { baslik: 'Öneri', aciklama: x, tur: 'oneriler' };
    return { baslik: x?.baslik || OPTION_TYPE_LABEL[x?.tur] || 'Öneri', aciklama: x?.aciklama || '', tur: x?.tur || 'oneriler' };
  }).filter((x) => x.aciklama || x.baslik);
  if (!list.length) return '';
  return `<section class="qcard options-card">
    <div class="qcard-title">${icon('sparkles')} İleri tedavi / takip seçenekleri</div>
    <div class="options-lead">Hekimin klinik kararına açık, koşullu ve esnek öneriler — sabit sınır yok.</div>
    <div class="options-list">
      ${list.map((x) => `<div class="opt-item">
        <div class="opt-head"><span class="opt-chip ${esc(x.tur)}">${esc(OPTION_TYPE_LABEL[x.tur] || 'Öneri')}</span><span class="opt-title">${esc(x.baslik)}</span></div>
        ${x.aciklama ? `<div class="opt-desc md-content">${emphasizeInterventions(renderMarkdown(x.aciklama))}</div>` : ''}
      </div>`).join('')}
    </div>
  </section>`;
}

function renderQuickGrid(a, entry) {
  const left = renderSummaryCard(a) + renderTests(a, entry);
  const right = renderScores(a) + renderTreatment(a) + renderIleriTedaviTakip(a);
  if (!right) return `<div class="quick-grid" style="grid-template-columns:1fr">${left}</div>`;
  return `<div class="quick-grid"><div class="quick-col">${left}</div><div class="quick-col">${right}</div></div>`;
}

function renderInlineSimple(text) {
  return renderMarkdown(String(text || '')).replace(/^<p>|<\/p>$/g, '');
}
function renderPrintRefs(sources) {
  if (!sources?.length) return '';
  return `<div class="print-only print-refs"><h3>Kaynaklar</h3><ol>${sources.map((s) => `<li><b>${esc(s.typeLabel || 'Kaynak')}</b> — ${esc(s.title || '')}${s.org ? ` (${esc(s.org)})` : ''}${s.year ? `, ${esc(String(s.year))}` : ''}${s.journal ? `. ${esc(s.journal)}` : ''}${s.pmid ? ` PMID: ${esc(s.pmid)}` : ''}${s.doi ? ` DOI: ${esc(s.doi)}` : ''}${s.url ? ` ${esc(s.url)}` : ''}</li>`).join('')}</ol></div>`;
}
function disclaimerHtml(meta, assessment) {
  const bits = [];
  if (meta?.fallback) bits.push('Yerel güvenlik modu — AI özeti yok.');
  else if (meta?.providerLabel) bits.push(`${meta.providerLabel}${meta.model ? ' · ' + meta.model : ''}`);
  return `<div class="disclaimer-inline">${icon('shield')}<div>Klinik karar destek önerisidir; tanı, doz ve yatış/taburcu kararı hekimin değerlendirmesine aittir. Dozlar yerel protokolle doğrulanmalıdır.${bits.length ? ' ' + esc(bits.join(' · ')) : ''}</div></div>`;
}

function renderFallbackNote(meta) {
  if (!meta?.fallback) return '';
  const reason = meta.fallbackReason || 'AI sağlayıcısı yapılandırılmadığı için kısa tanı, skor ve reçete üretilmedi.';
  return `<div class="fallback-note">${icon('alert')}<div><b>Yerel güvenlik modu.</b> ${esc(reason)} <button type="button" data-action="open-settings">Ayarlar’dan AI sağlayıcısını yapılandırın</button>.</div></div>`;
}

function renderRatingCard(entry, entryIndex) {
  const sources = Array.isArray(entry.sources) ? entry.sources : [];
  if (!sources.length) return '';
  const saved = entry.rating && Number.isFinite(Number(entry.rating.score)) ? entry.rating : null;
  const score = saved ? Number(saved.score) : 0;
  return `<section class="qcard rating-card" id="ratingCard-${entryIndex}">
    <div class="qcard-title">${icon('star')} Kaynak uygunluğu</div>
    <div class="rating-sub">Bu vakada kullandığım kaynaklar uzmanlığınıza ve bakım ortamına ne kadar uydu? <b>1–10</b> puanlayın; yüksek puanlı kaynak/dernekleri sonraki vakalarda öne alırım, düşük puanlıları geri plana alırım.</div>
    <div class="rating-row" role="group" aria-label="Kaynak uygunluğu puanı 1-10">
      ${Array.from({ length: 10 }, (_, i) => i + 1).map((n) => `<button type="button" class="rating-btn ${score === n ? 'active' : ''}" data-action="rate-sources" data-entry="${entryIndex}" data-score="${n}" aria-pressed="${score === n ? 'true' : 'false'}" title="${n}/10">${n}</button>`).join('')}
    </div>
    ${saved ? `<div class="rating-saved">${icon('check', 'icon-sm')}<span>Puanınız: <b>${score}/10</b>${saved.message ? ` — ${esc(saved.message)}` : ''}</span></div>` : ''}
  </section>`;
}

async function submitRating(entryIndex, score) {
  if (state.ratingBusy || !Number.isInteger(score) || score < 1 || score > 10) return;
  const c = state.caseData;
  const entry = c?.entries?.[entryIndex];
  if (!entry) return;
  state.ratingBusy = true;
  const profile = entry.meta?.profile || {};
  try {
    const sources = (entry.sources || []).slice(0, 12).map((s) => ({ provider: s.provider || '', org: s.org || '', kind: s.kind || '' }));
    const res = await api('/api/feedback', {
      method: 'POST',
      body: JSON.stringify({
        entryId: entry.id,
        score,
        specialty: profile.specialty || '',
        setting: profile.setting || '',
        sources
      })
    });
    entry.rating = {
      score,
      at: new Date().toISOString(),
      message: 'Kaynak tercihleri öğrenildi; sonraki değerlendirmelerde dikkate alınacak.'
    };
    await saveCaseNow(c);
    await refreshCases();
    const y = window.scrollY;
    renderContent();
    requestAnimationFrame(() => window.scrollTo({ top: y, behavior: 'auto' }));
    toast(`Kaynak puanı kaydedildi (${score}/10). Sonraki değerlendirmelerde tercihleriniz dikkate alınacak.`, 'ok', 3200);
  } catch (err) {
    toast(`Puan kaydedilemedi: ${err.message}`, 'err');
  } finally {
    state.ratingBusy = false;
  }
}

function renderAssessment(entry, entryIndex = 0) {
  const a = entry.assessment || {};
  const meta = entry.meta || {};
  if (a._raw) {
    return `<div class="fallback-note">${icon('alert')}<div><b>Yapılandırılmış yanıt alınamadı.</b> ${esc(meta.fallbackReason || 'AI yanıtı JSON olarak ayrıştırılamadı; ham yanıt aşağıda.')}</div></div>
      <section class="qcard full"><div class="qcard-title">${icon('file')} Ham yanıt</div><div class="raw-response">${esc(a.raw_text || '')}</div></section>
      ${renderEntryImages(entry, entryIndex)}
      ${renderRatingCard(entry, entryIndex)}
      ${disclaimerHtml(meta, a)}`;
  }
  return [
    renderDecision(a),
    renderFallbackNote(meta),
    renderActionBoard(a),
    renderKonsultasyonlar(a),
    renderDikkat(a),
    renderEntryImages(entry, entryIndex),
    renderLabYorumlari(a),
    renderQuickGrid(a, entry),
    renderRatingCard(entry, entryIndex),
    renderPrintRefs(entry.sources || []),
    `<div class="entry-footnote">${disclaimerHtml(meta, a)}</div>`
  ].join('');
}

// ——— Sonuç araç çubuğu, takip, giriş başlığı ——————————————

function followupNumber(entries, index) { let n = 0; for (let i = 0; i <= index; i++) if (entries[i].type === 'followup') n++; return n; }
function entryLabel(entries, index) { return entries[index].type === 'followup' ? `Takip ${followupNumber(entries, index)}` : 'İlk değerlendirme'; }

function renderResultToolbar(entries, index) {
  const entry = entries[index];
  const meta = entry.meta || {};
  const tabs = entries.length > 1
    ? `<div class="version-tabs" role="tablist" aria-label="Değerlendirme sürümleri">${entries.map((e, i) => `<button type="button" class="version-tab ${i === index ? 'active' : ''}" role="tab" aria-selected="${i === index}" data-action="select-entry" data-index="${i}" title="${esc(fmtDateTime(e.createdAt))}">${esc(entryLabel(entries, i))}</button>`).join('')}</div>`
    : `<span class="entry-date">${esc(fmtDateTime(entry.createdAt))}</span>`;
  const sourceCount = (entry.sources || []).length;
  return `<div class="result-toolbar">
    <div class="toolbar-left">
      <button type="button" class="btn btn-ghost btn-sm home-btn" data-action="go-home" title="Ana sayfaya dön" aria-label="Ana sayfaya dön">${icon('home')} <span class="btn-label">Ana sayfa</span></button>
      ${tabs}
      ${state.caseData?.title && !isAutoCaseTitle(state.caseData.title) ? `<button type="button" class="chip chip-amber case-title-chip" data-action="open-rename-case" title="Vaka / hasta adını düzenle">${icon('user')} <span>${esc(state.caseData.title)}</span></button>` : ''}
      ${meta.profile?.label ? `<span class="chip chip-blue">${icon('stethoscope')} ${esc(meta.profile.label)}</span>` : ''}
      ${meta.fallback ? `<span class="chip chip-amber">${icon('shield')} Yerel mod</span>` : ''}
    </div>
    <div class="toolbar-right">
      <button type="button" class="btn btn-ghost btn-sm" data-action="open-evidence" title="Kaynakları göster">${icon('book')} <span class="btn-label">Kaynaklar</span> <span class="count-badge">${sourceCount}</span></button>
      <button type="button" class="btn btn-ghost btn-sm" data-action="copy-summary" title="Kısa özeti panoya kopyala">${icon('clipboard')} <span class="btn-label">Kopyala</span></button>
      <button type="button" class="btn btn-ghost btn-sm" data-action="export-md" title="Markdown indir">${icon('download')} <span class="btn-label">MD</span></button>
      <button type="button" class="btn btn-ghost btn-sm" data-action="print-case" title="Yazdır / PDF">${icon('printer')} <span class="btn-label">Yazdır</span></button>
      <button type="button" class="icon-btn sm danger" data-action="delete-case" data-id="${esc(state.caseData.id)}" title="Vakayı sil" aria-label="Vakayı sil">${icon('trash')}</button>
    </div>
  </div>`;
}

function renderLabPreview(text, sex) {
  const val = String(text || '').trim();
  if (!val) return '';
  let res;
  try { res = interpretLabs(val, { sex }); } catch { return ''; }
  if (!res.items.length) return '';
  return res.items.slice(0, 20).map((x) => {
    const cls = x.critical ? 'critical' : x.status === 'high' ? 'high' : x.status === 'low' ? 'low' : x.status === 'anormal' ? 'anormal' : 'normal';
    const mark = x.status === 'high' ? '↑' : x.status === 'low' ? '↓' : x.status === 'anormal' ? '+' : '';
    return `<span class="lab-chip ${cls}" title="${esc(x.yorum || x.refText || '')}">${esc(x.short || x.name)} ${esc(x.displayValue)}${x.unit ? ' ' + esc(x.unit) : ''} ${mark}${x.critical ? ' KRİTİK' : ''}</span>`;
  }).join('');
}

function renderFollowupBar() {
  const sex = state.caseData?.patient?.sex || '';
  const imgCount = (state.pendingImages || []).length;
  return `<form id="followupForm" class="followup-form" novalidate>
    <div class="followup-bar">
      <textarea id="followup-input" rows="1" placeholder="Takip / yeni bilgi…" aria-label="Takip sonucu veya yeni bilgi">${esc(state.followupDraft)}</textarea>
      <button type="submit" class="btn btn-amber btn-sm">${icon('sparkles')} Güncelle</button>
    </div>
    <div class="attach-row">
      <label class="btn btn-ghost btn-sm attach-btn" for="followupPhotoInput">${icon('camera')} Fotoğraf ekle${imgCount ? ` (${imgCount}/4)` : ''}</label>
      <input id="followupPhotoInput" class="file-input" type="file" accept="image/*" multiple>
      <span class="attach-hint">Lab / görüntüleme raporu fotoğrafı · en fazla 4 · yapıştır veya sürükle-bırak</span>
    </div>
    <div id="pendingFollowupImages" class="pending-images-wrap">${renderPendingImages('followup')}</div>
  </form>
  <div class="lab-preview" id="labPreview">${renderLabPreview(state.followupDraft, sex)}</div>`;
}

function renderEntryImages(entry, entryIndex) {
  const imgs = Array.isArray(entry?.images) ? entry.images : [];
  if (!imgs.length) return '';
  return `<section class="qcard entry-images-card">
    <div class="qcard-title">${icon('camera')} Ekli tetkik / görüntüleme fotoğrafları <span class="count-badge">${imgs.length}</span></div>
    <div class="entry-img-grid">
      ${imgs.map((img, i) => `<button type="button" class="entry-img-btn" data-action="open-image" data-entry="${entryIndex}" data-img="${i}" title="Büyütmek için tıklayın" aria-label="Fotoğrafı büyüt">
        <img src="${esc(img.dataUrl)}" alt="${esc(img.name || `Ekli fotoğraf ${i + 1}`)}" loading="lazy">
      </button>`).join('')}
    </div>
  </section>`;
}

// ——— İçerik ——————————————————————————————————————————————

function renderContent() {
  const el = $('#content');
  if (!el) return;
  const c = state.caseData;
  if (!c) { el.innerHTML = renderHome(); return; }
  const entries = c.entries || [];

  if (!entries.length) {
    if (state.busy) { el.innerHTML = renderProgress(); return; }
    el.innerHTML = renderPatientForm();
    return;
  }

  let idx = state.activeEntryIndex;
  if (idx === null || idx === undefined || idx < 0 || idx >= entries.length) idx = entries.length - 1;
  state.activeEntryIndex = idx;
  const entry = entries[idx];

  let html = renderResultToolbar(entries, idx);
  if (state.busy) html += renderProgress();
  if (state.error && !state.busy) {
    const retryBtn = state.lastFailedMode ? `<button type="button" class="btn btn-ghost btn-xs" data-action="retry-analysis">${icon('refresh')} Tekrar dene</button>` : '';
    html += `<div class="form-error" role="alert">${icon('alert')}<div class="err-body"><div>${esc(state.error)}</div>${retryBtn}</div></div>`;
  }
  if (!state.busy) html += renderFollowupBar();
  html += renderAssessment(entry, idx);
  el.innerHTML = html;
}

// ——— Modal ——————————————————————————————————————————————

function renderModal() {
  const root = $('#modalRoot');
  if (!root) return;
  if (!state.modal) { root.innerHTML = ''; return; }
  if (state.modal === 'settings') root.innerHTML = settingsModalHtml();
  else if (state.modal === 'source') root.innerHTML = sourceModalHtml();
  else if (state.modal === 'info') root.innerHTML = infoModalHtml();
  else if (state.modal === 'confirm') root.innerHTML = confirmModalHtml();
  else if (state.modal === 'copy') root.innerHTML = copyModalHtml();
  else if (state.modal === 'deleteAccount') root.innerHTML = deleteAccountModalHtml();
  else if (state.modal === 'image') root.innerHTML = imageModalHtml();
  else if (state.modal === 'renameCase') root.innerHTML = renameCaseModalHtml();
  else if (state.modal === 'voiceFallback') root.innerHTML = voiceFallbackModalHtml();
}
function voiceFallbackModalHtml() {
  const fb = state.voiceFallback || { scope: 'initial', reason: '' };
  const isFollow = fb.scope === 'followup';
  return `<div class="modal-overlay" data-action="modal-backdrop">
    <div class="modal modal-sm" role="dialog" aria-modal="true" aria-labelledby="voiceFallbackTitle">
      <div class="modal-head"><div><div class="modal-title" id="voiceFallbackTitle">${icon('mic')} Sesli yazım</div><div class="modal-sub">${isFollow ? 'Takip bilgisini sesle yazdırın' : 'Hasta bilgilerini sesle yazdırın'}</div></div><button type="button" class="icon-btn" data-action="close-modal" aria-label="Kapat">${icon('x')}</button></div>
      <form id="voiceFallbackForm" novalidate>
        <div class="modal-body">
          <div class="info-box amber">${icon('info')}<div>${esc(fb.reason || 'Bu cihazda canlı mikrofon kullanılamıyor.')}<br><b>iPhone’da:</b> Aşağıdaki kutuya dokunun → klavyenin sağ altındaki <b>mikrofon</b> tuşuna basıp konuşun. Yazılan metin kutuya dolar; <b>Uygula</b>’ya basınca bilgiler ilgili alanlara yerleşir ve değerlendirme başlar.</div></div>
          <div class="field" style="margin-top:12px"><label class="field-label" for="voiceFallbackText">Sesli metin</label><textarea id="voiceFallbackText" class="textarea" rows="5" aria-label="Sesli metin"></textarea></div>
          <div id="voiceFallbackError" class="form-error" hidden style="margin-top:8px"></div>
        </div>
        <div class="modal-foot">
          <button type="button" class="btn btn-ghost" data-action="close-modal">Vazgeç</button>
          <button type="submit" class="btn btn-primary">${icon('sparkles')} Uygula ve ${isFollow ? 'Güncelle' : 'Değerlendir'}</button>
        </div>
      </form>
    </div>
  </div>`;
}
function openVoiceFallback(reason) {
  const scope = state.caseData && (state.caseData.entries || []).length ? 'followup' : 'initial';
  state.voiceFallback = { scope, reason: reason || '' };
  state.modal = 'voiceFallback';
  renderModal();
  setTimeout(() => document.getElementById('voiceFallbackText')?.focus(), 90);
}
function renameCaseModalHtml() {
  return `<div class="modal-overlay" data-action="modal-backdrop">
    <div class="modal modal-sm" role="dialog" aria-modal="true" aria-labelledby="renameTitle">
      <div class="modal-head"><div><div class="modal-title" id="renameTitle">${icon('user')} Vaka / hasta adı</div><div class="modal-sub">${state.auth?.authRequired ? 'Yalnızca siz görürsünüz; AI’a gönderilmez.' : 'Bu bilgisayarda saklanır; AI’a gönderilmez.'}</div></div><button type="button" class="icon-btn" data-action="close-modal" aria-label="Kapat">${icon('x')}</button></div>
      <form id="renameCaseForm" novalidate>
        <div class="modal-body"><div class="field"><label class="field-label" for="rename-case-input">Vaka adı</label><input id="rename-case-input" class="input" maxlength="140" autocomplete="off" placeholder="Ör. Ayşe Yılmaz — boğaz ağrısı" value="${esc(isAutoCaseTitle(state.caseData?.title) ? '' : state.caseData?.title || '')}"></div></div>
        <div class="modal-foot"><button type="button" class="btn btn-ghost" data-action="close-modal">Vazgeç</button><button type="submit" class="btn btn-primary">${icon('check')} Kaydet</button></div>
      </form>
    </div>
  </div>`;
}
async function saveRenameCase(e) {
  e.preventDefault();
  if (!state.caseData) return;
  const title = ($('#rename-case-input')?.value || '').trim().slice(0, 140) || 'Yeni vaka';
  state.caseData.title = title;
  const saved = await saveCaseNow(state.caseData);
  if (!saved) return;
  state.modal = null;
  await refreshCases();
  renderAll();
  toast('Vaka adı güncellendi.', 'ok', 2400);
}
function imageModalHtml() {
  return `<div class="modal-overlay" data-action="modal-backdrop">
    <div class="modal modal-img" role="dialog" aria-modal="true" aria-labelledby="imageTitle">
      <div class="modal-head"><div><div class="modal-title" id="imageTitle">${icon('camera')} Ekli tetkik / görüntüleme fotoğrafı</div></div><button type="button" class="icon-btn" data-action="close-modal" aria-label="Kapat">${icon('x')}</button></div>
      <div class="modal-body"><img class="image-full" src="${esc(state.modalImage)}" alt="Tetkik veya görüntüleme fotoğrafı"></div>
    </div>
  </div>`;
}
function deleteAccountModalHtml() {
  const u = state.auth?.user;
  return `<div class="modal-overlay" data-action="modal-backdrop">
    <div class="modal modal-sm" role="dialog" aria-modal="true" aria-labelledby="deleteAccountTitle">
      <div class="modal-head"><div><div class="modal-title" id="deleteAccountTitle">${icon('trash')} Hesabımı sil</div><div class="modal-sub">${esc(u?.email || '')}</div></div><button type="button" class="icon-btn" data-action="close-modal" aria-label="Kapat">${icon('x')}</button></div>
      <form id="deleteAccountForm" novalidate>
        <div class="modal-body">
          <div class="form-error">${icon('alert')}<div><b>Bu işlem geri alınamaz.</b> Hesabınız, tüm kayıtlı vakalarınız, ayarlarınız ve API anahtarınız kalıcı olarak silinir.</div></div>
          <div class="field"><label class="field-label" for="delete-account-password">Şifrenizi doğrulayın</label><input id="delete-account-password" class="input" type="password" autocomplete="current-password" required></div>
          <div id="deleteAccountError" class="form-error" ${state.deleteAccountError ? '' : 'hidden'} style="margin-top:10px">${icon('alert')}<div>${esc(state.deleteAccountError)}</div></div>
        </div>
        <div class="modal-foot"><button type="button" class="btn btn-ghost" data-action="close-modal">Vazgeç</button><button type="submit" class="btn btn-danger-soft">${icon('trash')} Hesabımı kalıcı olarak sil</button></div>
      </form>
    </div>
  </div>`;
}
function copyModalHtml() {
  return `<div class="modal-overlay" data-action="modal-backdrop">
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="copyTitle">
      <div class="modal-head"><div><div class="modal-title" id="copyTitle">${icon('clipboard')} Kopyalanacak özet</div><div class="modal-sub">Metin seçili gelir; Ctrl+C ile kopyalayıp hasta dosyanıza yapıştırabilirsiniz.</div></div><button type="button" class="icon-btn" data-action="close-modal" aria-label="Kapat">${icon('x')}</button></div>
      <div class="modal-body"><textarea id="copyTextArea" class="textarea" rows="14" readonly>${esc(state.copyText || '')}</textarea></div>
      <div class="modal-foot"><button type="button" class="btn btn-primary" data-action="close-modal">Kapat</button></div>
    </div>
  </div>`;
}
function closeModal() { state.modal = null; state.testState = null; state.confirmCaseId = null; state.deleteAccountError = ''; state.modalImage = ''; state.voiceFallback = null; renderModal(); }
function openSettings() { state.modal = 'settings'; state.testState = null; state.showKey = false; renderModal(); setTimeout(() => $('#set-provider')?.focus(), 40); }
function openInfo() { state.modal = 'info'; renderModal(); }

function apiKeyPlaceholder(providerId) {
  const meta = providerMeta(providerId);
  const sameSaved = state.config?.provider === providerId && state.config?.hasKey;
  if (sameSaved) return 'Kayıtlı anahtar korunuyor — değiştirmek için yeni anahtar yazın';
  if (meta?.autoAuth) return 'Gerekmez — OpenCode Go oturumu kullanılır (isterseniz anahtar girebilirsiniz)';
  if (meta && meta.needsKey === false) return 'Gerekmez (opsiyonel)';
  return 'API anahtarını yapıştırın';
}
function providerHintHtml(meta) {
  if (!meta || !meta.id) return '';
  const bits = [`<div>${esc(meta.hint || '')}</div>`];
  if (meta.keyUrl) bits.push(`<div style="margin-top:4px"><a href="${esc(meta.keyUrl)}" target="_blank" rel="noopener noreferrer">API anahtarı al / yönet ${icon('external', 'icon-sm')}</a></div>`);
  if (meta.autoAuth) bits.push(state.auth?.authRequired
    ? '<div style="margin-top:4px;color:var(--good)">Sunucuda tanımlıysa ek anahtar gerekmez; dilerseniz kendi DeepSeek/OpenCode Go anahtarınızı girebilirsiniz.</div>'
    : '<div style="margin-top:4px;color:var(--good)">OpenCode Go oturumu bu bilgisayarda otomatik algılanır; ek API anahtarı gerekmez.</div>');
  else if (meta.needsKey === false) bits.push('<div style="margin-top:4px;color:var(--good)">Bu sağlayıcı için API anahtarı gerekmez.</div>');
  else if (state.auth?.authRequired) bits.push('<div style="margin-top:4px;color:var(--faint)">Anahtarınız yalnızca bu hesap için şifreli saklanır; tarayıcıya geri gönderilmez.</div>');
  return bits.join('');
}
function testResultHtml() {
  const t = state.testState;
  if (!t) return '';
  if (t.pending) return `<span class="test-result pending">${icon('clock')} Bağlantı test ediliyor…</span>`;
  if (t.ok) return `<span class="test-result ok">${icon('check')} Bağlantı başarılı · ${esc(String(t.latencyMs || 0))} ms · ${esc(t.providerLabel || '')} ${esc(t.model || '')}${t.sample ? ` · “${esc(t.sample)}”` : ''}</span>`;
  return `<span class="test-result err">${icon('alert')} ${esc(t.error || 'Bağlantı başarısız.')}</span>`;
}

function settingsModalHtml() {
  const cfg = state.config || {};
  const providers = state.meta?.providers || [];
  const current = providerMeta(cfg.provider) || {};
  const isPublic = Boolean(state.auth?.authRequired);
  const user = state.auth?.user;
  const isStandalone = Boolean(window.matchMedia?.('(display-mode: standalone)')?.matches || window.navigator.standalone === true);
  return `<div class="modal-overlay" data-action="modal-backdrop">
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="settingsTitle">
      <div class="modal-head">
        <div><div class="modal-title" id="settingsTitle">${icon('sliders')} Ayarlar</div><div class="modal-sub">${isPublic ? 'AI sağlayıcısı ve literatür tercihleri hesabınızda saklanır. API anahtarınız şifreli tutulur, tarayıcıya geri gönderilmez.' : 'AI sağlayıcısı ve literatür taraması tercihleri bu bilgisayarda saklanır. API anahtarı tarayıcıya geri gönderilmez.'}</div></div>
        <button type="button" class="icon-btn" data-action="close-modal" aria-label="Kapat">${icon('x')}</button>
      </div>
      <form id="settingsForm" novalidate>
        <div class="modal-body">
          <div class="settings-section">
            <div class="settings-title">${icon('stethoscope')} Hekim profili</div>
            <div class="settings-grid">
              <div class="field span-2"><label class="field-label" for="set-roleNote">Rol notu (opsiyonel)</label><input id="set-roleNote" class="input" maxlength="400" placeholder="Ör. 3. basamak üniversite hastanesi, endoskopi ünitemiz var" value="${esc(state.profile.roleNote)}"></div>
              <div class="inline-note span-2">Uzmanlık ve bakım ortamını üst çubuktaki seçimlerden değiştirebilirsiniz.</div>
            </div>
          </div>
          <div class="settings-section">
            <div class="settings-title">${icon('sparkles')} Yapay zekâ sağlayıcısı</div>
            <div class="settings-grid">
              <div class="field"><label class="field-label" for="set-provider">Sağlayıcı</label><select id="set-provider" class="select">${providers.map((p) => `<option value="${p.id}" ${p.id === cfg.provider ? 'selected' : ''}>${esc(p.label)}</option>`).join('')}</select></div>
              <div class="field"><label class="field-label" for="set-model">Model</label><input id="set-model" class="input" list="modelList" autocomplete="off" spellcheck="false" value="${esc(cfg.model || current.defaultModel || '')}" placeholder="Model adı"><datalist id="modelList">${(current.models || []).map((m) => `<option value="${esc(m)}"></option>`).join('')}</datalist></div>
              <div class="field span-2"><label class="field-label" for="set-baseUrl">Taban URL ${isPublic ? '<span style="color:var(--faint);font-weight:400">(bu sitede sabit)</span>' : ''}</label><input id="set-baseUrl" class="input" autocomplete="off" spellcheck="false" value="${esc(cfg.baseUrl || current.defaultBaseUrl || '')}" placeholder="https://..." ${isPublic ? 'readonly' : ''}></div>
              <div class="field span-2"><label class="field-label" for="set-apiKey">API anahtarı ${current.needsKey ? '' : '<span style="color:var(--faint);font-weight:400">(opsiyonel)</span>'} ${cfg.hasKey && cfg.provider === current.id ? '<span class="chip chip-teal" style="margin-left:4px">Kayıtlı anahtar var</span>' : ''}</label><div class="key-row"><input id="set-apiKey" class="input" type="${state.showKey ? 'text' : 'password'}" autocomplete="new-password" spellcheck="false" placeholder="${esc(apiKeyPlaceholder(current.id))}"><button type="button" class="icon-btn" data-action="toggle-key" aria-label="Anahtarı göster/gizle" title="Anahtarı göster/gizle">${icon(state.showKey ? 'eyeOff' : 'eye')}</button></div></div>
              <div class="provider-hint span-2" id="providerHint">${providerHintHtml(current)}</div>
            </div>
            <div class="modal-actions-bar">
              <button type="button" class="btn btn-ghost btn-sm" data-action="test-provider">${icon('refresh')} Bağlantıyı test et</button>
              <span id="testResult">${testResultHtml()}</span>
            </div>
            ${cfg.hasKey && cfg.provider === current.id ? `<label class="checkbox-row"><input type="checkbox" id="set-clearKey"> Kayıtlı API anahtarını sil</label>` : ''}
          </div>
          <div class="settings-section">
            <div class="settings-title">${icon('book')} Literatür taraması</div>
            <div class="settings-grid">
              <div class="field"><label class="field-label" for="set-maxSources">En fazla kaynak</label><input id="set-maxSources" class="input" type="number" min="6" max="24" value="${esc(String(cfg.maxSources ?? 14))}"></div>
              <div class="field"><label class="field-label" for="set-recency">Geriye dönük yıl</label><input id="set-recency" class="input" type="number" min="3" max="20" value="${esc(String(cfg.recencyYears ?? 10))}"></div>
              <div class="field span-2"><label class="field-label" for="set-ncbiKey">NCBI API anahtarı <span style="color:var(--faint);font-weight:400">(opsiyonel — PubMed hız limiti)</span></label><input id="set-ncbiKey" class="input" type="password" autocomplete="off" placeholder="${cfg.hasNcbiKey ? 'Kayıtlı anahtar var — değiştirmek için yeni anahtar yazın' : 'Boş bırakabilirsiniz'}"></div>
            </div>
          </div>
          <div class="info-box">${icon('shield')}<div>${isPublic
            ? '<b>Gizlilik:</b> Vakalarınız yalnızca sizin hesabınızda saklanır. Vaka başlığına hasta adı yazabilirsiniz; başlık AI’a gönderilmez. Değerlendirme sırasında anamnez, tetkik metni ve fotoğraflar seçtiğiniz AI sağlayıcısına gönderilir. Anamnez metnine kimlik bilgisi girmeyin.'
            : '<b>Gizlilik:</b> Hasta verisi yalnızca seçtiğiniz AI sağlayıcısına gider (Ollama seçiliyse cihazdan çıkmaz). Vaka başlığına hasta adı yazabilirsiniz; başlık AI’a gönderilmez. DeepSeek High, bu bilgisayardaki OpenCode Go oturumunuzu kullanır; anahtar uygulama dosyasına yazılmaz. Anamnez metnine kimlik bilgisi girmeyin.'}</div></div>
          ${isPublic && user ? `<div class="settings-section">
            <div class="settings-title">${icon('user')} Hesap</div>
            <div class="settings-grid">
              <div class="field span-2"><div class="inline-note"><b>${esc(user.name || 'Hesap')}</b> · ${esc(user.email)}</div></div>
            </div>
            <div class="modal-actions-bar">
              <button type="button" class="btn btn-ghost btn-sm" data-action="logout">${icon('logout')} Çıkış yap</button>
              <button type="button" class="btn btn-danger-soft btn-sm" data-action="open-delete-account">${icon('trash')} Hesabımı sil</button>
            </div>
          </div>` : ''}
          ${window.webkit?.messageHandlers?.klinikNative ? `<div class="modal-actions-bar"><button type="button" class="btn btn-ghost btn-sm" data-action="native-server">${icon('refresh')} Sunucu adresini değiştir (iOS)</button></div>` : ''}
          <div class="settings-section" style="margin-top:18px">
            <div class="settings-title">${icon('info')} Hızlı kullanım</div>
            <div class="inline-note"><b>Kısayollar:</b> <kbd>Ctrl+Enter</kbd> değerlendir/güncelle · <kbd>Alt+N</kbd> yeni hasta · <kbd>Alt+H</kbd> ana sayfa · <kbd>Alt+K</kbd> vakalar · <kbd>Alt+T</kbd> tema · <kbd>Alt+S</kbd> ayarlar · <kbd>Alt+V</kbd> sesli mod · <kbd>Esc</kbd> kapat.<br><b>Fotoğraf:</b> Takip kutusuna veya forma görsel yapıştırabilir (<kbd>Ctrl+V</kbd>) ya da sürükleyip bırakabilirsiniz (en fazla 4).</div>
            ${!isStandalone ? `<div class="inline-note" style="margin-top:6px"><b>Telefona ekle:</b> iPhone Safari → Paylaş → Ana Ekrana Ekle · Android Chrome → menü → Uygulamayı yükle.</div>` : ''}
          </div>
        </div>
        <div class="modal-foot">
          <button type="button" class="btn btn-ghost" data-action="close-modal">Vazgeç</button>
          <button type="submit" class="btn btn-primary">${icon('check')} Kaydet</button>
        </div>
      </form>
    </div>
  </div>`;
}

function fillProviderFields(providerId) {
  const meta = providerMeta(providerId);
  if (!meta) return;
  const model = $('#set-model'); const base = $('#set-baseUrl'); const dl = $('#modelList'); const hint = $('#providerHint');
  if (model) model.value = meta.defaultModel || '';
  if (base) base.value = meta.defaultBaseUrl || '';
  if (dl) dl.innerHTML = (meta.models || []).map((m) => `<option value="${esc(m)}"></option>`).join('');
  if (hint) hint.innerHTML = providerHintHtml(meta);
  const key = $('#set-apiKey');
  if (key) key.placeholder = apiKeyPlaceholder(meta.id);
  const tr = $('#testResult'); if (tr) tr.innerHTML = '';
  state.testState = null;
}

async function saveSettings(e) {
  e.preventDefault();
  const provider = $('#set-provider')?.value;
  const model = ($('#set-model')?.value || '').trim();
  const baseUrl = ($('#set-baseUrl')?.value || '').trim();
  const apiKey = ($('#set-apiKey')?.value || '').trim();
  const clearKey = Boolean($('#set-clearKey')?.checked);
  const maxSources = Number($('#set-maxSources')?.value || 14);
  const recencyYears = Number($('#set-recency')?.value || 10);
  const ncbiKey = ($('#set-ncbiKey')?.value || '').trim();
  const roleNote = ($('#set-roleNote')?.value || '').trim().slice(0, 400);
  const payload = { provider, model, baseUrl, maxSources, recencyYears };
  if (apiKey) payload.apiKey = apiKey;
  if (clearKey) payload.clearKey = true;
  if (ncbiKey) payload.ncbiApiKey = ncbiKey;
  const btn = e.submitter;
  if (btn) { btn.disabled = true; btn.innerHTML = `${icon('clock')} Kaydediliyor…`; }
  try {
    const cfg = await api('/api/config', { method: 'PUT', body: JSON.stringify(payload) });
    state.config = cfg;
    state.profile.roleNote = roleNote;
    persistProfile();
    if (state.caseData) { state.caseData.profile = currentProfilePayload(); await saveCaseNow(state.caseData); }
    state.modal = null;
    state.testState = null;
    renderAll();
    if (cfg.configured) toast('Ayarlar kaydedildi. AI sağlayıcısı hazır.', 'ok');
    else toast('Ayarlar kaydedildi; sağlayıcı henüz hazır değil (anahtar/model kontrol edin).', 'info', 4500);
  } catch (err) {
    if (btn) { btn.disabled = false; btn.innerHTML = `${icon('check')} Kaydet`; }
    toast(`Ayarlar kaydedilemedi: ${err.message}`, 'err');
  }
}

async function testProviderFromForm() {
  const provider = $('#set-provider')?.value;
  const model = ($('#set-model')?.value || '').trim();
  const baseUrl = ($('#set-baseUrl')?.value || '').trim();
  const apiKey = ($('#set-apiKey')?.value || '').trim();
  state.testState = { pending: true };
  const tr = $('#testResult'); if (tr) tr.innerHTML = testResultHtml();
  const btn = $('[data-action="test-provider"]'); if (btn) btn.disabled = true;
  try {
    const payload = { provider, model, baseUrl };
    if (apiKey) payload.apiKey = apiKey;
    const res = await api('/api/test', { method: 'POST', body: JSON.stringify(payload) });
    state.testState = res.ok ? { ok: true, latencyMs: res.latencyMs, providerLabel: res.providerLabel, model: res.model, sample: res.sample } : { ok: false, error: res.error || 'Bağlantı başarısız.' };
  } catch (err) {
    state.testState = { ok: false, error: err.message };
  }
  const btn2 = $('[data-action="test-provider"]'); if (btn2) btn2.disabled = false;
  const tr2 = $('#testResult'); if (tr2) tr2.innerHTML = testResultHtml();
}

function toggleKeyVisibility() {
  state.showKey = !state.showKey;
  const inp = $('#set-apiKey'); if (inp) inp.type = state.showKey ? 'text' : 'password';
  const btn = $('[data-action="toggle-key"]'); if (btn) btn.innerHTML = icon(state.showKey ? 'eyeOff' : 'eye');
}

function openSourceModal() {
  if (!state.caseData) { toast('Önce bir vaka oluşturun.', 'info'); return; }
  state.modal = 'source';
  state.modalSourceType = 'Klinik kılavuz / uzmanlık derneği';
  renderModal();
  setTimeout(() => $('#src-title')?.focus(), 40);
}

function sourceModalHtml() {
  const types = ['Klinik kılavuz / uzmanlık derneği', 'Resmi kurum yayını (WHO, NICE, CDC, FDA)', 'Sistematik derleme / meta-analiz', 'Klinik başvuru (UpToDate, Merck, BMJ Best Practice vb.)', 'Diğer güvenilir kaynak'];
  return `<div class="modal-overlay" data-action="modal-backdrop">
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="sourceTitle">
      <div class="modal-head">
        <div><div class="modal-title" id="sourceTitle">${icon('plus')} Kaynak ekle</div><div class="modal-sub">UpToDate gibi abonelikli kaynaklardan erişiminiz olan özeti veya yerel kılavuzunuzu ekleyin. Bir sonraki değerlendirmede [n] atıfıyla kullanılır.</div></div>
        <button type="button" class="icon-btn" data-action="close-modal" aria-label="Kapat">${icon('x')}</button>
      </div>
      <form id="sourceForm" novalidate>
        <div class="modal-body">
          <div class="source-form">
            <div class="field span-2"><label class="field-label" for="src-title">Başlık <span style="color:var(--amber)">*</span></label><input id="src-title" class="input" maxlength="300" placeholder="Örn. Community-acquired pneumonia: diagnosis and treatment"></div>
            <div class="field"><label class="field-label" for="src-type">Kaynak türü</label><select id="src-type" class="select">${types.map((t) => `<option value="${esc(t)}" ${t === state.modalSourceType ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div>
            <div class="field"><label class="field-label" for="src-org">Kurum / yazar</label><input id="src-org" class="input" maxlength="120" placeholder="Örn. UpToDate, IDSA, WHO"></div>
            <div class="field"><label class="field-label" for="src-year">Yıl / güncelleme</label><input id="src-year" class="input" maxlength="20" placeholder="Örn. 2025"></div>
            <div class="field"><label class="field-label" for="src-url">Bağlantı (opsiyonel)</label><input id="src-url" class="input" maxlength="600" placeholder="https://..."></div>
            <div class="field span-2"><label class="field-label" for="src-abstract">Özet / anahtar öneriler <span style="color:var(--amber)">*</span></label><textarea id="src-abstract" class="textarea" rows="5" maxlength="4000" placeholder="Kaynaktan aldığınız özet, öneri ve eşikleri yapıştırın. Yalnızca erişim hakkınız olan içeriği kullanın."></textarea></div>
          </div>
          <div class="info-box amber" style="margin-top:12px">${icon('info')}<div>Bu kaynak kullanıcı tarafından sağlanır; başlık, kurum/yıl ve özet AI sentezine dahil edilir. Telifli içeriğin tamamını kopyalamayın; yalnızca kendi erişiminizden özet/anahtar öneriler ekleyin. Kaynak listesinde “Klinisyen kaynağı” olarak işaretlenir.</div></div>
        </div>
        <div class="modal-foot"><button type="button" class="btn btn-ghost" data-action="close-modal">Vazgeç</button><button type="submit" class="btn btn-primary">${icon('plus')} Kaynağı ekle</button></div>
      </form>
    </div>
  </div>`;
}

async function saveSource(e) {
  e.preventDefault();
  const title = ($('#src-title')?.value || '').trim();
  const abstract = ($('#src-abstract')?.value || '').trim();
  const sourceType = $('#src-type')?.value || 'Güvenilir kaynak';
  const org = ($('#src-org')?.value || '').trim();
  const year = ($('#src-year')?.value || '').trim();
  const url = ($('#src-url')?.value || '').trim();
  if (!title) { toast('Kaynak başlığı zorunludur.', 'err'); $('#src-title')?.focus(); return; }
  if (abstract.length < 20) { toast('Özet en az 20 karakter olmalıdır.', 'err'); $('#src-abstract')?.focus(); return; }
  if (url && !/^https?:\/\//i.test(url)) { toast('Bağlantı http:// veya https:// ile başlamalıdır.', 'err'); $('#src-url')?.focus(); return; }
  const c = state.caseData;
  if (!c) return;
  if ((c.customSources || []).length >= 8) { toast('En fazla 8 ek kaynak ekleyebilirsiniz.', 'err'); return; }
  c.customSources = Array.isArray(c.customSources) ? c.customSources : [];
  c.customSources.push({ id: uid(), sourceType: sourceType.replace(/\s*\(.*\)\s*$/, '').trim() || 'Klinisyen kaynağı', title: title.slice(0, 300), org: org.slice(0, 80), year: year.slice(0, 20), url, abstract: abstract.slice(0, 4000) });
  await saveCaseNow(c);
  state.modal = null;
  renderAll();
  toast('Kaynak eklendi. Bir sonraki değerlendirmede kullanılacak.', 'ok');
}

async function removeCustomSource(id) {
  const c = state.caseData;
  if (!c || !id) return;
  c.customSources = (c.customSources || []).filter((s) => s.id !== id);
  await saveCaseNow(c);
  renderEvidenceDrawer();
  toast('Ek kaynak kaldırıldı.', 'info');
}

function infoModalHtml() {
  const list = state.meta?.literatureSources || [];
  return `<div class="modal-overlay" data-action="modal-backdrop">
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="infoTitle">
      <div class="modal-head">
        <div><div class="modal-title" id="infoTitle">${icon('book')} Kaynak altyapısı</div><div class="modal-sub">Her değerlendirmede bu güvenilir kaynaklar canlı taranır; ulaşılan her sonuç kaynağı ve yılıyla birlikte gösterilir.</div></div>
        <button type="button" class="icon-btn" data-action="close-modal" aria-label="Kapat">${icon('x')}</button>
      </div>
      <div class="modal-body">
        <div style="display:flex;flex-direction:column;gap:8px">
          ${list.map((s) => `<div style="padding:9px 10px;border-radius:10px;border:1px solid var(--border);background:rgba(8,17,32,.36)"><div style="font-size:12.4px;font-weight:650;color:var(--text);margin-bottom:2px">${esc(s.label)}</div><div style="font-size:11.5px;color:var(--muted);line-height:1.5">${esc(s.description)}</div></div>`).join('')}
        </div>
        <div class="info-box" style="margin-top:12px">${icon('shield')}<div>Kaynaklar yalnızca kamuya açık resmi API’ler ve herkese açık arama sonuçları üzerinden alınır. UpToDate ve telifli tıp kitaplarının tam metni otomatik kopyalanmaz; UpToDate için arama bağlantısı ve “Kaynak ekle” ile kendi erişiminizden özet ekleme desteklenir. Çelişki varsa en güncel resmi kılavuz esas alınır.</div></div>
      </div>
      <div class="modal-foot"><button type="button" class="btn btn-primary" data-action="close-modal">Anladım</button></div>
    </div>
  </div>`;
}

function confirmModalHtml() {
  return `<div class="modal-overlay" data-action="modal-backdrop">
    <div class="modal modal-sm" role="dialog" aria-modal="true" aria-labelledby="confirmTitle">
      <div class="modal-head"><div><div class="modal-title" id="confirmTitle">${icon('trash')} Vakayı sil</div></div><button type="button" class="icon-btn" data-action="close-modal" aria-label="Kapat">${icon('x')}</button></div>
      <div class="modal-body"><div class="confirm-text"><b>${esc(state.confirmCaseTitle || 'Bu vaka')}</b> ve tüm değerlendirmeleri kalıcı olarak silinecek. Bu işlem geri alınamaz.</div></div>
      <div class="modal-foot"><button type="button" class="btn btn-ghost" data-action="close-modal">Vazgeç</button><button type="button" class="btn btn-danger-soft" data-action="confirm-delete-case">${icon('trash')} Evet, sil</button></div>
    </div>
  </div>`;
}

// ——— Vaka işlemleri ————————————————————————————————————


async function saveCaseNow(c = state.caseData) {
  if (!c) return null;
  try {
    c.updatedAt = new Date().toISOString();
    const saved = await api(`/api/cases/${encodeURIComponent(c.id)}`, { method: 'PUT', body: JSON.stringify(c) });
    if (saved?.updatedAt) c.updatedAt = saved.updatedAt;
    return saved;
  } catch (err) {
    toast(`Vaka kaydedilemedi: ${err.message}`, 'err');
    return null;
  }
}

async function refreshCases() {
  try {
    const data = await api('/api/cases');
    state.cases = data.cases || [];
    updateCaseCountBadge();
    renderCasesDrawer();
  } catch { /* liste tazelenemedi */ }
}

function rememberLastCase(id) { try { if (id) localStorage.setItem(LS_LAST_CASE, id); else localStorage.removeItem(LS_LAST_CASE); } catch { /* yoksay */ } }
function setHash(id, push = false) {
  try {
    const target = id ? `#vaka=${encodeURIComponent(id)}` : location.pathname + location.search;
    const current = location.pathname + location.search + location.hash;
    if (push && current !== target) history.pushState({ caseId: id || null }, '', target);
    else history.replaceState({ caseId: id || null }, '', target);
  } catch { /* yoksay */ }
}

function isBlankCase(c) {
  if (!c) return false;
  if ((c.entries || []).length || (c.customSources || []).length) return false;
  const p = c.patient || {};
  return !p.complaints && !p.history && !p.knownDiagnosis && !p.age && !Object.values(p.vitals || {}).some(Boolean);
}

function selectCase(c, push = false) {
  state.caseData = c;
  state.caseData.entries = Array.isArray(c.entries) ? c.entries : [];
  state.caseData.customSources = Array.isArray(c.customSources) ? c.customSources : [];
  state.caseData.patient = { ...emptyPatient(), ...(c.patient || {}), vitals: { ...EMPTY_VITALS, ...(c.patient?.vitals || {}) } };
  state.activeEntryIndex = state.caseData.entries.length ? state.caseData.entries.length - 1 : null;
  state.error = null;
  state.followupDraft = '';
  state.pendingImages = [];
  state.initialImages = [];
  state.liveEvidence = null;
  state.drawer = null;
  rememberLastCase(c.id);
  setHash(c.id, push);
}

function goHome(push = true) {
  const wasHome = !state.caseData;
  if (voice.enabled) stopVoiceMode({ silent: true });
  if (state.busy) {
    try { abortController?.abort(); } catch { /* yoksay */ }
    resetBusyState();
  }
  state.caseData = null;
  state.activeEntryIndex = null;
  state.error = null;
  state.followupDraft = '';
  state.pendingImages = [];
  state.initialImages = [];
  state.liveEvidence = null;
  state.pendingMode = null;
  state.pendingFollowup = '';
  state.lastFailedMode = null;
  state.drawer = null;
  state.modal = null;
  state.modalImage = '';
  state.copyText = '';
  rememberLastCase(null);
  setHash(null, push && !wasHome);
  applyDrawerState();
  renderAll();
  window.scrollTo({ top: 0, behavior: 'auto' });
}

let historySyncBusy = false;
async function syncFromLocation() {
  if (state.auth?.authRequired && !state.auth.user) return;
  if (historySyncBusy) return;
  const m = location.hash.match(/^#vaka=([a-zA-Z0-9_-]+)$/);
  if (m) {
    if (m[1] === state.caseData?.id) return;
    historySyncBusy = true;
    try { await loadCase(m[1], false); } finally { historySyncBusy = false; }
  } else if (state.caseData) {
    goHome(false);
  }
}

async function startNewCase() {
  if (state.busy) { toast('Devam eden değerlendirme var; önce iptal edin veya tamamlanmasını bekleyin.', 'info'); return; }
  if (state.caseData && isBlankCase(state.caseData)) {
    state.drawer = null; applyDrawerState(); renderAll();
    setTimeout(() => $('#f-complaints')?.focus(), 50);
    return;
  }
  const now = new Date().toISOString();
  const c = { id: uid(), title: 'Yeni vaka', createdAt: now, updatedAt: now, profile: currentProfilePayload(), patient: emptyPatient(), entries: [], customSources: [] };
  const saved = await saveCaseNow(c);
  state.caseData = saved || c;
  state.caseData.entries = [];
  state.caseData.customSources = [];
  state.activeEntryIndex = null;
  state.error = null;
  state.followupDraft = '';
  state.pendingImages = [];
  state.initialImages = [];
  state.liveEvidence = null;
  state.drawer = null;
  rememberLastCase(c.id);
  setHash(c.id, true);
  await refreshCases();
  renderAll();
  window.scrollTo({ top: 0, behavior: 'auto' });
  if (voice.enabled) resumeVoiceAfterBusy(450);
  if (window.innerWidth > 760) setTimeout(() => $('#f-complaints')?.focus(), 50);
}

async function loadCase(id, push = false) {
  if (state.busy) { if (abortController) abortController.abort(); resetBusyState(); }
  try {
    const c = await api(`/api/cases/${encodeURIComponent(id)}`);
    selectCase(c, push);
    renderAll();
    window.scrollTo({ top: 0, behavior: 'auto' });
    if (voice.enabled) resumeVoiceAfterBusy(450);
  } catch (err) {
    toast(`Vaka açılamadı: ${err.message}`, 'err');
    await refreshCases();
  }
}

async function useSample(sampleId) {
  const sample = SAMPLES.find((s) => s.id === sampleId);
  if (!sample) return;
  if (state.busy) { if (abortController) abortController.abort(); resetBusyState(); }
  state.profile = normalizeProfile(sample.profile);
  persistProfile();
  const now = new Date().toISOString();
  const c = { id: uid(), title: 'Yeni vaka', createdAt: now, updatedAt: now, profile: currentProfilePayload(), patient: { ...emptyPatient(), ...JSON.parse(JSON.stringify(sample.patient)) }, entries: [], customSources: [] };
  const saved = await saveCaseNow(c);
  state.caseData = saved || c;
  state.caseData.entries = [];
  state.caseData.customSources = [];
  state.activeEntryIndex = null;
  state.error = null;
  state.followupDraft = '';
  state.pendingImages = [];
  state.initialImages = [];
  state.drawer = null;
  rememberLastCase(c.id);
  setHash(c.id, true);
  await refreshCases();
  renderTopbar();
  updateProfileDOM();
  renderAll();
  window.scrollTo({ top: 0, behavior: 'auto' });
  if (voice.enabled) resumeVoiceAfterBusy(450);
  toast('Örnek vaka yüklendi. “Değerlendir”e basın.', 'info', 3200);
}

function openConfirmDelete(id) {
  const c = state.cases.find((x) => x.id === id) || (state.caseData?.id === id ? state.caseData : null);
  state.modal = 'confirm';
  state.confirmCaseId = id;
  state.confirmCaseTitle = c?.title || 'Bu vaka';
  renderModal();
}

async function confirmDeleteCase() {
  const id = state.confirmCaseId;
  if (!id) return;
  closeModal();
  try {
    await api(`/api/cases/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (state.caseData?.id === id) {
      state.caseData = null; state.activeEntryIndex = null; state.followupDraft = ''; state.error = null;
      rememberLastCase(null); setHash(null);
    }
    if (state.drawer === 'evidence') state.drawer = null;
    await refreshCases();
    renderAll();
    toast('Vaka silindi.', 'ok');
  } catch (err) {
    toast(`Vaka silinemedi: ${err.message}`, 'err');
  }
}

// ——— SSE / analiz ——————————————————————————————————————

async function readSse(body, onEvent) {
  const reader = body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  const processBlock = (block) => {
    if (!block.trim()) return;
    let event = 'message';
    const dataLines = [];
    for (const rawLine of block.split('\n')) {
      const line = rawLine.replace(/\r$/, '');
      if (!line || line.startsWith(':')) continue;
      if (line.startsWith('event:')) event = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trimStart());
    }
    if (!dataLines.length) return;
    let data = null;
    try { data = JSON.parse(dataLines.join('\n')); } catch { data = { raw: dataLines.join('\n') }; }
    onEvent(event, data);
  };
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let sep;
    while ((sep = buffer.indexOf('\n\n')) >= 0) {
      processBlock(buffer.slice(0, sep));
      buffer = buffer.slice(sep + 2);
    }
  }
  buffer += decoder.decode();
  if (buffer.trim()) processBlock(buffer);
}

function resetBusyState() {
  state.busy = false;
  state.progress = null;
  state.liveEvidence = null;
  abortController = null;
  stopElapsedTimer();
}

async function startAnalysis(mode) {
  if (state.busy) return;
  const c = state.caseData;
  if (!c) return;
  state.lastFailedMode = null;
  let payload;
  let pendingText = '';
  if (mode === 'initial') {
    const patient = readPatientForm();
    c.patient = patient;
    c.title = caseTitleFromForm() || 'Yeni vaka';
    if (!patient.complaints) {
      state.error = 'Ana yakınma / anamnez alanını doldurun.';
      renderContent();
      setTimeout(() => $('#f-complaints')?.focus(), 40);
      return;
    }
    c.profile = currentProfilePayload();
    state.error = null;
    await saveCaseNow(c);
    payload = { mode: 'initial', profile: currentProfilePayload(), patient, previousFollowups: [], followupText: '', previousAssessment: null, customSources: c.customSources || [], images: state.initialImages || [] };
  } else {
    const ta = $('#followup-input');
    const text = (ta ? ta.value : state.followupDraft || '').trim();
    const images = state.pendingImages || [];
    if (!text && !images.length) { toast('Tetkik sonucu, fotoğraf veya yeni bilgi girin.', 'err'); ta?.focus(); return; }
    const entries = c.entries || [];
    const previousFollowups = entries.filter((e) => e.type === 'followup').map((e) => e.inputText || '').filter(Boolean);
    const lastAssessment = entries.length ? entries[entries.length - 1].assessment : null;
    payload = { mode: 'followup', profile: currentProfilePayload(), patient: c.patient, previousFollowups, followupText: text, previousAssessment: lastAssessment, customSources: c.customSources || [], images };
    pendingText = text;
    state.followupDraft = text;
  }

  if (voice.enabled) pauseVoiceForBusy();
  state.busy = true;
  state.error = null;
  state.liveEvidence = null;
  state.pendingMode = mode;
  state.pendingFollowup = pendingText;
  state.progress = { stage: 'plan', message: mode === 'followup' ? 'Yeni sonuçlar değerlendiriliyor…' : 'Anamnez değerlendiriliyor…', startedAt: Date.now() };
  abortController = new AbortController();
  renderContent();
  renderVoiceUI();
  if (state.drawer === 'evidence') renderEvidenceDrawer();
  startElapsedTimer();

  try {
    let res;
    try {
      res = await fetch('/api/analyze', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), signal: abortController.signal });
    } catch (err) {
      if (err.name === 'AbortError') return;
      throw new Error('Sunucuya ulaşılamadı. Uygulamanın açık olduğundan emin olun.');
    }
    if (!res.ok || !res.body) {
      let msg = `Değerlendirme başlatılamadı (HTTP ${res.status})`;
      try { const t = await res.text(); const j = JSON.parse(t); if (j.error) msg = j.error; } catch { /* yoksay */ }
      throw new Error(msg);
    }
    let gotTerminal = false;
    await readSse(res.body, (event, data) => {
      if (event === 'status') {
        if (state.progress) { state.progress.stage = data.stage || state.progress.stage; state.progress.message = data.message || state.progress.message; refreshProgressDOM(); }
      } else if (event === 'sources') {
        state.liveEvidence = { sources: data.sources || [], queriesUsed: data.queriesUsed || [], providers: data.providers || {}, errors: data.errors || [], cached: Boolean(data.cached), tookMs: data.tookMs || 0, uptodate: data.uptodate || [], alternatives: data.alternatives || [] };
        if (state.drawer === 'evidence') renderEvidenceDrawer();
        refreshProgressDOM();
      } else if (event === 'result') {
        gotTerminal = true;
        handleResult(data, mode, payload);
      } else if (event === 'error') {
        gotTerminal = true;
        finishError(data.message || 'Değerlendirme sırasında hata oluştu.');
      }
    });
    if (!gotTerminal && state.busy) finishError('Bağlantı beklenmedik şekilde sonlandı. Lütfen tekrar deneyin.');
  } catch (err) {
    if (err.name === 'AbortError') return;
    if (state.busy) finishError(err.message || 'Değerlendirme sırasında hata oluştu.');
  }
}

async function handleResult(data, mode, payload) {
  const c = state.caseData;
  if (!c) { resetBusyState(); renderAll(); return; }
  const assessment = data.assessment || {};
  const meta = data.meta || {};
  const images = Array.isArray(payload.images) ? payload.images : [];
  const entry = { id: uid(), type: mode, createdAt: new Date().toISOString(), inputText: mode === 'followup' ? (payload.followupText || '') : '', images, assessment, sources: data.sources || [], searchLog: data.searchLog || {}, meta };
  c.entries = Array.isArray(c.entries) ? c.entries : [];
  c.entries.push(entry);
  state.activeEntryIndex = c.entries.length - 1;
  c.profile = currentProfilePayload();
  c.updatedAt = new Date().toISOString();
  if (isAutoCaseTitle(c.title)) c.title = data.plan?.case_title || c.title || 'Yeni vaka';
  state.followupDraft = '';
  state.pendingImages = [];
  state.initialImages = [];
  state.liveEvidence = null;
  state.pendingMode = null;
  state.pendingFollowup = '';
  state.lastFailedMode = null;
  resetBusyState();
  state.error = null;
  await saveCaseNow(c);
  await refreshCases();
  renderAll();
  if (voice.enabled) resumeVoiceAfterBusy(750); else renderVoiceUI();
  if (meta.rawResponse) toast('Yanıt JSON olarak alınamadı; ham yanıt gösteriliyor.', 'err', 5000);
  else if (meta.fallback) toast('Yerel güvenlik modu ile değerlendirildi.', 'info', 4000);
  else if (assessment.acil_mudahale) toast('Değerlendirme hazır — acil müdahale uyarısı var.', 'ok', 3000);
  else toast(`Değerlendirme hazır: ${assessment.disposition?.karar || 'plan hazır'}`, 'ok', 2800);
  window.scrollTo({ top: 0, behavior: 'auto' });
  const content = $('#content'); if (content) content.focus({ preventScroll: true });
}

function finishError(message) {
  const mode = state.pendingMode;
  const pending = state.pendingFollowup;
  resetBusyState();
  state.pendingMode = null;
  state.pendingFollowup = '';
  state.error = message;
  state.lastFailedMode = mode || 'initial';
  if (mode === 'followup') state.followupDraft = pending || state.followupDraft;
  renderAll();
  if (voice.enabled) resumeVoiceAfterBusy(900); else renderVoiceUI();
  toast(message, 'err', 5200);
}

function cancelAnalysis() {
  if (!state.busy) return;
  const mode = state.pendingMode;
  const pending = state.pendingFollowup;
  if (abortController) abortController.abort();
  resetBusyState();
  state.pendingMode = null;
  state.pendingFollowup = '';
  state.error = 'Değerlendirme iptal edildi.';
  state.lastFailedMode = mode || 'initial';
  if (mode === 'followup') state.followupDraft = pending || state.followupDraft;
  renderAll();
  if (voice.enabled) stopVoiceMode({ silent: true });
  toast('Değerlendirme iptal edildi.', 'info');
}

// ——— Dışa aktarma / yazdırma ————————————————————————————

function buildMarkdown(c, entry) {
  const a = entry.assessment || {};
  const meta = entry.meta || {};
  const out = [];
  out.push(`# ${c.title || 'Vaka değerlendirmesi'}`, '');
  out.push(`- **Değerlendirme:** ${entryLabel(c.entries, c.entries.indexOf(entry))} — ${fmtDateTime(entry.createdAt)}`);
  out.push(`- **Hekim profili:** ${meta.profile?.label || ''}`);
  if (meta.fallback) out.push('- **Mod:** Yerel güvenlik modu (AI özeti yok)');
  else if (meta.providerLabel) out.push(`- **Model:** ${meta.providerLabel}${meta.model ? ' · ' + meta.model : ''}`);
  out.push('', '## Hasta');
  const p = c.patient || {};
  if (p.age || p.sex) out.push(`- ${[p.age ? p.age + ' yaş' : '', p.sex === 'female' ? (p.pregnancy ? `Kadın (${p.pregnancy})` : 'Kadın') : p.sex === 'male' ? 'Erkek' : ''].filter(Boolean).join(', ')}`);
  const v = p.vitals || {};
  const vb = [];
  if (v.temp) vb.push(`Ateş ${v.temp}°C`); if (v.sbp || v.dbp) vb.push(`TA ${v.sbp || '?'}/${v.dbp || '?'}`); if (v.hr) vb.push(`NA ${v.hr}/dk`); if (v.rr) vb.push(`SS ${v.rr}/dk`); if (v.spo2) vb.push(`SpO2 %${v.spo2}`);
  if (vb.length) out.push(`- Vitaller: ${vb.join(', ')}`);
  if (p.complaints) out.push(`- Anamnez: ${p.complaints}`);
  if (p.history) out.push(`- Özgeçmiş/ilaç/alerji: ${p.history}`);
  if (p.knownDiagnosis) out.push(`- Bilinen tanı: ${p.knownDiagnosis}`);
  if (Array.isArray(entry.images) && entry.images.length) out.push(`- Ekli tetkik/görüntüleme fotoğrafı: ${entry.images.length} adet (uygulamada görüntülenebilir)`);
  out.push('', '## Karar');
  const ifnot = a.acil_mudahale ? ', acil müdahale' : '';
  out.push(`- **${a.disposition?.karar || 'Değerlendirme'}** (${ACUITY_LABEL[a.aciliyet] || a.aciliyet || ''}${ifnot})`);
  if (a.disposition?.gerekce) out.push(`- Gerekçe: ${stripMarkdown(a.disposition.gerekce)}`);
  (a.disposition?.kriterler || []).forEach((k) => out.push(`- Kriter: ${stripMarkdown(k)}`));
  if (a.ozet) out.push('\n## Kısa değerlendirme\n', stripMarkdown(a.ozet));
  if (a.on_tani?.length) {
    out.push('\n**Ön tanılar (olasılığa göre):**');
    a.on_tani.forEach((x, i) => {
      if (typeof x === 'string') out.push(`${i + 1}. ${x}`);
      else out.push(`${i + 1}. **${x.tani || ''}**${x.olasilik ? ` (${x.olasilik} olasılık)` : ''}${x.neden ? ` — ${stripMarkdown(x.neden)}` : ''}`);
    });
  }
  if (a.alternatif_senaryolar?.length) {
    out.push('\n**Başka ne düşünebilirdik?**');
    a.alternatif_senaryolar.forEach((x) => {
      if (typeof x === 'string') out.push(`- ${stripMarkdown(x)}`);
      else out.push(`- ${x.durum ? `Şu olsaydı: ${stripMarkdown(x.durum)} → ` : ''}${x.dusunce ? `Şunu düşünürdük: ${stripMarkdown(x.dusunce)}` : ''}`);
    });
  }
  const simdiList = a.simdi_yapilacaklar?.length ? a.simdi_yapilacaklar : (a.hemen_adimlar || []);
  if (simdiList.length) out.push('\n## Şimdi yapılacaklar\n', ...simdiList.map((x) => `- ${stripMarkdown(x)}`));
  if (a.hazirda_bekletilecekler?.length) out.push('\n## Hazırda bekletilecekler\n', ...a.hazirda_bekletilecekler.map((x) => `- ${stripMarkdown(x)}`));
  if (a.sonra_yapilacaklar?.length) out.push('\n## Sonra yapılacaklar\n', ...a.sonra_yapilacaklar.map((x) => `- ${stripMarkdown(x)}`));
  if (a.konsultasyonlar?.length) {
    out.push('\n## Konsültasyonlar');
    a.konsultasyonlar.forEach((k) => {
      if (typeof k === 'string') out.push(`- ${k}`);
      else out.push(`- **${k.bolum || ''}**${k.zamanlama ? ` (${k.zamanlama})` : ''}${k.neden ? ` — ${stripMarkdown(k.neden)}` : ''}`);
    });
  }
  if (a.eksik_bilgi?.length) out.push(`\n**Not:** ${a.eksik_bilgi.join(' · ')}`);
  if (a.skorlar?.length) {
    out.push('\n## Skor / indeks');
    a.skorlar.forEach((s) => {
      const purpose = scorePurpose(s);
      out.push(`- **${s.ad || 'Skor'}:** ${s.sonuc || ''}${purpose ? ` — _Ne için:_ ${purpose}` : ''} — ${stripMarkdown(s.yorum || '')}${s.eksik_veri?.length ? ` (eksik: ${s.eksik_veri.join(', ')})` : ''}`);
    });
  }
  if (a.tetkikler?.length) {
    out.push('\n## Tetkikler');
    a.tetkikler.forEach((t) => out.push(`- [${PRIORITY_LABEL[t.oncelik] || t.oncelik}] **${t.tetkik}** — ${stripMarkdown(t.amac || '')}`));
  }
  if (a.tedavi?.length) {
    out.push('\n## Tedavi / reçete');
    a.tedavi.forEach((t) => out.push(`### ${t.baslik || 'Tedavi'}\n${stripMarkdown(t.icerik || '')}\n`));
  }
  if (a.ileri_tedavi_takip?.length) {
    out.push('\n## İleri tedavi / takip seçenekleri');
    a.ileri_tedavi_takip.forEach((x) => {
      if (typeof x === 'string') out.push(`- ${stripMarkdown(x)}`);
      else out.push(`- **${x.baslik || 'Öneri'}**${x.tur ? ` [${OPTION_TYPE_LABEL[x.tur] || 'Öneri'}]` : ''}: ${stripMarkdown(x.aciklama || '')}`);
    });
  }
  if (a.lab_yorumlari?.length) {
    out.push('\n## Tetkik sonuçları yorumu');
    a.lab_yorumlari.forEach((l) => out.push(`- **${l.parametre}:** ${l.deger} — ${stripMarkdown(l.yorum || '')}${l.yonlendirme ? ` → ${stripMarkdown(l.yonlendirme)}` : ''}`));
  }
  if (a.dikkat?.length) {
    out.push('\n## Dikkat');
    a.dikkat.forEach((x) => out.push(`- ${stripMarkdown(x)}`));
  }
  if (a._raw && a.raw_text) out.push('\n## Ham yanıt\n', a.raw_text);
  if (entry.sources?.length) {
    out.push('\n## Kaynaklar');
    entry.sources.forEach((s, i) => out.push(`${i + 1}. **${s.typeLabel || 'Kaynak'}** — ${s.title || ''}${s.org ? ` (${s.org})` : ''}${s.year ? `, ${s.year}` : ''}${s.journal ? `. ${s.journal}` : ''}${s.pmid ? ` PMID: ${s.pmid}` : ''}${s.doi ? ` DOI: ${s.doi}` : ''}${s.url ? ` ${s.url}` : ''}`));
  }
  out.push('\n---\n\n> Klinik karar desteği; tanı, doz ve yatış/taburcu kararı hekimin değerlendirmesine aittir.');
  return out.join('\n');
}

function buildQuickSummary(c, entry) {
  const a = entry.assessment || {};
  const lines = [];
  const dx = (a.on_tani || []).slice(0, 3).map((x, i) => (typeof x === 'string' ? `${i + 1}) ${x}` : `${i + 1}) ${x.tani}${x.olasilik ? ` (${x.olasilik})` : ''}`)).join(' · ');
  lines.push(`${c.title || 'Vaka'} — ${a.disposition?.karar || 'Değerlendirme'}`);
  if (a.ozet) lines.push(stripMarkdown(a.ozet));
  if (dx) lines.push(`Ön tanı: ${dx}`);
  if (a.skorlar?.length) lines.push(`Skor: ${a.skorlar.map((s) => { const purpose = scorePurpose(s); return `${s.ad || 'Skor'} ${s.sonuc || ''}${purpose ? ` (${purpose})` : ''} ${stripMarkdown(s.yorum || '')}`.trim(); }).join(' | ')}`);
  if (a.alternatif_senaryolar?.length) lines.push(`Başka ne düşünebilirdik:\n${a.alternatif_senaryolar.map((x) => typeof x === 'string' ? `- ${stripMarkdown(x)}` : `- ${x.durum ? `Şu olsaydı: ${stripMarkdown(x.durum)} → ` : ''}${stripMarkdown(x.dusunce || '')}`).join('\n')}`);
  if (a.simdi_yapilacaklar?.length) lines.push(`ŞİMDİ:\n${a.simdi_yapilacaklar.map((x) => `- ${stripMarkdown(x)}`).join('\n')}`);
  if (a.hazirda_bekletilecekler?.length) lines.push(`HAZIRDA BEKLET:\n${a.hazirda_bekletilecekler.map((x) => `- ${stripMarkdown(x)}`).join('\n')}`);
  if (a.sonra_yapilacaklar?.length) lines.push(`SONRA:\n${a.sonra_yapilacaklar.map((x) => `- ${stripMarkdown(x)}`).join('\n')}`);
  const simdiItems = a.simdi_yapilacaklar || a.hemen_adimlar || [];
  if (simdiItems.length && !a.simdi_yapilacaklar?.length) lines.push(`ŞİMDİ:\n${simdiItems.map((x) => `- ${stripMarkdown(x)}`).join('\n')}`);
  if (a.konsultasyonlar?.length) lines.push(`Konsültasyon: ${a.konsultasyonlar.map((k) => `${k.bolum || ''}${k.zamanlama ? ` (${k.zamanlama})` : ''}`).join(', ')}`);
  if (a.tetkikler?.length) lines.push(`Tetkikler: ${a.tetkikler.map((t) => `${t.tetkik}${t.oncelik ? ` [${PRIORITY_LABEL[t.oncelik] || t.oncelik}]` : ''}`).join(', ')}`);
  if (a.tedavi?.length) lines.push(`Tedavi:\n${a.tedavi.map((t) => `- ${t.baslik || 'Tedavi'}: ${stripMarkdown(t.icerik || '')}`).join('\n')}`);
  if (a.ileri_tedavi_takip?.length) lines.push(`İleri tedavi / takip:\n${a.ileri_tedavi_takip.map((x) => typeof x === 'string' ? `- ${stripMarkdown(x)}` : `- ${x.baslik || 'Öneri'}: ${stripMarkdown(x.aciklama || '')}`).join('\n')}`);
  if (a.lab_yorumlari?.length) lines.push(`Tetkik yorumu:\n${a.lab_yorumlari.map((l) => `- ${l.parametre || ''} ${l.deger || ''}: ${stripMarkdown(l.yorum || '')}`).join('\n')}`);
  if (a.dikkat?.length) lines.push(`Dikkat: ${a.dikkat.map((x) => stripMarkdown(x)).join(' · ')}`);
  lines.push('(Klinik karar desteği; hekim değerlendirmesi gerekir.)');
  return lines.join('\n');
}

function legacyCopy(text) {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    ta.style.top = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    ta.setSelectionRange(0, ta.value.length);
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

async function copySummary() {
  const c = state.caseData;
  const entries = c?.entries || [];
  if (!entries.length) { toast('Kopyalanacak değerlendirme yok.', 'info'); return; }
  const entry = entries[state.activeEntryIndex ?? entries.length - 1];
  const text = buildQuickSummary(c, entry);
  let copied = false;
  try {
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        copied = true;
      } catch {
        copied = false;
      }
    }
  } catch {
    copied = false;
  }
  if (!copied) copied = legacyCopy(text);
  if (copied) {
    toast('Kısa özet panoya kopyalandı.', 'ok', 2400);
    return;
  }
  state.copyText = text;
  state.modal = 'copy';
  renderModal();
  setTimeout(() => {
    const ta = document.getElementById('copyTextArea');
    if (ta) { ta.focus(); ta.select(); ta.setSelectionRange(0, ta.value.length); }
  }, 60);
}

function exportMarkdown() {
  const c = state.caseData;
  const entries = c?.entries || [];
  if (!entries.length) { toast('Dışa aktarılacak değerlendirme yok.', 'info'); return; }
  const idx = state.activeEntryIndex ?? entries.length - 1;
  const entry = entries[idx];
  const md = buildMarkdown(c, entry);
  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const slug = (c.title || 'vaka').toLocaleLowerCase('tr-TR').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'vaka';
  a.href = url; a.download = `klinik-rehber-${slug}.md`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  toast('Markdown dosyası indirildi.', 'ok');
}

function printCase() {
  // iOS uygulamasındaki yerel yazdırma köprüsü (WKWebView window.print desteklemez)
  const bridge = window.webkit?.messageHandlers?.klinikNative;
  if (bridge?.postMessage) {
    try { bridge.postMessage({ action: 'print' }); return; } catch { /* normal yazdırmaya düş */ }
  }
  window.print();
}

// --- Eller serbest sesli yönetim (Web Speech API) -----------------

function voiceSupported() {
  return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}
function voiceEngineAvailable() {
  if (window.isSecureContext === false) return '';
  if (state.meta?.transcribe?.available === true
    && window.MediaRecorder
    && navigator.mediaDevices?.getUserMedia
    && (window.AudioContext || window.webkitAudioContext)) {
    return 'recorder';
  }
  if (voiceSupported()) return 'speech';
  return '';
}
function voiceUnavailableReason() {
  if (window.isSecureContext === false) {
    return 'Sesli yönetim için HTTPS (güvenli bağlantı) gerekir. http://192.168... gibi adreslerde telefon mikrofonu engellenir; alan adınızı HTTPS ile açın.';
  }
  if (!voiceEngineAvailable()) {
    return 'Bu tarayıcı/cihaz ses tanımayı desteklemiyor. Klavyenizin mikrofon tuşuyla sesli yazım penceresini kullanabilirsiniz.';
  }
  return '';
}

const VOICE_RMS_MS = 80;
const VOICE_RECORDER_MIMES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4;codecs=mp4a.40.2',
  'audio/mp4',
  'audio/ogg;codecs=opus',
  'audio/ogg',
  'audio/aac'
];
function pickRecorderMime() {
  const MR = window.MediaRecorder;
  if (!MR) return '';
  if (typeof MR.isTypeSupported !== 'function') return '';
  for (const m of VOICE_RECORDER_MIMES) {
    try { if (MR.isTypeSupported(m)) return m; } catch { /* yoksay */ }
  }
  return '';
}
function micErrorMessage(err) {
  const name = String(err?.name || '');
  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') {
    return 'Mikrofon izni verilmedi. Tarayıcı/telefon ayarlarından bu site için mikrofon iznini açın; ya da klavye mikrofonuyla “Sesli yazım” penceresini kullanın.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') return 'Mikrofon bulunamadı.';
  if (name === 'NotReadableError' || name === 'TrackStartError') return 'Mikrofon şu anda kullanılamıyor (başka bir uygulama kullanıyor olabilir).';
  if (!navigator.mediaDevices?.getUserMedia) return 'Bu tarayıcı mikrofon kaydını desteklemiyor.';
  return err?.message || 'Mikrofon başlatılamadı.';
}
function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const s = String(reader.result || '');
      resolve(s.includes(',') ? s.slice(s.indexOf(',') + 1) : s);
    };
    reader.onerror = () => reject(new Error('Ses kaydı okunamadı.'));
    reader.readAsDataURL(blob);
  });
}
function prewarmAudioContext() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  try {
    if (!voice.audioCtx) voice.audioCtx = new AC();
    if (voice.audioCtx.state === 'suspended') voice.audioCtx.resume().catch(() => {});
  } catch { /* yoksay */ }
}
function ensureAudioMeter(stream) {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  try {
    if (!voice.audioCtx) voice.audioCtx = new AC();
    if (voice.audioCtx.state === 'suspended') voice.audioCtx.resume().catch(() => {});
    if (!voice.sourceNode || !voice.analyser || voice.meterStream !== stream) {
      if (!voice.analyser) {
        const analyser = voice.audioCtx.createAnalyser();
        analyser.fftSize = 1024;
        analyser.smoothingTimeConstant = 0.25;
        voice.analyser = analyser;
        voice.meterBuf = new Uint8Array(analyser.fftSize);
      }
      try { voice.sourceNode?.disconnect(); } catch { /* yoksay */ }
      voice.sourceNode = voice.audioCtx.createMediaStreamSource(stream);
      voice.sourceNode.connect(voice.analyser);
      voice.meterStream = stream;
    }
    return voice.analyser;
  } catch {
    return null;
  }
}
function readMicRms() {
  const a = voice.analyser;
  const buf = voice.meterBuf;
  if (!a || !buf) return 0;
  a.getByteTimeDomainData(buf);
  let sum = 0;
  for (let i = 0; i < buf.length; i++) {
    const x = (buf[i] - 128) / 128;
    sum += x * x;
  }
  return Math.sqrt(sum / buf.length);
}
function releaseMicStream() {
  clearTimeout(voice.captureTimer);
  voice.captureTimer = null;
  clearInterval(voice.rmsTimer);
  voice.rmsTimer = null;
  if (voice.stream) {
    try { voice.stream.getTracks().forEach((t) => t.stop()); } catch { /* yoksay */ }
    voice.stream = null;
  }
  try { voice.sourceNode?.disconnect(); } catch { /* yoksay */ }
  voice.sourceNode = null;
  voice.analyser = null;
  voice.meterBuf = null;
  voice.meterStream = null;
  if (voice.audioCtx) {
    try { voice.audioCtx.close(); } catch { /* yoksay */ }
    voice.audioCtx = null;
  }
}
async function ensureMicStream() {
  if (voice.stream && voice.stream.getAudioTracks().some((t) => t.readyState === 'live')) return voice.stream;
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('Bu tarayıcı mikrofon kaydını desteklemiyor.');
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
  });
  voice.stream = stream;
  for (const track of stream.getAudioTracks()) {
    track.addEventListener('ended', () => {
      if (voice.stream !== stream) return;
      voice.stream = null;
      if (!voice.enabled) return;
      if (document.visibilityState === 'hidden') {
        stopRecorderTurn({ keepStream: true });
        return;
      }
      if (!state.busy) handleMicFailure(new Error('Mikrofon bağlantısı kesildi.'));
    });
  }
  return stream;
}
function stopRecorderTurn({ keepStream = true } = {}) {
  voice.turnToken += 1;
  clearInterval(voice.rmsTimer);
  voice.rmsTimer = null;
  clearTimeout(voice.captureTimer);
  voice.captureTimer = null;
  const rec = voice.recorder;
  voice.recorder = null;
  if (rec) {
    rec.onstop = null;
    rec.ondataavailable = null;
    rec.onerror = null;
    try { if (rec.state !== 'inactive') rec.stop(); } catch { /* yoksay */ }
  }
  voice.recordChunks = [];
  voice.listening = false;
  voice.recognizing = false;
  voice.speechActive = false;
  if (!keepStream) releaseMicStream();
}
function handleMicFailure(err) {
  const message = micErrorMessage(err);
  toast(message, 'err', 5200);
  stopVoiceMode({ silent: true, keepError: true });
  voice.error = message;
  renderVoiceUI();
  openVoiceFallback(message);
}
function switchToSpeechOrFallback(message) {
  stopRecorderTurn({ keepStream: false });
  if (voiceSupported() && window.isSecureContext !== false) {
    voice.engine = 'speech';
    voice.error = '';
    voice.recFailures = 0;
    toast('Sesli mod tarayıcının kendi tanımasına geçti.', 'info', 2600);
    if (voice.enabled && !state.busy) startVoiceTurn();
    return;
  }
  stopVoiceMode({ silent: true, keepError: true });
  voice.error = message || 'Sesli dikte kullanılamıyor.';
  renderVoiceUI();
  openVoiceFallback(voice.error);
}
async function requestTranscription(blob) {
  const audio = await blobToBase64(blob);
  let res;
  try {
    res = await fetch('/api/transcribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ audio, mime: blob.type || '', language: 'tr' })
    });
  } catch {
    const err = new Error('Sunucuya ulaşılamadı; ses metne çevrilemedi.');
    err.code = 'NETWORK';
    throw err;
  }
  let data = null;
  try { data = await res.json(); } catch { /* yoksay */ }
  if (!res.ok || !data?.ok) {
    const err = new Error(data?.error || `Ses metne çevrilemedi (HTTP ${res.status}).`);
    err.code = data?.code || (res.status === 503 ? 'TRANSCRIBE_UNAVAILABLE' : res.status === 429 ? 'RATE_LIMITED' : 'TRANSCRIBE_FAILED');
    throw err;
  }
  return String(data.text || '').trim();
}
function monitorRecorder(token) {
  if (token !== voice.turnToken || !voice.enabled || state.busy) return;
  const rec = voice.recorder;
  if (!rec || rec.state !== 'recording') return;
  const now = Date.now();
  if (!voice.audioCtx || voice.audioCtx.state !== 'running') {
    // Ses seviyesi geçici olarak ölçülemiyorsa kısa bekle; kalıcıysa sabit kısa parçalarla kaydet
    voice.meterDown = (voice.meterDown || 0) + 1;
    if (voice.meterDown >= 10) {
      if (!voice.hadSpeech) { voice.hadSpeech = true; voice.speechActive = true; voice.speechStartAt = now; }
      if (now - voice.speechStartAt > 5500) stopRecorderCapture(token);
    }
    return;
  }
  voice.meterDown = 0;
  const rms = readMicRms();
  const elapsed = now - voice.turnStartedAt;
  if (!voice.hadSpeech) {
    voice.noiseFloor = Math.max(0.004, Math.min(0.09, voice.noiseFloor * 0.9 + rms * 0.1));
    const thresh = Math.max(0.024, voice.noiseFloor * 2.3);
    if (rms > thresh) {
      voice.speechFrames += 1;
      if (voice.speechFrames >= 2) {
        voice.hadSpeech = true;
        voice.speechActive = true;
        voice.speechStartAt = now;
        voice.silenceFrames = 0;
        renderVoiceUI();
      }
    } else {
      voice.speechFrames = 0;
    }
    if (!voice.hadSpeech && elapsed > 24000) {
      stopRecorderTurn({ keepStream: true });
      if (voice.enabled && !state.busy && voice.engine === 'recorder') startRecorderTurn({ continueText: true });
    }
    return;
  }
  const silenceThresh = Math.max(0.014, voice.noiseFloor * 1.55);
  if (rms < silenceThresh) voice.silenceFrames += 1;
  else voice.silenceFrames = 0;
  const speechMs = now - voice.speechStartAt;
  const silenceMs = voice.silenceFrames * VOICE_RMS_MS;
  if (speechMs >= 450 && silenceMs >= 1400) { stopRecorderCapture(token); return; }
  if (elapsed > 32000) stopRecorderCapture(token);
}
function stopRecorderCapture(token) {
  if (token !== voice.turnToken) return;
  clearInterval(voice.rmsTimer);
  voice.rmsTimer = null;
  clearTimeout(voice.captureTimer);
  voice.captureTimer = null;
  voice.listening = false;
  voice.speechActive = false;
  const rec = voice.recorder;
  if (!rec || rec.state === 'inactive') {
    finishRecorderTurn(token, null, voice.hadSpeech);
    return;
  }
  try { rec.stop(); } catch { finishRecorderTurn(token, null, voice.hadSpeech); }
  renderVoiceUI();
}
async function finishRecorderTurn(token, blob, hadSpeech) {
  if (token !== voice.turnToken || !voice.enabled) return;
  voice.recorder = null;
  voice.recordChunks = [];
  voice.listening = false;
  if (!hadSpeech || !blob || blob.size < 400) {
    voice.recognizing = false;
    renderVoiceUI();
    if (voice.enabled && !state.busy && voice.engine === 'recorder') startRecorderTurn({ continueText: true });
    return;
  }
  voice.recognizing = true;
  voice.error = '';
  updateVoiceButtons();
  renderVoiceUI();
  try {
    const text = await requestTranscription(blob);
    if (token !== voice.turnToken || !voice.enabled) return;
    voice.recFailures = 0;
    voice.recognizing = false;
    if (!text) {
      renderVoiceUI();
      toast('Ses algılanamadı; lütfen tekrar konuşun.', 'info', 2000);
      if (voice.enabled && !state.busy) startRecorderTurn({ continueText: true });
      return;
    }
    voice.finalText = [voice.finalText, text].filter(Boolean).join(' ').trim();
    voice.interimText = '';
    applyVoiceTurnProgress();
    if (voice.autoRun) scheduleVoiceAutoRun(1100);
    else if (voice.enabled && !state.busy) startRecorderTurn({ continueText: true });
  } catch (err) {
    if (token !== voice.turnToken || !voice.enabled) return;
    voice.recognizing = false;
    voice.recFailures += 1;
    if (err?.code === 'TRANSCRIBE_UNAVAILABLE') {
      switchToSpeechOrFallback('Sunucu konuşma tanıma motoru kullanılamıyor.');
      return;
    }
    if (voice.recFailures >= 2) {
      switchToSpeechOrFallback(err?.message || 'Ses metne çevrilemedi.');
      return;
    }
    toast(err?.message || 'Ses metne çevrilemedi; tekrar deneyin.', 'err', 3600);
    renderVoiceUI();
    if (voice.enabled && !state.busy) startRecorderTurn({ continueText: true });
  }
}
async function startRecorderTurn({ continueText = false } = {}) {
  if (!voice.enabled || state.busy || voice.engine !== 'recorder') return;
  if (!continueText) {
    voice.finalText = '';
    voice.interimText = '';
    voice.lastSummary = '';
  }
  voice.error = '';
  const token = ++voice.turnToken;
  voice.recognizing = false;
  voice.listening = false;
  voice.hadSpeech = false;
  voice.speechActive = false;
  voice.speechFrames = 0;
  voice.silenceFrames = 0;
  voice.noiseFloor = 0.012;
  voice.meterDown = 0;
  voice.recorder = null;
  voice.recordChunks = [];
  renderVoiceUI();
  let stream;
  try {
    stream = await ensureMicStream();
  } catch (err) {
    if (token !== voice.turnToken) return;
    handleMicFailure(err);
    return;
  }
  if (token !== voice.turnToken || !voice.enabled || state.busy) return;
  let rec;
  try {
    const mime = pickRecorderMime();
    rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
  } catch {
    try { rec = new MediaRecorder(stream); } catch (err2) {
      if (token === voice.turnToken) handleMicFailure(err2);
      return;
    }
  }
  const chunks = [];
  voice.recorder = rec;
  voice.recordChunks = chunks;
  rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
  rec.onerror = () => {
    if (token !== voice.turnToken) return;
    finishRecorderTurn(token, null, false);
  };
  rec.onstop = () => {
    if (token !== voice.turnToken) return;
    const blob = chunks.length ? new Blob(chunks, { type: rec.mimeType || 'application/octet-stream' }) : null;
    finishRecorderTurn(token, blob, voice.hadSpeech);
  };
  try { rec.start(); } catch (err) {
    if (token === voice.turnToken) handleMicFailure(err);
    return;
  }
  voice.turnStartedAt = Date.now();
  voice.listening = true;
  updateVoiceButtons();
  renderVoiceUI();
  const meter = ensureAudioMeter(stream);
  clearInterval(voice.rmsTimer);
  voice.rmsTimer = setInterval(() => monitorRecorder(token), VOICE_RMS_MS);
  if (!meter) {
    // Ses analizi kurulamadıysa sabit kısa parçalarla kaydet
    voice.hadSpeech = true;
    voice.speechActive = true;
    voice.speechStartAt = Date.now();
    clearTimeout(voice.captureTimer);
    voice.captureTimer = setTimeout(() => stopRecorderCapture(token), 5500);
  }
}
function snapshotPatient(p = {}) {
  const base = { ...emptyPatient(), ...(p || {}) };
  base.vitals = { ...EMPTY_VITALS, ...((p && p.vitals) || {}) };
  return JSON.parse(JSON.stringify(base));
}
function mergeVoiceText(base, add) {
  const b = String(base || '').trim();
  const a = String(add || '').trim();
  if (!a) return b;
  if (!b) return a;
  if (b.toLocaleLowerCase('tr-TR').includes(a.toLocaleLowerCase('tr-TR'))) return b;
  return `${b}. ${a}`;
}
function updateVoiceButtons() {
  document.querySelectorAll('[data-action="voice-toggle"]').forEach((btn) => {
    btn.classList.toggle('active', voice.enabled);
    btn.setAttribute('aria-pressed', voice.enabled ? 'true' : 'false');
    if (btn.classList.contains('voice-top-btn')) {
      btn.title = voice.enabled ? 'Sesli mod açık — kapat' : 'Sesli modu başlat (eller serbest)';
    }
    const lbl = btn.querySelector('.voice-btn-label');
    if (lbl) lbl.textContent = voice.enabled ? (voice.recognizing ? 'Yazıya çevriliyor…' : voice.listening ? 'Dinleniyor…' : (state.busy ? 'İşleniyor…' : 'Sesli mod açık')) : 'Sesle doldur';
  });
}
function renderVoiceUI() {
  const el = document.getElementById('voicePanel');
  updateVoiceButtons();
  if (!el) return;
  const open = voice.enabled || Boolean(voice.error);
  document.body.classList.toggle('voice-open', open);
  el.classList.toggle('open', open);
  if (!open) {
    el.innerHTML = '';
    return;
  }
  if (!voice.enabled && voice.error) {
    el.innerHTML = `<div class="voice-bar error"><span class="voice-orb">${icon('mic')}</span><div class="voice-main"><div class="voice-status">Sesli mod kullanılamıyor</div><div class="voice-text">${esc(voice.error)}</div></div><div class="voice-actions"><button type="button" class="btn btn-ghost btn-xs" data-action="voice-stop">Kapat</button></div></div>`;
    return;
  }
  const prefix = voice.scope === 'followup' ? voice.baseFollowup : '';
  const spoken = [prefix, voice.finalText].filter(Boolean).join(' ').trim();
  const interim = voice.interimText || '';
  const status = state.busy
    ? (voice.scope === 'followup' ? 'Takip güncelleniyor…' : 'Değerlendiriliyor…')
    : voice.recognizing ? 'Yazıya çevriliyor…'
      : voice.listening ? 'Dinleniyor…' : voice.enabled ? 'Sesli mod açık' : 'Sesli mod';
  const scopeLabel = voice.scope === 'followup' ? 'Takip' : 'Yeni hasta';
  const actions = [];
  if (voice.finalText && !state.busy) {
    actions.push(`<button type="button" class="btn btn-primary btn-xs" data-action="voice-run">${icon('sparkles')} ${voice.scope === 'followup' ? 'Güncelle' : 'Değerlendir'}</button>`);
  }
  actions.push(`<button type="button" class="icon-btn sm" data-action="voice-stop" title="Sesli modu kapat" aria-label="Sesli modu kapat">${icon('x')}</button>`);
  el.innerHTML = `<div class="voice-bar ${voice.listening ? 'listening' : ''} ${state.busy ? 'busy' : ''}">
    <span class="voice-orb">${icon('mic')}</span>
    <div class="voice-main">
      <div class="voice-status"><span>${esc(status)}</span><span class="voice-live-label">${scopeLabel}</span>${voice.lastSummary && !state.busy ? `<span class="voice-filled">Dolduruldu: ${esc(voice.lastSummary)}</span>` : ''}</div>
      <div class="voice-text">${spoken ? esc(spoken) : voice.recognizing ? '<span class="voice-placeholder">Ses yazıya çevriliyor…</span>' : '<span class="voice-placeholder">Konuşmaya başlayın…</span>'}${interim ? ` <span class="voice-interim">${esc(interim)}</span>` : ''}</div>
    </div>
    <div class="voice-actions">
      <label class="voice-auto-toggle" title="Konuşma bitince otomatik değerlendir/güncelle"><input type="checkbox" id="voiceAutoRun" ${voice.autoRun ? 'checked' : ''}> Oto</label>
      ${actions.join('')}
    </div>
  </div>`;
}
function fillPatientFormDOM(p) {
  const setVal = (id, v) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.value = v === null || v === undefined ? '' : String(v);
  };
  setVal('f-age', p.age);
  setVal('f-sex', p.sex || '');
  setVal('f-pregnancy', p.pregnancy || 'bilinmiyor');
  refreshPregnancyFields();
  const v = p.vitals || {};
  setVal('v-temp', v.temp);
  setVal('v-sbp', v.sbp);
  setVal('v-dbp', v.dbp);
  setVal('v-hr', v.hr);
  setVal('v-rr', v.rr);
  setVal('v-spo2', v.spo2);
  setVal('f-complaints', p.complaints || '');
  setVal('f-history', p.history || '');
  setVal('f-known', p.knownDiagnosis || '');
  const more = document.querySelector('.more-fields');
  if (more && (p.history || p.knownDiagnosis)) more.open = true;
}
function applyVoiceTurnProgress() {
  if (!state.caseData || !voice.finalText.trim()) return;
  const baseP = voice.basePatient || snapshotPatient(state.caseData.patient);
  const parsed = parseVoiceDictation(voice.finalText, { scope: voice.scope, sex: baseP.sex });
  if (voice.scope === 'initial') {
    const patch = parsed.patientPatch || {};
    const next = {
      ...baseP,
      age: patch.age ?? baseP.age,
      sex: patch.sex ?? baseP.sex,
      pregnancy: patch.pregnancy ?? baseP.pregnancy,
      vitals: { ...baseP.vitals, ...parsed.vitals },
      complaints: [baseP.complaints, parsed.normalizedText].filter(Boolean).join(' ').trim(),
      history: mergeVoiceText(baseP.history, patch.history),
      knownDiagnosis: mergeVoiceText(baseP.knownDiagnosis, patch.knownDiagnosis),
      labs: mergeVoiceText(baseP.labs, parsed.labsText)
    };
    if (next.sex !== 'female') next.pregnancy = '';
    state.caseData.patient = next;
    voice.lastSummary = parsed.summary || 'ses metni anamneze eklendi';
    fillPatientFormDOM(next);
    debouncedDraftSave();
  } else {
    const patch = parsed.patientPatch || {};
    const prev = state.caseData.patient || emptyPatient();
    state.caseData.patient = {
      ...prev,
      vitals: { ...(prev.vitals || {}), ...parsed.vitals },
      history: mergeVoiceText(prev.history, patch.history),
      knownDiagnosis: mergeVoiceText(prev.knownDiagnosis, patch.knownDiagnosis)
    };
    const combined = [voice.baseFollowup, parsed.normalizedText].filter(Boolean).join(' ').trim();
    state.followupDraft = combined;
    voice.lastSummary = parsed.summary || 'takip metni';
    const ta = document.getElementById('followup-input');
    if (ta) ta.value = combined;
    const prevEl = document.getElementById('labPreview');
    if (prevEl) prevEl.innerHTML = renderLabPreview(combined, state.caseData?.patient?.sex || '');
  }
  renderVoiceUI();
}
function speechErrorMessage(code) {
  const map = {
    'not-allowed': 'Mikrofon izni verilmedi. Tarayıcı/telefon ayarlarından mikrofon iznini açın.',
    'service-not-allowed': 'Ses tanıma servisi bu cihazda kullanılamıyor.',
    'audio-capture': 'Mikrofon bulunamadı veya başka uygulama tarafından kullanılıyor.',
    'network': 'Ses tanıma için internet bağlantısı gerekiyor.',
    'language-not-supported': 'Türkçe ses tanıma bu cihazda desteklenmiyor.',
    'no-speech': 'Ses algılanamadı.'
  };
  return map[code] || `Ses tanıma hatası (${code || 'bilinmiyor'}).`;
}
function detachVoiceRecognizer() {
  const rec = voice.recognition;
  voice.recognition = null;
  voice.listening = false;
  if (rec) {
    rec.onstart = null;
    rec.onresult = null;
    rec.onerror = null;
    rec.onend = null;
    try { rec.abort(); } catch { /* yoksay */ }
  }
  updateVoiceButtons();
}
function clearVoiceTimers() {
  clearTimeout(voice.silenceTimer);
  clearTimeout(voice.restartTimer);
  voice.silenceTimer = null;
  voice.restartTimer = null;
}
function pauseVoiceForBusy() {
  clearVoiceTimers();
  detachVoiceRecognizer();
  stopRecorderTurn({ keepStream: voice.engine === 'recorder' });
  renderVoiceUI();
}
function resumeVoiceAfterBusy(delay = 650) {
  if (!voice.enabled) { renderVoiceUI(); return; }
  clearTimeout(voice.restartTimer);
  voice.restartTimer = setTimeout(() => {
    if (voice.enabled && !state.busy) startVoiceTurn();
  }, delay);
  updateVoiceButtons();
  renderVoiceUI();
}
function stopVoiceMode({ silent = false, keepError = false } = {}) {
  clearVoiceTimers();
  detachVoiceRecognizer();
  stopRecorderTurn({ keepStream: false });
  voice.engine = '';
  voice.enabled = false;
  voice.listening = false;
  voice.recognizing = false;
  voice.finalText = '';
  voice.interimText = '';
  voice.lastSummary = '';
  voice.startFailures = 0;
  voice.recFailures = 0;
  if (!keepError) voice.error = '';
  renderVoiceUI();
  if (!silent) toast('Sesli mod kapatıldı.', 'info', 1800);
}
function ensureVoiceRecognizer() {
  if (!voice.enabled || state.busy) return;
  const reason = voiceUnavailableReason();
  if (reason) {
    voice.enabled = false;
    voice.error = reason;
    renderVoiceUI();
    toast(reason, 'err', 5200);
    return;
  }
  if (voice.recognition) return;
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec;
  try {
    rec = new SR();
  } catch {
    voice.enabled = false;
    voice.error = 'Ses tanıma başlatılamadı.';
    renderVoiceUI();
    return;
  }
  rec.lang = 'tr-TR';
  rec.continuous = true;
  rec.interimResults = true;
  rec.maxAlternatives = 1;
  voice.recognition = rec;
  rec.onstart = () => {
    if (voice.recognition !== rec) return;
    voice.listening = true;
    voice.error = '';
    updateVoiceButtons();
    renderVoiceUI();
  };
  rec.onresult = (e) => {
    if (voice.recognition !== rec || !voice.enabled) return;
    let gotFinal = false;
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const txt = String(e.results[i]?.[0]?.transcript || '').trim();
      if (!txt) continue;
      if (e.results[i].isFinal) {
        voice.finalText = (voice.finalText + ' ' + txt).trim();
        gotFinal = true;
      } else {
        interim = (interim + ' ' + txt).trim();
      }
    }
    voice.interimText = interim;
    if (gotFinal) {
      applyVoiceTurnProgress();
      scheduleVoiceAutoRun();
    } else {
      renderVoiceUI();
    }
  };
  rec.onerror = (e) => {
    if (voice.recognition !== rec) return;
    const code = String(e?.error || '');
    if (code === 'aborted' || code === 'no-speech') return;
    const fatal = ['not-allowed', 'service-not-allowed', 'audio-capture', 'network', 'language-not-supported'].includes(code);
    voice.error = speechErrorMessage(code);
    if (fatal) {
      clearVoiceTimers();
      voice.recognition = null;
      voice.listening = false;
      voice.enabled = false;
      updateVoiceButtons();
      renderVoiceUI();
      toast(voice.error, 'err', 5200);
      openVoiceFallback(voice.error);
    }
  };
  rec.onend = () => {
    if (voice.recognition !== rec) return;
    voice.listening = false;
    voice.recognition = null;
    updateVoiceButtons();
    renderVoiceUI();
    if (voice.enabled && !state.busy) {
      clearTimeout(voice.restartTimer);
      voice.restartTimer = setTimeout(() => {
        if (voice.enabled && !state.busy) ensureVoiceRecognizer();
      }, 300);
    }
  };
  try {
    rec.start();
    voice.startFailures = 0;
  } catch {
    voice.recognition = null;
    voice.startFailures += 1;
    if (voice.startFailures >= 2) {
      voice.enabled = false;
      voice.error = 'Mikrofon başlatılamadı. Tarayıcı/telefon ayarlarından mikrofon iznini kontrol edin.';
      renderVoiceUI();
      toast(voice.error, 'err', 5200);
      return;
    }
    clearTimeout(voice.restartTimer);
    voice.restartTimer = setTimeout(() => { if (voice.enabled && !state.busy) ensureVoiceRecognizer(); }, 500);
  }
}
function startVoiceTurn() {
  if (!voice.enabled || state.busy) return;
  if (!state.caseData) return;
  clearVoiceTimers();
  detachVoiceRecognizer();
  if (voice.engine === 'recorder') stopRecorderTurn({ keepStream: true });
  else stopRecorderTurn({ keepStream: false });
  voice.scope = (state.caseData.entries || []).length ? 'followup' : 'initial';
  voice.finalText = '';
  voice.interimText = '';
  voice.error = '';
  voice.lastSummary = '';
  voice.startFailures = 0;
  voice.recFailures = 0;
  voice.basePatient = snapshotPatient(state.caseData.patient);
  voice.baseFollowup = voice.scope === 'followup' ? String(document.getElementById('followup-input')?.value || state.followupDraft || '').trim() : '';
  if (voice.engine === 'recorder') {
    startRecorderTurn();
    renderVoiceUI();
    return;
  }
  ensureVoiceRecognizer();
  renderVoiceUI();
}
function createVoiceCaseLocally(persist = true) {
  const now = new Date().toISOString();
  const c = { id: uid(), title: 'Yeni vaka', createdAt: now, updatedAt: now, profile: currentProfilePayload(), patient: emptyPatient(), entries: [], customSources: [] };
  state.caseData = c;
  state.activeEntryIndex = null;
  state.error = null;
  state.followupDraft = '';
  state.pendingImages = [];
  state.initialImages = [];
  state.liveEvidence = null;
  state.drawer = null;
  rememberLastCase(c.id);
  setHash(c.id, true);
  renderAll();
  fillPatientFormDOM(c.patient);
  if (persist) saveCaseNow(c).then(() => refreshCases()).catch(() => {});
  return c;
}
async function startVoiceMode() {
  if (state.auth?.authRequired && !state.auth.user) return;
  if (state.busy) { toast('Değerlendirme sürüyor; bitmesini bekleyin.', 'info'); return; }
  const engine = voiceEngineAvailable();
  if (!engine) {
    // HTTPS yok veya desteklenmeyen tarayıcı: klavye diktesiyle çalışan yedek pencere
    openVoiceFallback(voiceUnavailableReason());
    return;
  }
  // Kullanıcı hareketi içinde (await olmadan) başlat: iOS mikrofon izni için gerekli.
  if (!state.caseData) createVoiceCaseLocally();
  voice.enabled = true;
  voice.engine = engine;
  voice.error = '';
  voice.recFailures = 0;
  if (engine === 'recorder') prewarmAudioContext();
  startVoiceTurn();
  toast(engine === 'recorder'
    ? 'Sesli mod açıldı. Konuşun; kayıt yazıya çevrilip otomatik değerlendirilir.'
    : 'Sesli mod açıldı. Konuşmaya başlayın; bilgiler ilgili alanlara yazılır.', 'ok', 2800);
}
async function toggleVoiceMode() {
  if (voice.enabled) stopVoiceMode();
  else await startVoiceMode();
}
function scheduleVoiceAutoRun(delay = 2300) {
  clearTimeout(voice.silenceTimer);
  voice.silenceTimer = null;
  if (!voice.autoRun) return;
  voice.silenceTimer = setTimeout(() => {
    if (!voice.enabled || state.busy) return;
    if (!voice.finalText.trim()) return;
    runVoiceTurn();
  }, delay);
}
function runVoiceTurn() {
  if (state.busy || !voice.enabled) return;
  if (!state.caseData) return;
  clearVoiceTimers();
  if (!voice.finalText.trim()) { toast('Henüz ses algılanmadı.', 'info'); return; }
  stopRecorderTurn({ keepStream: voice.engine === 'recorder' });
  applyVoiceTurnProgress();
  const scope = voice.scope;
  detachVoiceRecognizer();
  renderVoiceUI();
  if (scope === 'followup') startAnalysis('followup');
  else startAnalysis('initial');
  renderVoiceUI();
}

// --- Olay işleyicileri ------------------------------------

function openDrawer(name) {
  if (name === 'cases') renderCasesDrawer();
  if (name === 'evidence') renderEvidenceDrawer();
  setDrawer(name);
}

async function handleActionClick(e) {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const action = el.dataset.action;
  if (action === 'modal-backdrop') { if (e.target === el) closeModal(); return; }
  if (action === 'close-drawers') { setDrawer(null); return; }
  switch (action) {
    case 'new-case': await startNewCase(); break;
    case 'go-home': goHome(true); break;
    case 'open-cases': setDrawer(state.drawer === 'cases' ? null : 'cases'); break;
    case 'load-case': await loadCase(el.dataset.id, true); break;
    case 'use-sample': await useSample(el.dataset.id); break;
    case 'delete-case': openConfirmDelete(el.dataset.id); break;
    case 'confirm-delete-case': await confirmDeleteCase(); break;
    case 'open-settings': closeModal(); openSettings(); break;
    case 'open-info': closeModal(); openInfo(); break;
    case 'open-delete-account': state.deleteAccountError = ''; state.modal = 'deleteAccount'; renderModal(); setTimeout(() => $('#delete-account-password')?.focus(), 40); break;
    case 'open-rename-case': state.modal = 'renameCase'; renderModal(); setTimeout(() => { const i = $('#rename-case-input'); if (i) { i.focus(); i.select(); } }, 40); break;
    case 'native-server': { try { window.webkit?.messageHandlers?.klinikNative?.postMessage({ action: 'server' }); } catch { /* yoksay */ } break; }
    case 'auth-mode': {
      const next = el.dataset.mode === 'register' ? 'register' : 'login';
      if (next === 'register' && !state.auth?.registrationOpen) break;
      state.authMode = next;
      state.authError = '';
      renderAuthScreen();
      setTimeout(() => $('#auth-email')?.focus(), 40);
      break;
    }
    case 'logout': await logout(); break;
    case 'toggle-theme':
      state.theme = state.theme === 'light' ? 'dark' : 'light';
      persistTheme();
      applyTheme();
      if (state.auth?.authRequired && !state.auth.user) renderAuthScreen();
      else renderTopbar();
      break;
    case 'close-modal': closeModal(); break;
    case 'voice-toggle': await toggleVoiceMode(); break;
    case 'voice-stop': stopVoiceMode(); break;
    case 'voice-run': runVoiceTurn(); break;
    case 'rate-sources': await submitRating(Number(el.dataset.entry), Number(el.dataset.score)); break;
    case 'remove-image': {
      const scope = el.dataset.scope === 'initial' ? 'initial' : 'followup';
      const key = scope === 'initial' ? 'initialImages' : 'pendingImages';
      const idx = Number(el.dataset.index);
      if (Number.isInteger(idx) && state[key]?.[idx]) {
        state[key].splice(idx, 1);
        refreshPendingImages(scope);
        if (scope === 'followup') renderContent();
      }
      break;
    }
    case 'open-image': {
      const entry = state.caseData?.entries?.[Number(el.dataset.entry)];
      const img = entry?.images?.[Number(el.dataset.img)];
      if (img?.dataUrl) { state.modalImage = img.dataUrl; state.modal = 'image'; renderModal(); }
      break;
    }
    case 'cancel-analysis': cancelAnalysis(); break;
    case 'retry-analysis': { const mode = state.lastFailedMode || 'initial'; state.error = null; await startAnalysis(mode); break; }
    case 'select-entry': {
      const i = Number(el.dataset.index);
      if (Number.isInteger(i) && state.caseData?.entries?.[i]) {
        state.activeEntryIndex = i;
        state.error = null;
        renderContent();
        if (state.drawer === 'evidence') renderEvidenceDrawer();
        window.scrollTo({ top: 0, behavior: 'auto' });
      }
      break;
    }
    case 'open-evidence': openDrawer('evidence'); break;
    case 'copy-summary': await copySummary(); break;
    case 'export-md': exportMarkdown(); break;
    case 'print-case': printCase(); break;
    case 'open-source-modal': openSourceModal(); break;
    case 'remove-custom-source': await removeCustomSource(el.dataset.sourceId); break;
    case 'toggle-key': toggleKeyVisibility(); break;
    case 'test-provider': await testProviderFromForm(); break;
    case 'cite': e.preventDefault(); highlightSource(el.dataset.n); break;
    default: break;
  }
}

function handleSubmit(e) {
  const form = e.target;
  if (!(form instanceof HTMLFormElement)) return;
  if (form.id === 'caseForm') { e.preventDefault(); startAnalysis('initial'); }
  else if (form.id === 'followupForm') { e.preventDefault(); startAnalysis('followup'); }
  else if (form.id === 'settingsForm') saveSettings(e);
  else if (form.id === 'sourceForm') saveSource(e);
  else if (form.id === 'authForm') submitAuth(e);
  else if (form.id === 'deleteAccountForm') submitDeleteAccount(e);
  else if (form.id === 'renameCaseForm') saveRenameCase(e);
  else if (form.id === 'voiceFallbackForm') submitVoiceFallback(e);
}

function submitVoiceFallback(e) {
  e.preventDefault();
  const fb = state.voiceFallback;
  if (!fb) return;
  const text = ($('#voiceFallbackText')?.value || '').trim();
  const errEl = $('#voiceFallbackError');
  if (!text) {
    if (errEl) { errEl.innerHTML = `${icon('alert')}<div>Önce sesli metni kutuya yazdırın.</div>`; errEl.hidden = false; }
    $('#voiceFallbackText')?.focus();
    return;
  }
  state.modal = null;
  state.voiceFallback = null;
  renderModal();
  applyVoiceFallbackText(fb.scope, text).catch((err) => toast(err.message || 'Sesli metin uygulanamadı.', 'err'));
}

async function applyVoiceFallbackText(scope, rawText) {
  const text = String(rawText || '').trim();
  if (!text) return;
  if (state.busy) { toast('Değerlendirme sürüyor; bitmesini bekleyin.', 'info'); return; }
  if (!state.caseData) createVoiceCaseLocally(false);
  const parsed = parseVoiceDictation(text, { scope, sex: state.caseData.patient?.sex || '' });
  if (scope === 'followup' && (state.caseData.entries || []).length) {
    const patch = parsed.patientPatch || {};
    const prev = state.caseData.patient || emptyPatient();
    state.caseData.patient = {
      ...prev,
      vitals: { ...(prev.vitals || {}), ...parsed.vitals },
      history: mergeVoiceText(prev.history, patch.history),
      knownDiagnosis: mergeVoiceText(prev.knownDiagnosis, patch.knownDiagnosis)
    };
    const baseText = String(document.getElementById('followup-input')?.value || state.followupDraft || '').trim();
    const combined = [baseText, parsed.normalizedText].filter(Boolean).join(' ').trim();
    state.followupDraft = combined;
    const ta = document.getElementById('followup-input');
    if (ta) { ta.value = combined; ta.dispatchEvent(new Event('input', { bubbles: true })); }
    await saveCaseNow(state.caseData);
    setTimeout(() => startAnalysis('followup'), 60);
    return;
  }
  const base = snapshotPatient(state.caseData.patient);
  const patch = parsed.patientPatch || {};
  const next = {
    ...base,
    age: patch.age ?? base.age,
    sex: patch.sex ?? base.sex,
    pregnancy: patch.pregnancy ?? base.pregnancy,
    vitals: { ...base.vitals, ...parsed.vitals },
    complaints: [base.complaints, parsed.normalizedText].filter(Boolean).join(' ').trim(),
    history: mergeVoiceText(base.history, patch.history),
    knownDiagnosis: mergeVoiceText(base.knownDiagnosis, patch.knownDiagnosis),
    labs: mergeVoiceText(base.labs, parsed.labsText)
  };
  if (next.sex !== 'female') next.pregnancy = '';
  state.caseData.patient = next;
  state.caseData.entries = [];
  state.activeEntryIndex = null;
  state.error = null;
  renderContent();
  fillPatientFormDOM(next);
  await saveCaseNow(state.caseData);
  setTimeout(() => startAnalysis('initial'), 60);
}

function handleChange(e) {
  const t = e.target;
  if (!(t instanceof HTMLElement)) return;
  const id = t.id || '';
  if (id === 'profileSpecialty' || id === 'profileSetting') {
    state.profile[id === 'profileSpecialty' ? 'specialty' : 'setting'] = t.value;
    persistProfile();
    if (state.caseData) { state.caseData.profile = currentProfilePayload(); scheduleProfileSave(); }
  } else if (id === 'f-sex') {
    refreshPregnancyFields();
    if (state.caseData && !state.busy) { state.caseData.patient = readPatientForm(); debouncedDraftSave(); }
  } else if (id === 'set-provider') {
    fillProviderFields(t.value);
  } else if (id === 'followupPhotoInput' || id === 'initialPhotoInput') {
    handleImageSelect(t, id === 'initialPhotoInput' ? 'initial' : 'followup').catch((err) => toast(err.message || 'Fotoğraf eklenemedi.', 'err'));
  } else if (id === 'voiceAutoRun') {
    voice.autoRun = Boolean(t.checked);
    try { localStorage.setItem(LS_VOICE_AUTO, voice.autoRun ? '1' : '0'); } catch { /* yoksay */ }
    clearTimeout(voice.silenceTimer);
    if (voice.autoRun && voice.enabled && voice.finalText.trim()) scheduleVoiceAutoRun();
  }
}

function handleInput(e) {
  const t = e.target;
  if (!(t instanceof HTMLElement)) return;
  const id = t.id || '';
  if (id === 'f-caseTitle') {
    if (state.caseData) {
      const clean = String(t.value || '').trim().slice(0, 140);
      state.caseData.title = clean || 'Yeni vaka';
      debouncedDraftSave();
    }
    return;
  }
  if (id === 'caseSearch') {
    state.caseQuery = t.value;
    const body = $('#caseListBody');
    if (body) body.innerHTML = caseRowsHtml(filteredCases());
    return;
  }
  if (id === 'followup-input') {
    state.followupDraft = t.value;
    const prev = $('#labPreview');
    if (prev) prev.innerHTML = renderLabPreview(t.value, state.caseData?.patient?.sex || '');
    return;
  }
  if (t.closest('#caseForm') && state.caseData && !state.busy) {
    state.caseData.patient = readPatientForm();
    debouncedDraftSave();
  }
}

function handleKeydown(e) {
  if (e.key === 'Escape') {
    if (state.modal) { e.preventDefault(); closeModal(); }
    else if (state.drawer) { e.preventDefault(); setDrawer(null); }
    return;
  }
  if (state.auth?.authRequired && !state.auth.user) return;
  if (e.altKey && !e.ctrlKey && !e.metaKey) {
    if (e.code === 'KeyN') { e.preventDefault(); if (!state.busy) startNewCase(); return; }
    if (e.code === 'KeyK') { e.preventDefault(); if (!state.busy) setDrawer(state.drawer === 'cases' ? null : 'cases'); return; }
    if (e.code === 'KeyS') { e.preventDefault(); if (!state.busy) { closeModal(); openSettings(); } return; }
    if (e.code === 'KeyT') { e.preventDefault(); document.querySelector('.topbar [data-action="toggle-theme"]')?.click(); return; }
    if (e.code === 'KeyH') { e.preventDefault(); goHome(true); return; }
    if (e.code === 'KeyV') { e.preventDefault(); toggleVoiceMode(); return; }
  }
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
    const t = e.target;
    if (t?.id === 'followup-input') { e.preventDefault(); startAnalysis('followup'); }
    else if (t?.closest?.('#caseForm')) { e.preventDefault(); startAnalysis('initial'); }
  }
}

// --- Kimlik doğrulama (herkese açık mod) -------------------

function renderAuthScreen() {
  state.modal = null;
  state.drawer = null;
  applyDrawerState();
  document.body.classList.remove('drawer-open');
  const topbar = $('#topbar');
  if (topbar) {
    topbar.innerHTML = `<div class="tb-brand" title="KlinikRehber">${BRAND_SVG}<span class="tb-name">KlinikRehber</span></div>
      <div class="tb-actions"><button type="button" class="icon-btn" data-action="toggle-theme" title="${state.theme === 'light' ? 'Siyah temaya geç' : 'Beyaz temaya geç'}" aria-label="Tema değiştir">${icon(state.theme === 'light' ? 'moon' : 'sun')}</button></div>`;
  }
  const modalRoot = $('#modalRoot'); if (modalRoot) modalRoot.innerHTML = '';
  const casesDrawer = $('#casesDrawer'); if (casesDrawer) casesDrawer.innerHTML = '';
  const evidenceDrawer = $('#evidenceDrawer'); if (evidenceDrawer) evidenceDrawer.innerHTML = '';
  const content = $('#content');
  if (!content) return;
  const isRegister = state.authMode === 'register' && state.auth.registrationOpen;
  const activeTab = isRegister ? 'register' : 'login';
  content.innerHTML = `<section class="auth-wrap">
    <div class="auth-card">
      <div class="auth-brand">${BRAND_SVG}<div><div class="auth-title">KlinikRehber</div><div class="auth-tag">Hekimler için hızlı klinik karar desteği</div></div></div>
      <div class="auth-tabs" role="tablist" aria-label="Giriş veya kayıt">
        <button type="button" role="tab" aria-selected="${activeTab === 'login'}" class="auth-tab ${activeTab === 'login' ? 'active' : ''}" data-action="auth-mode" data-mode="login">Giriş yap</button>
        ${state.auth.registrationOpen ? `<button type="button" role="tab" aria-selected="${activeTab === 'register'}" class="auth-tab ${activeTab === 'register' ? 'active' : ''}" data-action="auth-mode" data-mode="register">Hesap oluştur</button>` : ''}
      </div>
      <form id="authForm" class="auth-form" novalidate>
        ${isRegister ? `<div class="field"><label class="field-label" for="auth-name">Ad soyad <span class="auth-optional">(opsiyonel)</span></label><input id="auth-name" class="input" autocomplete="name" maxlength="80" placeholder="Dr. Ad Soyad"></div>` : ''}
        <div class="field"><label class="field-label" for="auth-email">E-posta</label><input id="auth-email" class="input" type="email" autocomplete="email" inputmode="email" required placeholder="hekim@kurum.org"></div>
        <div class="field"><label class="field-label" for="auth-password">Şifre</label><input id="auth-password" class="input" type="password" autocomplete="${isRegister ? 'new-password' : 'current-password'}" minlength="${isRegister ? '8' : '1'}" required placeholder="${isRegister ? 'En az 8 karakter' : 'Şifreniz'}"></div>
        ${isRegister && state.auth.inviteRequired ? `<div class="field"><label class="field-label" for="auth-invite">Davet kodu</label><input id="auth-invite" class="input" autocomplete="off" required placeholder="Size verilen davet kodu"></div>` : ''}
        ${isRegister ? `<label class="checkbox-row auth-consent"><input type="checkbox" id="auth-consent"> <span><a href="/legal.html#kosullar">Kullanım koşullarını</a> ve <a href="/legal.html#gizlilik">gizlilik metnini</a> okudum; KlinikRehber'in hekime yardımcı bir karar destek aracı olduğunu, tanı ve tedavi sorumluluğunun hekimde olduğunu kabul ediyorum.</span></label>` : ''}
        <div id="authError" class="form-error" role="alert" ${state.authError ? '' : 'hidden'}>${icon('alert')}<div>${esc(state.authError)}</div></div>
        <button type="submit" class="btn btn-amber btn-lg auth-submit" id="authSubmit" ${state.authBusy ? 'disabled' : ''}>${icon(isRegister ? 'plus' : 'lock')} ${state.authBusy ? 'Lütfen bekleyin…' : isRegister ? 'Hesap oluştur' : 'Giriş yap'}</button>
      </form>
      ${!state.auth.registrationOpen && activeTab === 'login' ? '<div class="auth-note">Yeni kayıtlar şu anda kapalı. Hesabınız yoksa site yöneticisine başvurun.</div>' : ''}
      <div class="auth-meta">
        <div>${icon('shield')} <span>Vakalarınız hesabınıza özeldir. Vaka başlığına hasta adı yazabilirsiniz; AI’a gönderilmez. Anamnez metnine kimlik bilgisi girmeyin.</span></div>
        <div>${icon('info')} <span>Klinik karar desteğidir; tanı ve tedavi sorumluluğu hekimdedir. <a href="/legal.html#kosullar">Kullanım koşulları</a> · <a href="/legal.html#gizlilik">Gizlilik</a></span></div>
      </div>
    </div>
  </section>`;
}

function showAuthError(message) {
  state.authError = message || '';
  const el = $('#authError');
  if (el) {
    if (message) {
      el.innerHTML = `${icon('alert')}<div>${esc(message)}</div>`;
      el.hidden = false;
    } else {
      el.hidden = true;
    }
  }
}

async function submitAuth(e) {
  e.preventDefault();
  if (state.authBusy) return;
  const isRegister = state.authMode === 'register' && state.auth.registrationOpen;
  const email = ($('#auth-email')?.value || '').trim();
  const password = $('#auth-password')?.value || '';
  const name = ($('#auth-name')?.value || '').trim();
  const inviteCode = ($('#auth-invite')?.value || '').trim();
  const consent = Boolean($('#auth-consent')?.checked);
  if (!email) { showAuthError('E-posta adresinizi girin.'); $('#auth-email')?.focus(); return; }
  if (!password) { showAuthError('Şifrenizi girin.'); $('#auth-password')?.focus(); return; }
  if (isRegister && password.length < 8) { showAuthError('Şifre en az 8 karakter olmalıdır.'); $('#auth-password')?.focus(); return; }
  if (isRegister && state.auth.inviteRequired && !inviteCode) { showAuthError('Davet kodunu girin.'); $('#auth-invite')?.focus(); return; }
  if (isRegister && !consent) { showAuthError('Devam etmek için kullanım koşullarını ve gizlilik metnini kabul edin.'); $('#auth-consent')?.focus(); return; }
  showAuthError('');
  state.authBusy = true;
  const btn = $('#authSubmit');
  if (btn) { btn.disabled = true; btn.innerHTML = `${icon('clock')} Lütfen bekleyin…`; }
  try {
    const payload = isRegister ? { email, password, name, inviteCode, acceptTerms: consent } : { email, password };
    const res = await api(isRegister ? '/api/auth/register' : '/api/auth/login', { method: 'POST', body: JSON.stringify(payload) });
    state.auth.user = res.user || null;
    if (res.user) state.auth.user = res.user;
    state.authError = '';
    state.authBusy = false;
    state.authMode = 'login';
    state.error = null;
    rememberLastCase(null);
    setHash(null);
    await loadAppData();
    toast(isRegister ? 'Hesabınız oluşturuldu. Hoş geldiniz.' : 'Giriş yapıldı.', 'ok', 3000);
  } catch (err) {
    state.authBusy = false;
    showAuthError(err.message || 'Giriş yapılamadı.');
    if (btn) { btn.disabled = false; btn.innerHTML = `${icon(isRegister ? 'plus' : 'lock')} ${isRegister ? 'Hesap oluştur' : 'Giriş yap'}`; }
  }
}

async function logout() {
  if (voice.enabled) stopVoiceMode({ silent: true });
  if (state.busy && abortController) { try { abortController.abort(); } catch { /* yoksay */ } }
  resetBusyState();
  try { await api('/api/auth/logout', { method: 'POST', body: JSON.stringify({}) }); } catch { /* oturum zaten kapanmış olabilir */ }
  state.auth.user = null;
  state.authError = '';
  state.authMode = 'login';
  state.cases = [];
  state.caseData = null;
  state.activeEntryIndex = null;
  state.modal = null;
  state.drawer = null;
  state.error = null;
  state.followupDraft = '';
  state.copyText = '';
  rememberLastCase(null);
  setHash(null);
  renderAll();
  toast('Çıkış yapıldı.', 'info', 2400);
}

async function submitDeleteAccount(e) {
  e.preventDefault();
  const password = $('#delete-account-password')?.value || '';
  const errEl = $('#deleteAccountError');
  const showErr = (msg) => {
    state.deleteAccountError = msg || '';
    if (errEl) {
      errEl.innerHTML = `${icon('alert')}<div>${esc(msg || '')}</div>`;
      errEl.hidden = !msg;
    }
  };
  if (!password) { showErr('Şifrenizi girin.'); return; }
  const btn = e.submitter || e.target.querySelector('button[type="submit"]');
  if (btn) { btn.disabled = true; btn.innerHTML = `${icon('clock')} Siliniyor…`; }
  try {
    await api('/api/account', { method: 'DELETE', body: JSON.stringify({ password }) });
    state.auth.user = null;
    state.deleteAccountError = '';
    state.modal = null;
    state.cases = [];
    state.caseData = null;
    state.activeEntryIndex = null;
    state.error = null;
    state.followupDraft = '';
    rememberLastCase(null);
    setHash(null);
    renderAll();
    toast('Hesabınız ve tüm verileriniz silindi.', 'ok', 3600);
  } catch (err) {
    showErr(err.message || 'Hesap silinemedi.');
    if (btn) { btn.disabled = false; btn.innerHTML = `${icon('trash')} Hesabımı kalıcı olarak sil`; }
  }
}

// --- Başlatma --------------------------------------------

function renderAll() {
  if (state.auth?.authRequired && !state.auth.user) {
    if (voice.enabled) stopVoiceMode({ silent: true });
    renderAuthScreen();
    return;
  }
  renderTopbar();
  renderCasesDrawer();
  renderContent();
  renderEvidenceDrawer();
  applyDrawerState();
  renderModal();
  renderVoiceUI();
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  if (location.protocol !== 'https:') return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => { /* çevrimdışı önbellek isteğe bağlı */ });
  });
}

async function loadAppData() {
  const content = $('#content');
  if (content) content.innerHTML = `<section class="home"><div class="evidence-placeholder">${icon('pulse', 'icon-lg')} KlinikRehber yükleniyor…</div></section>`;
  const [metaRes, cfgRes, casesRes] = await Promise.allSettled([api('/api/meta'), api('/api/config'), api('/api/cases')]);
  if (metaRes.status === 'fulfilled') state.meta = metaRes.value;
  if (cfgRes.status === 'fulfilled') state.config = cfgRes.value;
  if (casesRes.status === 'fulfilled') state.cases = casesRes.value.cases || [];
  if (metaRes.status !== 'fulfilled' || cfgRes.status !== 'fulfilled') {
    throw new Error('Sunucu bilgileri alınamadı. Uygulama sunucusunun çalıştığından emin olun.');
  }
  renderTopbar();
  renderCasesDrawer();

  const hashMatch = location.hash.match(/^#vaka=([a-zA-Z0-9_-]+)$/);
  let wantedId = hashMatch ? hashMatch[1] : null;
  if (!wantedId) { try { wantedId = localStorage.getItem(LS_LAST_CASE); } catch { wantedId = null; } }
  if (wantedId && (state.cases.some((c) => c.id === wantedId) || hashMatch)) {
    try {
      const c = await api(`/api/cases/${encodeURIComponent(wantedId)}`);
      selectCase(c);
    } catch { state.caseData = null; }
  } else {
    state.caseData = null;
    rememberLastCase(null);
  }
  renderAll();
}

async function init() {
  applyTheme();
  registerServiceWorker();
  const content = $('#content');
  if (content) content.innerHTML = `<section class="home"><div class="evidence-placeholder">${icon('pulse', 'icon-lg')} KlinikRehber yükleniyor…</div></section>`;

  document.addEventListener('click', (e) => { handleActionClick(e).catch((err) => toast(err.message || 'Bir hata oluştu.', 'err')); });
  document.addEventListener('submit', (e) => { handleSubmit(e); });
  document.addEventListener('change', (e) => { handleChange(e); });
  document.addEventListener('input', (e) => { handleInput(e); });
  document.addEventListener('keydown', handleKeydown);
  document.addEventListener('paste', handlePasteImages);
  document.addEventListener('dragover', handleDragOverImages);
  document.addEventListener('drop', handleDropImages);
  window.addEventListener('hashchange', () => { syncFromLocation(); });
  window.addEventListener('popstate', () => { syncFromLocation(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && voice.enabled && !state.busy && !voice.listening && !voice.recognizing && !voice.recorder) {
      resumeVoiceAfterBusy(350);
    }
  });

  try {
    const auth = await api('/api/auth/me');
    state.auth = {
      mode: auth.mode || 'local',
      authRequired: Boolean(auth.authRequired),
      user: auth.user || null,
      registrationOpen: Boolean(auth.registrationOpen),
      inviteRequired: Boolean(auth.inviteRequired)
    };
    if (state.auth.authRequired && !state.auth.user) {
      renderAuthScreen();
      setTimeout(() => $('#auth-email')?.focus(), 60);
      return;
    }
    await loadAppData();
  } catch (err) {
    if (content) content.innerHTML = `<section class="home"><div class="form-error" role="alert">${icon('alert')}<div><b>Bağlantı kurulamadı.</b> ${esc(err.message || 'Sunucuya ulaşılamadı.')} Uygulamayı <span class="mono">Baslat.bat</span> ile yeniden başlatmayı deneyin.</div></div></section>`;
    renderModal();
    applyDrawerState();
  }
}

init();
