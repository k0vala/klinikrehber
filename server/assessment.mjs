// AI yanıtlarının JSON olarak çıkarılması ve sade, pratik değerlendirme şemasına normalleştirilmesi.

const PRIORITIES = new Set(['acil', 'hemen', 'opsiyonel']);
const ACUITY = new Set(['acil', 'ivedi', 'planli']);

function s(v, max = 2000) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string') return v.trim().slice(0, max);
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (Array.isArray(v)) return v.map((x) => s(x, Math.max(200, Math.floor(max / Math.max(1, v.length))))).filter(Boolean).join(' ').slice(0, max);
  if (typeof v === 'object') {
    try { return JSON.stringify(v).slice(0, max); } catch { return ''; }
  }
  return '';
}

function arr(v, maxItems = 12) {
  if (Array.isArray(v)) return v.slice(0, maxItems);
  if (v === null || v === undefined || v === '') return [];
  return [v];
}

function pick(obj, keys, fallback) {
  if (!obj || typeof obj !== 'object') return fallback;
  for (const k of keys) {
    if (obj[k] !== undefined && obj[k] !== null) return obj[k];
  }
  return fallback;
}

function normBool(v) {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  if (typeof v === 'string') return /^(true|evet|yes|1|var)$/i.test(v.trim());
  return false;
}

function normPriority(v) {
  const t = s(v, 24).toLocaleLowerCase('tr-TR');
  if (/acil|emergency|immediate|urgent|stat/.test(t)) return 'acil';
  if (/hemen|soon|routine|early|today/.test(t)) return 'hemen';
  if (/opsiyon|optional|consider|later|gerekti/.test(t)) return 'opsiyonel';
  return 'hemen';
}

function normAcuity(v, acilMudahale) {
  const t = s(v, 24).toLocaleLowerCase('tr-TR');
  const cleaned = t.replace('resusitasyon', 'resüsitasyon').replace('planlı', 'planli');
  if (ACUITY.has(cleaned)) {
    if (acilMudahale && cleaned === 'planli') return 'acil';
    return cleaned;
  }
  if (/acil|emergency|urgent|resüs/.test(cleaned)) return 'acil';
  if (/ivedi|same.day|kisa sure|kısa süre/.test(cleaned)) return 'ivedi';
  if (/plan/.test(cleaned)) return acilMudahale ? 'acil' : 'planli';
  return acilMudahale ? 'acil' : 'planli';
}

function normOptionType(v) {
  const t = s(v, 40).toLocaleLowerCase('tr-TR');
  if (/antibiyo/.test(t)) return 'antibiyotik';
  if (/semptom/.test(t)) return 'semptomatik';
  if (/takip|izlem|follow|kontrol/.test(t)) return 'takip';
  if (/tetkik|test|görüntü|goruntu|image/.test(t)) return 'tetkik';
  if (/uyar|dikkat|red.?flag|kırmızı|kirmizi/.test(t)) return 'uyari';
  if (/alternatif|diğer|diger|other|seçenek|secenek/.test(t)) return 'alternatif';
  return 'oneriler';
}

/**
 * Modelin döndürdüğü metinden JSON nesnesi çıkarır.
 */
export function extractJson(text) {
  if (typeof text !== 'string') return null;
  let t = text.replace(/^\uFEFF/, '').trim();
  if (!t) return null;
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) t = fence[1].trim();
  const tryParse = (str) => {
    try {
      return JSON.parse(str);
    } catch {
      try {
        return JSON.parse(str.replace(/,\s*([}\]])/g, '$1').replace(/[\u201c\u201d]/g, '"'));
      } catch {
        return undefined;
      }
    }
  };
  const direct = tryParse(t);
  if (direct && typeof direct === 'object' && !Array.isArray(direct)) return direct;
  for (let start = t.indexOf('{'); start >= 0; start = t.indexOf('{', start + 1)) {
    let depth = 0;
    let inStr = false;
    let esc = false;
    for (let i = start; i < t.length; i++) {
      const ch = t[i];
      if (inStr) {
        if (esc) esc = false;
        else if (ch === '\\') esc = true;
        else if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') inStr = true;
      else if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) {
          const parsed = tryParse(t.slice(start, i + 1));
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
          break;
        }
      }
    }
  }
  return null;
}

