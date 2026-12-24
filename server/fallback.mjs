// KlinikRehber — hızlı değerlendirme için yerel güvenlik modu + AI çıktısına yerel uyarı birleştirme.

import { describeProfile } from '../shared/specialties.mjs';
import { interpretLabs } from '../shared/labs.mjs';
import {
  detectAllFlags,
  fallbackQueries,
  englishTerms,
  quickTitle,
  starterTests,
  allTextFor,
  allLabsText,
  patientAge
} from './local-engine.mjs';

const FLAG_LABELS = {
  acs: 'Akut koroner sendrom dışlanmalı',
  'aortic-dissection': 'Aort diseksiyonu dışlanmalı',
  pe: 'Pulmoner emboli dışlanmalı',
  sah: 'Subaraknoid kanama dışlanmalı',
  meningitis: 'Menenjit/sepsis dışlanmalı',
  sepsis: 'Sepsis/septik şok',
  'gi-bleed': 'Gastrointestinal kanama',
  stroke: 'Akut inme',
  anaphylaxis: 'Anafilaksi',
  dka: 'Diyabetik ketoasidoz',
  ectopic: 'Ektopik gebelik',
  torsion: 'Testis torsiyonu',
  'acute-abdomen': 'Akut batın',
  pancreatitis: 'Akut pankreatit',
  'pregnancy-abdomen': 'Obstetrik acil',
  psych: 'Acil psikiyatrik durum',
  'pediatric-dehydration': 'Dehidratasyon/sepsis',
  hypoxemia: 'Hipoksemik solunum yetmezliği',
  hypotension: 'Hipotansiyon/şok',
  arrhythmia: 'Aritmi',
  respiratory: 'Solunum yetmezliği',
  hyperpyrexia: 'Hiperpiroksi',
  hypothermia: 'Hipotermi',
  'young-infant-fever': 'Genç infant ateşi',
  'lab-k': 'Kritik potasyum bozukluğu',
  'lab-na': 'Kritik sodyum bozukluğu',
  'lab-lactate': 'Laktik asidoz',
  'lab-trop': 'Troponin yüksekliği',
  'lab-lipase': 'Belirgin lipaz yüksekliği',
  'lab-hgb': 'Kritik anemi',
  'lab-ph': 'Kritik asit-baz bozukluğu',
  'lab-glu': 'Kritik glukoz bozukluğu'
};

const CONSULT_MAP = {
  acs: ['Kardiyoloji', 'hemen', 'Göğüs ağrısı + iskemik/otonomik bulgular'],
  'aortic-dissection': ['Kalp ve Damar Cerrahisi', 'hemen', 'Aort diseksiyonu şüphesi'],
  pe: ['Göğüs Hastalıkları', 'hemen', 'Pulmoner emboli şüphesi'],
  sah: ['Nöroloji / Beyin Cerrahisi', 'hemen', 'Subaraknoid kanama şüphesi'],
  meningitis: ['Enfeksiyon Hastalıkları', 'hemen', 'Menenjit/sepsis şüphesi'],
  sepsis: ['Enfeksiyon Hastalıkları', 'hemen', 'Sepsis/şok bulguları'],
  'gi-bleed': ['Gastroenteroloji', 'hemen', 'Gastrointestinal kanama'],
  stroke: ['Nöroloji', 'hemen', 'Akut inme bulguları'],
  anaphylaxis: ['Alerji / İmmünoloji', 'gerektiğinde', 'Anafilaksi'],
  dka: ['Endokrinoloji', 'hemen', 'Diyabetik ketoasidoz şüphesi'],
  ectopic: ['Kadın Doğum', 'hemen', 'Ektopik gebelik şüphesi'],
  torsion: ['Üroloji', 'hemen', 'Testis torsiyonu şüphesi'],
  'acute-abdomen': ['Genel Cerrahi', 'hemen', 'Akut batın bulguları'],
  pancreatitis: ['Gastroenteroloji', 'hemen', 'Akut pankreatit şüphesi'],
  'pregnancy-abdomen': ['Kadın Doğum', 'hemen', 'Obstetrik acil'],
  psych: ['Psikiyatri', 'hemen', 'Acil psikiyatrik değerlendirme'],
  'pediatric-dehydration': ['Çocuk Sağlığı', 'hemen', 'Dehidratasyon/sepsis'],
  hypoxemia: ['Göğüs Hastalıkları / Yoğun Bakım', 'hemen', 'Hipoksemik solunum yetmezliği'],
  hypotension: ['Yoğun Bakım', 'hemen', 'Hipotansiyon/şok'],
  arrhythmia: ['Kardiyoloji', 'hemen', 'Aritmi/hemodinamik bozulma'],
  respiratory: ['Yoğun Bakım / Anestezi', 'hemen', 'Solunum yetmezliği'],
  'lab-k': ['Nefroloji', 'hemen', 'Kritik potasyum bozukluğu'],
  'lab-trop': ['Kardiyoloji', 'hemen', 'Troponin yüksekliği'],
  'lab-lactate': ['Yoğun Bakım', 'hemen', 'Laktik asidoz'],
  'lab-hgb': ['Gastroenteroloji / Genel Cerrahi', 'hemen', 'Kritik anemi/kanama'],
  'lab-na': ['Nefroloji', 'hemen', 'Kritik sodyum bozukluğu'],
  'lab-ph': ['Yoğun Bakım', 'hemen', 'Kritik asit-baz bozukluğu'],
  'lab-glu': ['Endokrinoloji', 'hemen', 'Kritik glukoz bozukluğu'],
  'lab-lipase': ['Gastroenteroloji', 'hemen', 'Akut pankreatit']
};