/** Planlayıcı çıktısı: yalnızca başlık ve arama sorguları. */
export function normalizePlan(raw, fallbackTitle = '') {
  const r = raw && typeof raw === 'object' ? raw : {};
  const searchQueries = arr(pick(r, ['search_queries', 'queries', 'arama_sorgulari', 'arama_sorguları'], []), 5)
    .map((q) => s(q, 200))
    .filter((q) => q && /[a-zA-Z]/.test(q));
  const uptodateTerms = arr(pick(r, ['uptodate_terms', 'uptodate', 'uptodate_search_terms'], []), 3)
    .map((q) => s(q, 80))
    .filter(Boolean);
  return {
    case_title: s(pick(r, ['case_title', 'baslik', 'başlık', 'title'], fallbackTitle), 90) || fallbackTitle,
    search_queries: searchQueries,
    uptodate_terms: uptodateTerms
  };
}

/**
 * Sade klinik değerlendirme şeması:
 * ozet, on_tani (max 3), acil_mudahale/aciliyet, disposition, skorlar, hemen_adimlar,
 * tetkikler, tedavi, lab_yorumlari, dikkat (max 3), eksik_bilgi (max 3), kaynaklar.
 */
export function isUsableAssessment(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
  const hasOzet = typeof obj.ozet === 'string' && obj.ozet.trim().length > 0;
  const hasDx = Array.isArray(obj.on_tani) && obj.on_tani.some((x) => (typeof x === 'string' && x.trim()) || (x && typeof x === 'object' && String(x.tani || x.name || x.diagnosis || '').trim()));
  const disp = obj.disposition;
  const hasDisp = (typeof disp === 'string' && disp.trim().length > 0) || (disp && typeof disp === 'object' && String(disp.karar || disp.decision || disp.plan || '').trim().length > 0);
  const hasPlan = Array.isArray(obj.simdi_yapilacaklar) && obj.simdi_yapilacaklar.length > 0;
  const hasTx = Array.isArray(obj.tedavi) && obj.tedavi.length > 0;
  return Boolean(hasOzet || hasDx || hasDisp || hasPlan || hasTx);
}

export function normalizeAssessment(raw, sourceCount = 0) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const acilMudahale = normBool(pick(r, ['acil_mudahale', 'acil_müdahale', 'immediate_intervention', 'resuscitation_needed'], false));
  const aciliyet = normAcuity(pick(r, ['aciliyet', 'acuity', 'urgency'], acilMudahale ? 'acil' : 'planli'), acilMudahale);

  const onTani = arr(pick(r, ['on_tani', 'ön_tanı', 'on_tanilar', 'ön_tanılar', 'differentials', 'ayirici_tani', 'tanilar'], []), 3)
    .map((x) => {
      if (typeof x === 'string') {
        return { tani: s(x, 160).replace(/\s*\[[^\]]+\]\s*/g, ' ').trim(), olasilik: '', neden: '' };
      }
      const tani = s(pick(x, ['tani', 'tanı', 'name', 'diagnosis', 'text'], ''), 160).replace(/\s*\[[^\]]+\]\s*/g, ' ').trim();
      const olRaw = s(pick(x, ['olasilik', 'olasılık', 'likelihood', 'probability', 'prob'], ''), 24).toLocaleLowerCase('tr-TR');
      let olasilik = '';
      if (/yüksek|yuksek|high/.test(olRaw)) olasilik = 'yüksek';
      else if (/düşük|dusuk|low/.test(olRaw)) olasilik = 'düşük';
      else if (/orta|moderate|medium/.test(olRaw)) olasilik = 'orta';
      const neden = s(pick(x, ['neden', 'gerekce', 'gerekçe', 'rationale', 'reason', 'why'], ''), 360);
      return { tani, olasilik, neden };
    })
    .filter((x) => x.tani)
    .slice(0, 3);

  // "Şu olsaydı şunu düşünürdük" tarzı koşullu ayırıcı senaryolar; kapalı başlayan açılır bölümde gösterilir.
  const alternatifSenaryolar = arr(pick(r, [
    'alternatif_senaryolar', 'alternatif_senaryolar', 'ek_senaryolar', 'senaryolar',
    'what_if', 'what_if_scenarios', 'if_then_scenarios', 'differential_scenarios', 'hypotheticals'
  ], []), 12)
    .map((x) => {
      if (typeof x === 'string') return { durum: '', dusunce: s(x, 420) };
      return {
        durum: s(pick(x, ['durum', 'senaryo', 'kosul', 'koşul', 'if', 'scenario', 'condition', 'bulgu'], ''), 220),
        dusunce: s(pick(x, ['dusunce', 'düşünce', 'sonuc', 'sonuç', 'then', 'think', 'dusunurduk', 'düşünürdük', 'aciklama', 'açıklama', 'reasoning'], ''), 420)
      };
    })
    .filter((x) => x.durum || x.dusunce)
    .slice(0, 10);

  const dispRaw = pick(r, ['disposition', 'yonlendirme', 'yönlendirme', 'karar', 'plan'], null);
  let disposition = { karar: '', gerekce: '', kriterler: [] };
  if (typeof dispRaw === 'string') {
    disposition = { karar: s(dispRaw, 180), gerekce: '', kriterler: [] };
  } else if (dispRaw && typeof dispRaw === 'object') {
    const kriterler = arr(pick(dispRaw, ['kriterler', 'kriter', 'criteria', 'kosullar', 'koşullar'], []), 3)
      .map((x) => s(x, 180))
      .filter(Boolean)
      .slice(0, 3);
    disposition = {
      karar: s(pick(dispRaw, ['karar', 'decision', 'plan', 'disposition', 'yonlendirme', 'yönlendirme'], ''), 180),
      gerekce: s(pick(dispRaw, ['gerekce', 'gerekçe', 'rationale', 'reason'], ''), 500),
      kriterler
    };
  }
  // Eski şemadan gelen tek alanlı yönlendirmeleri de kabul et
  if (!disposition.karar) {
    const alt = pick(r, ['karar', 'disposition_karari', 'yatis_karari', 'yatış_kararı'], '');
    if (alt) disposition.karar = s(alt, 180);
  }
  // Tutarlılık: taburcu/ayaktan kararında acil_mudahale yoksa aciliyet "planli" olmalı
  let effAciliyet = aciliyet;
  if (!acilMudahale && /taburcu|ayaktan|reçete|recete/i.test(disposition.karar || '') && effAciliyet === 'acil') {
    effAciliyet = 'planli';
  }

  const skorlar = arr(pick(r, ['skorlar', 'skor', 'scores', 'indeksler', 'indices'], []), 4)
    .map((x) => {
      if (typeof x === 'string') return { ad: '', sonuc: '', yorum: s(x, 320), eksik_veri: [] };
      return {
        ad: s(pick(x, ['ad', 'score', 'name', 'skor'], ''), 80),
        amac: s(pick(x, ['amac', 'amaç', 'purpose', 'use', 'what_for', 'kullanim_amaci', 'kullanım_amacı'], ''), 240),
        sonuc: s(pick(x, ['sonuc', 'sonuç', 'puan', 'score', 'value', 'result'], ''), 80),
        yorum: s(pick(x, ['yorum', 'interpretation', 'comment', 'aciklama', 'açıklama'], ''), 360),
        eksik_veri: arr(pick(x, ['eksik_veri', 'eksik_veriler', 'missing', 'missing_data', 'eksik'], []), 4)
          .map((e) => s(e, 120))
          .filter(Boolean)
      };
    })
    .filter((x) => x.ad || x.sonuc || x.yorum)
    .slice(0, 4);

  const simdiYapilacaklar = arr(pick(r, ['simdi_yapilacaklar', 'şimdi_yapılacaklar', 'simdi', 'hemen_adimlar', 'hemen_adımlar', 'hemen_yapilacaklar', 'hemen_yapılacaklar', 'immediate_actions', 'immediate_steps', 'first_steps'], []), 4)
    .map((x) => s(x, 240))
    .filter(Boolean)
    .slice(0, 4);
  const hazirdaBekletilecekler = arr(pick(r, ['hazirda_bekletilecekler', 'hazırda_bekletilecekler', 'hazirda_bekletilecek', 'hazirda_tutulacaklar', 'hazir_beklet', 'standby', 'standby_items', 'prepare_standby'], []), 3)
    .map((x) => s(x, 240))
    .filter(Boolean)
    .slice(0, 3);
  const sonraYapilacaklar = arr(pick(r, ['sonra_yapilacaklar', 'sonra_yapılacaklar', 'sonra', 'sonraki_adimlar', 'sonraki_adımlar', 'later_actions', 'next_steps', 'followup_steps'], []), 3)
    .map((x) => s(x, 240))
    .filter(Boolean)
    .slice(0, 3);

  const konsultasyonlar = arr(pick(r, ['konsultasyonlar', 'konsültasyonlar', 'konsultasyon', 'konsültasyon', 'consultations'], []), 4)
    .map((x) => {
      if (typeof x === 'string') return { bolum: s(x, 120), zamanlama: '', neden: '' };
      return {
        bolum: s(pick(x, ['bolum', 'bölüm', 'department', 'specialty', 'name'], ''), 100),
        zamanlama: s(pick(x, ['zamanlama', 'timing', 'when', 'urgency', 'aciliyet'], ''), 60),
        neden: s(pick(x, ['neden', 'gerekce', 'gerekçe', 'rationale', 'reason', 'endikasyon', 'why'], ''), 320)
      };
    })
    .filter((x) => x.bolum)
    .slice(0, 4);

  const tetkikler = arr(pick(r, ['tetkikler', 'tests', 'workup', 'investigations'], []), 8)
    .map((x) => {
      if (typeof x === 'string') return { tetkik: s(x, 160), amac: '', oncelik: 'hemen' };
      return {
        tetkik: s(pick(x, ['tetkik', 'test', 'name'], ''), 160),
        amac: s(pick(x, ['amac', 'amaç', 'purpose', 'rationale', 'neden'], ''), 260),
        oncelik: normPriority(pick(x, ['oncelik', 'öncelik', 'priority', 'urgency'], 'hemen'))
      };
    })
    .filter((x) => x.tetkik)
    .slice(0, 7);

  const tedavi = arr(pick(r, ['tedavi', 'treatment', 'treatment_plan', 'recete', 'reçete'], []), 5)
    .map((x) => {
      if (typeof x === 'string') return { baslik: 'Tedavi', icerik: s(x, 1200) };
      return {
        baslik: s(pick(x, ['baslik', 'başlık', 'title', 'heading'], 'Tedavi'), 80),
        icerik: s(pick(x, ['icerik', 'içerik', 'content', 'detail', 'details', 'text'], ''), 1200)
      };
    })
    .filter((x) => x.icerik)
    .slice(0, 4);

  // Hekimin kendi klinik kararını destekleyen koşullu/opsiyonel ileri tedavi ve takip önerileri.
  // Bilinçli olarak sabit madde sınırı yoktur; model klinik ihtiyaca göre dilediği kadar yazabilir.
  const ileriTedaviTakip = arr(pick(r, [
    'ileri_tedavi_takip', 'ileri_tedavi_takip_onerileri', 'ileri_tedavi', 'ileri_oneriler', 'ileri_öneriler',
    'takip_onerileri', 'takip_önerileri', 'tedavi_secenekleri', 'tedavi_seçenekleri',
    'advanced_treatment', 'further_management', 'follow_up_plan', 'clinical_options', 'options'
  ], []), 100)
    .map((x) => {
      if (typeof x === 'string') return { baslik: 'Öneri', aciklama: s(x, 900), tur: 'oneriler' };
      return {
        baslik: s(pick(x, ['baslik', 'başlık', 'title', 'heading', 'konu'], 'Öneri'), 120) || 'Öneri',
        aciklama: s(pick(x, ['aciklama', 'açıklama', 'icerik', 'içerik', 'oneri', 'öneri', 'detail', 'details', 'text', 'content', 'description'], ''), 900),
        tur: normOptionType(pick(x, ['tur', 'tür', 'type', 'category', 'kategori'], ''))
      };
    })
    .filter((x) => x.aciklama);

  const labYorumlari = arr(pick(r, ['lab_yorumlari', 'lab_yorumları', 'lab_interpretations', 'labs'], []), 16)
    .map((x) => {
      if (typeof x === 'string') return { parametre: '', deger: '', yorum: s(x, 420), yonlendirme: '' };
      return {
        parametre: s(pick(x, ['parametre', 'parameter', 'test', 'tetkik'], ''), 100),
        deger: s(pick(x, ['deger', 'değer', 'value', 'sonuc', 'sonuç'], ''), 80),
        yorum: s(pick(x, ['yorum', 'interpretation', 'comment'], ''), 420),
        yonlendirme: s(pick(x, ['yonlendirme', 'yönlendirme', 'action', 'next_step', 'recommendation'], ''), 320)
      };
    })
    .filter((x) => x.parametre || x.deger || x.yorum)
    .slice(0, 16);

  const stringList = (keys, maxItems = 3, maxLen = 320) =>
    arr(pick(r, keys, []), maxItems)
      .map((x) => {
        if (typeof x === 'string') return s(x, maxLen);
        if (x && typeof x === 'object') return s(pick(x, ['bulgu', 'uyari', 'uyarı', 'text', 'finding', 'uyari_metni', 'mesaj'], JSON.stringify(x)), maxLen);
        return '';
      })
      .filter(Boolean)
      .slice(0, maxItems);

  const dikkat = stringList(['dikkat', 'kritik_uyarilar', 'kritik_uyarılar', 'uyarilar', 'uyarılar', 'kirmizi_bayraklar', 'kırmızı_bayraklar'], 3, 320);
  const eksikBilgi = stringList(['eksik_bilgi', 'eksik_bilgiler', 'eksik_veri', 'eksik_veriler', 'belirsizlikler'], 3, 300);

  const kaynakRaw = pick(r, ['kaynaklar', 'sources', 'references', 'used_sources'], []);
  const kaynaklar = [...new Set(arr(kaynakRaw, 20).map((x) => Number.parseInt(String(x).replace(/[^\d]/g, ''), 10)).filter((n) => Number.isFinite(n) && n >= 1))]
    .filter((n) => sourceCount <= 0 || n <= sourceCount)
    .sort((a, b) => a - b);

  const result = {
    ozet: s(pick(r, ['ozet', 'özet', 'klinik_ozet', 'klinik_özet', 'summary', 'clinical_summary'], ''), 900),
    on_tani: onTani,
    alternatif_senaryolar: alternatifSenaryolar,
    acil_mudahale: acilMudahale,
    aciliyet: effAciliyet,
    disposition,
    skorlar,
    simdi_yapilacaklar: simdiYapilacaklar,
    hazirda_bekletilecekler: hazirdaBekletilecekler,
    sonra_yapilacaklar: sonraYapilacaklar,
    konsultasyonlar,
    tetkikler,
    tedavi,
    ileri_tedavi_takip: ileriTedaviTakip,
    lab_yorumlari: labYorumlari,
    dikkat,
    eksik_bilgi: eksikBilgi,
    kaynaklar,
    _raw: false
  };
  return sourceCount > 0 ? sanitizeCitationsDeep(result, sourceCount) : result;
}