function consultForFlag(f) {
  const c = CONSULT_MAP[f?.id];
  return c ? { bolum: c[0], zamanlama: c[1], neden: c[2] } : null;
}

function flagLabel(f) {
  return FLAG_LABELS[f.id] || f.bulgu || 'Acil durum';
}

function shortVitals(patient = {}) {
  const v = patient.vitals || {};
  const out = [];
  if (String(v.temp || '').trim()) out.push(`T ${v.temp}°C`);
  if (String(v.sbp || '').trim() || String(v.dbp || '').trim()) out.push(`TA ${v.sbp || '?'}/${v.dbp || '?'}`);
  if (String(v.hr || '').trim()) out.push(`NA ${v.hr}/dk`);
  if (String(v.rr || '').trim()) out.push(`SS ${v.rr}/dk`);
  if (String(v.spo2 || '').trim()) out.push(`SpO2 %${v.spo2}`);
  return out.join(', ');
}

function shortPatientLine(patient = {}) {
  const parts = [];
  const age = patientAge(patient);
  if (age !== null) parts.push(`${age} yaş`);
  if (patient.sex === 'female') parts.push(patient.pregnancy === 'var' ? 'kadın (gebe)' : 'kadın');
  else if (patient.sex === 'male') parts.push('erkek');
  return parts.join(' ') || 'Hasta';
}

function shortOzet(patient, profileInfo, flags, labs, isFollowUp, extraText) {
  const vit = shortVitals(patient);
  const complaint = String(patient.complaints || '').replace(/\s+/g, ' ').trim();
  const bits = [];
  let first = `${shortPatientLine(patient)}${vit ? `; ${vit}` : ''}.`;
  if (complaint) first += ` ${complaint.slice(0, 230)}${complaint.length > 230 ? '…' : ''}`;
  bits.push(first);
  if (isFollowUp) {
    const abnormal = (labs.items || []).filter((x) => x.status !== 'normal').slice(0, 5).map((x) => `${x.short || x.name} ${x.displayValue}${x.unit ? ' ' + x.unit : ''}`);
    if (abnormal.length) bits.push(`Takipte öne çıkan değerler: ${abnormal.join(', ')}.`);
    else if (String(extraText || '').trim()) bits.push(`Yeni bilgi: ${String(extraText).replace(/\s+/g, ' ').trim().slice(0, 220)}.`);
  }
  bits.push(
    flags.length
      ? 'Yerel güvenlik motoru acil değerlendirme gerektiren bulgu saptadı; kesin ön tanı, skor ve reçete için AI sağlayıcısını yapılandırın.'
      : 'Yerel güvenlik motorunda kritik uyarı saptanmadı; kısa ön tanı, skor, reçete ve gerekçeli karar için AI sağlayıcısını yapılandırın.'
  );
  return bits.join(' ').slice(0, 850);
}

export function buildFallbackPlanner({ patient = {}, profile = {}, extraText = '', labs = null }) {
  return {
    case_title: quickTitle(patient),
    search_queries: fallbackQueries(patient, extraText, labs),
    uptodate_terms: englishTerms(patient, extraText, labs).slice(0, 3),
    _fallback: true
  };
}