/**
 * Geçersiz kaynak numaralarını ([n] > kaynak sayısı) metinden temizler; sessizce yanlış kaynağa atıf yapılmasını önler.
 */
function cleanCitationString(text, sourceCount) {
  if (typeof text !== 'string' || !sourceCount) return text;
  return text
    .replace(/\[(\d+(?:\s*[,;]\s*\d+)*)\]/g, (m, nums) => {
      const valid = [...new Set(nums.split(/[,;]/).map((x) => Number.parseInt(x.trim(), 10)).filter((n) => n >= 1 && n <= sourceCount))];
      return valid.length ? `[${valid.join(', ')}]` : '';
    })
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s+([.,;:])/g, '$1')
    .replace(/[ \t]+$/, '');
}

function sanitizeCitationsDeep(value, sourceCount) {
  if (typeof value === 'string') return cleanCitationString(value, sourceCount);
  if (Array.isArray(value)) return value.map((x) => sanitizeCitationsDeep(x, sourceCount));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (k === 'raw_text') { out[k] = v; continue; }
      out[k] = sanitizeCitationsDeep(v, sourceCount);
    }
    return out;
  }
  return value;
}

export function wrapRawAssessment(rawText) {
  return {
    ...normalizeAssessment({}, 0),
    _raw: true,
    raw_text: s(rawText, 20000),
    eksik_bilgi: ['AI yanıtı geçerli JSON olarak ayrıştırılamadı; ham yanıt aşağıda gösteriliyor.']
  };
}