export function buildFallbackAssessment({
  patient = {},
  profile = {},
  previousFollowups = [],
  followupText = '',
  previousAssessment = null,
  isFollowUp = false,
  reason = '',
  sources = []
} = {}) {
  const p = describeProfile(profile);
  const allExtra = [...(previousFollowups || []), followupText].filter(Boolean).join('\n');
  const allText = allTextFor(patient, previousFollowups, followupText);
  const labs = interpretLabs(allLabsText(patient, previousFollowups, followupText), { sex: patient.sex });
  const flags = detectAllFlags(patient, allExtra, labs);
  const criticalFlags = flags.slice(0, 3);
  const acil = flags.length > 0;

  const onTani = [];
  const konsultasyonlar = [];
  for (const f of flags) {
    const label = flagLabel(f);
    if (label && !onTani.some((x) => x.tani === label) && onTani.length < 3) {
      onTani.push({ tani: label, olasilik: onTani.length === 0 ? 'orta' : 'düşük', neden: `${f.bulgu} (kural tabanlı uyarı)` });
    }
    const c = consultForFlag(f);
    if (c && konsultasyonlar.length < 4 && !konsultasyonlar.some((k) => k.bolum === c.bolum)) konsultasyonlar.push({ ...c, neden: `${c.neden} — ${f.bulgu}`.slice(0, 220) });
  }

  const labYorumlari = (labs.items || [])
    .filter((x) => x.status !== 'normal')
    .slice(0, 10)
    .map((x) => ({
      parametre: `${x.name}${x.critical ? ' (KRİTİK)' : ''}`,
      deger: `${x.displayValue}${x.unit ? ' ' + x.unit : ''}${x.status === 'high' ? ' ↑' : x.status === 'low' ? ' ↓' : ' (+)'}`,
      yorum: x.yorum,
      yonlendirme: x.yonlendirme || 'Klinik bağlamla değerlendirin.'
    }));

  const actions = [];
  const dikkat = [];
  for (const f of flags) {
    if (actions.length < 4 && f.action && !actions.includes(f.action)) actions.push(f.action.slice(0, 240));
    if (dikkat.length < 3) dikkat.push(`${f.bulgu}${f.action ? ' → ' + f.action : ''}`.slice(0, 300));
  }
  if (!acil && reason) dikkat.push(reason.slice(0, 300));

  const flagIds = new Set(flags.map((f) => f.id));
  const standby = [];
  const addStandby = (s) => { if (standby.length < 3 && !standby.includes(s)) standby.push(s); };
  if (['respiratory', 'hypoxemia', 'anaphylaxis', 'arrhythmia'].some((id) => flagIds.has(id))) addStandby('Entübasyon seti ve hava yolu ekibi hazırda bekletilsin');
  if (['acs', 'arrhythmia', 'lab-trop'].some((id) => flagIds.has(id))) addStandby('Defibrilatör ve monitör hazırda bekletilsin');
  if (flagIds.has('gi-bleed')) addStandby('Kan ürünü, endoskopi ekibi ve balon tamponadı hazırda bekletilsin');
  if (['sepsis', 'hypotension', 'lab-lactate'].some((id) => flagIds.has(id))) addStandby('Vazoaktif ilaç ve yoğun bakım yatağı hazırda bekletilsin');
  if (['ectopic', 'pregnancy-abdomen', 'acute-abdomen', 'pancreatitis'].some((id) => flagIds.has(id))) addStandby('Ameliyathane/endoskopi ve kan ürünü hazırda bekletilsin');
  if (flagIds.has('anaphylaxis')) addStandby('Adrenalin IM ve hava yolu ekipmanı hazırda bekletilsin');

  const simdiYapilacaklar = acil ? actions.slice(0, 4) : [];
  const sonraYapilacaklar = isFollowUp
    ? ['Klinik yanıtı ve kontrolleri değerlendir']
    : ['Tetkik sonuçlarıyla değerlendirmeyi güncelle'];
  const hazirdaBekletilecekler = standby.slice(0, 3);

  const disposition = acil
    ? {
        karar: p.setting === 'acil_servis' || p.setting === 'yogun_bakim'
          ? 'Acil stabilizasyon ve acil değerlendirme'
          : 'Acil servise yönlendirme / acil değerlendirme',
        gerekce: 'Yerel güvenlik motoru kırmızı bayrak saptadı. Kesin karar için hekim değerlendirmesi gerekir.',
        kriterler: actions.slice(0, 3)
      }
    : {
        karar: p.setting === 'poliklinik' ? 'Ayaktan değerlendirme' : 'Klinik değerlendirme',
        gerekce: 'Yerel güvenlik motorunda kritik uyarı yok. Tetkik sonuçları ve hekim değerlendirmesiyle karar verilmeli.',
        kriterler: []
      };

  const tetkikler = isFollowUp ? [] : starterTests(patient, allExtra).slice(0, 6);

  const ekBilgi = [];
  ekBilgi.push(
    reason ||
      'AI sağlayıcısı yapılandırılmadığı için kısa ön tanı, skor, reçete ve gerekçeli karar üretilmedi. Ayarlar’dan DeepSeek High (OpenCode Go) veya başka bir sağlayıcı seçin.'
  );
  if (!acil) ekBilgi.push('Kılavuza dayalı skor ve tedavi için AI sağlayıcısı gereklidir.');
  if (sources.length && !acil) ekBilgi.push(`${sources.length} literatür kaynağı bulundu; AI etkinleştirildiğinde [n] atıflarıyla kullanılacak.`);

  return {
    ozet: shortOzet(patient, p, flags, labs, isFollowUp, followupText),
    on_tani: onTani,
    alternatif_senaryolar: [],
    acil_mudahale: acil,
    aciliyet: acil ? 'acil' : 'planli',
    disposition,
    skorlar: [],
    simdi_yapilacaklar: simdiYapilacaklar,
    hazirda_bekletilecekler: hazirdaBekletilecekler,
    sonra_yapilacaklar: sonraYapilacaklar,
    konsultasyonlar,
    tetkikler,
    tedavi: [],
    ileri_tedavi_takip: [],
    lab_yorumlari: labYorumlari,
    dikkat: dikkat.slice(0, 3),
    eksik_bilgi: ekBilgi.slice(0, 3),
    kaynaklar: [],
    _fallback: true
  };
}

const GENERIC_OVERLAP_WORDS = new Set(['kritik', 'hasta', 'deger', 'değer', 'yuksek', 'yüksek', 'dusuk', 'düşük', 'normal', 'ciddi', 'belirgin', 'siddetli', 'şiddetli', 'gereken', 'durum', 'bulgu', 'bulgusu', 'hemodinamik', 'klinik', 'değerlendirme', 'degerlendirme']);

function matchedOverlapWords(a, b) {
  const wordsA = [...new Set(String(a).toLocaleLowerCase('tr-TR').match(/[\p{L}\p{N}]{4,}/gu) || [])];
  const wordsB = [...new Set(String(b).toLocaleLowerCase('tr-TR').match(/[\p{L}\p{N}]{4,}/gu) || [])];
  const matched = [];
  for (const wa of wordsA) {
    for (const wb of wordsB) {
      const same = wa === wb || (wa.length >= 6 && wb.length >= 6 && (wa.startsWith(wb.slice(0, 5)) || wb.startsWith(wa.slice(0, 5))));
      if (same) { matched.push(wa); break; }
    }
  }
  return matched;
}
function overlapCount(a, b) {
  return matchedOverlapWords(a, b).length;
}

function collectUsedCitations(assessment, sourceCount) {
  const found = new Set();
  const walk = (v) => {
    if (typeof v === 'string') {
      const re = /\[(\d+(?:\s*[,;]\s*\d+)*)\]/g;
      let m;
      while ((m = re.exec(v))) {
        for (const part of m[1].split(/[,;]/)) {
          const n = Number.parseInt(part.trim(), 10);
          if (n >= 1 && n <= sourceCount) found.add(n);
        }
      }
    } else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') {
      for (const [k, val] of Object.entries(v)) if (k !== 'raw_text') walk(val);
    }
  };
  const { kaynaklar, ...rest } = assessment;
  walk(rest);
  for (const n of kaynaklar || []) if (n >= 1 && n <= sourceCount) found.add(n);
  return [...found].sort((a, b) => a - b);
}

/**
 * AI çıktısında atlanan kritik bulguları dikkat listesine ekler; aciliyeti yükseltir.
 * Abartılı liste üretmez: en fazla 4 kısa uyarı ve yalnızca kural motorunun yakaladığı bulgular.
 */
export function applyLocalSafety(assessment, localFlags = [], sourceCount = 0) {
  const out = { ...assessment };
  out.dikkat = Array.isArray(out.dikkat) ? [...out.dikkat] : [];
  out.simdi_yapilacaklar = Array.isArray(out.simdi_yapilacaklar) ? [...out.simdi_yapilacaklar] : (Array.isArray(out.hemen_adimlar) ? [...out.hemen_adimlar] : []);
  out.hazirda_bekletilecekler = Array.isArray(out.hazirda_bekletilecekler) ? [...out.hazirda_bekletilecekler] : [];
  out.sonra_yapilacaklar = Array.isArray(out.sonra_yapilacaklar) ? [...out.sonra_yapilacaklar] : [];
  out.konsultasyonlar = Array.isArray(out.konsultasyonlar) ? [...out.konsultasyonlar] : [];
  out.eksik_bilgi = Array.isArray(out.eksik_bilgi) ? [...out.eksik_bilgi] : [];
  out.on_tani = Array.isArray(out.on_tani) ? [...out.on_tani] : [];
  out.disposition = out.disposition && typeof out.disposition === 'object' ? { ...out.disposition, kriterler: Array.isArray(out.disposition.kriterler) ? [...out.disposition.kriterler] : [] } : { karar: '', gerekce: '', kriterler: [] };

  const onTaniText = () => out.on_tani.map((x) => (typeof x === 'string' ? x : `${x.tani || ''} ${x.neden || ''}`)).join(' ');
  const added = [];
  const hayBase = () => `${out.dikkat.join(' ')} ${out.disposition.karar} ${out.disposition.gerekce} ${onTaniText()} ${out.ozet || ''} ${out.simdi_yapilacaklar.join(' ')} ${out.konsultasyonlar.map((k) => `${k.bolum || ''} ${k.neden || ''}`).join(' ')}`;
  for (const f of localFlags) {
    const matched = matchedOverlapWords(f.bulgu, hayBase());
    const covered = matched.length >= 2 || matched.some((w) => w.length >= 6 && !GENERIC_OVERLAP_WORDS.has(w));
    if (!covered) {
      added.push(f);
      if (out.simdi_yapilacaklar.length < 4 && f.action && !out.simdi_yapilacaklar.includes(f.action)) {
        out.simdi_yapilacaklar.unshift(f.action.slice(0, 240));
      }
      if (out.dikkat.length < 4) {
        out.dikkat.push(`Yerel güvenlik: ${f.bulgu}${f.action ? ' → ' + f.action : ''}`.slice(0, 320));
      }
    }
  }
  // Eklenen yerel uyarılar için gerekli konsültasyonu da görünür kıl
  for (const f of added) {
    const c = consultForFlag(f);
    if (!c || out.konsultasyonlar.length >= 4) continue;
    const key = c.bolum.toLocaleLowerCase('tr-TR').split(' ')[0];
    const exists = out.konsultasyonlar.some((k) => String(k.bolum || '').toLocaleLowerCase('tr-TR').includes(key));
    if (!exists) out.konsultasyonlar.push({ ...c, neden: `${c.neden} — ${f.bulgu}`.slice(0, 220) });
  }
  if (localFlags.length) {
    if (out.aciliyet === 'planli' || out.aciliyet === 'ivedi') out.aciliyet = 'acil';
    if (added.length && /taburcu|ayaktan|reçete|recete|poliklinik/i.test(out.disposition.karar || '')) {
      out.disposition.karar = 'Acil değerlendirme gerekli (yerel güvenlik uyarısı)';
      out.disposition.gerekce = `${out.disposition.gerekce || ''} Yerel güvenlik motoru kırmızı bayrak saptadı; taburcu öncesi değerlendirilmeli.`.trim().slice(0, 520);
    }
    if (added.length && !out._fallback) {
      out.eksik_bilgi = [...new Set([...out.eksik_bilgi, 'Yerel güvenlik motoru ek uyarı ekledi; hekim değerlendirmesiyle doğrulanmalı.'])].slice(0, 3);
    }
  }
  out.kaynaklar = collectUsedCitations(out, sourceCount);
  return { assessment: out, added };
}
