// KlinikRehber — AI'dan bağımsız, deterministik yerel skor hesaplamaları.
// Boş bırakılan alanlar normal kabul edilir (kullanıcı tercihi).

import { interpretLabs } from '../shared/labs.mjs';
import { clinicalText, patientAge, vitalsOf } from './local-engine.mjs';

const CONFUSION_RE = /konf[üu]zyon|bilin[çc] bulan|deliryum|dezoryant|oryante degil|ensefalopati|mental durum bozuk|mental durumda bozulma/;

function hasConfusion(txt) {
  return CONFUSION_RE.test(txt);
}

function normAd(s) {
  return String(s || '').toLocaleLowerCase('tr-TR');
}

export function calculateLocalScores({ patient = {}, labsText = '', extraText = '' } = {}) {
  const txt = clinicalText(patient, extraText);
  const v = vitalsOf(patient);
  const labs = interpretLabs(labsText, { sex: patient.sex });
  const by = Object.fromEntries(labs.items.map((x) => [x.key, x]));
  const age = patientAge(patient);
  const out = [];

  // ——— CURB-65 (pnömoni bağlamı) —————————————————————————
  const curbRelevant = /pn[oö]moni|pneumonia|\bcap\b|curb|balgam|oksuruk/.test(txt);
  if (curbRelevant) {
    const confusion = hasConfusion(txt);
    const ureaHigh = by.urea ? by.urea.value > 43 : by.bun ? by.bun.value > 19 : false;
    const rrHigh = v.rr !== null && v.rr >= 30;
    const bpLow = (v.sbp !== null && v.sbp < 90) || (v.dbp !== null && v.dbp <= 60);
    const age65 = age !== null && age >= 65;
    const score = [confusion, ureaHigh, rrHigh, bpLow, age65].filter(Boolean).length;
    const risk = score === 0
      ? 'Düşük risk; ayaktan tedavi değerlendirilebilir.'
      : score === 1
        ? 'Düşük-orta risk; ayaktan tedavi/genel durum değerlendirmesi.'
        : score === 2
          ? 'Orta risk; kısa gözlem veya yatış değerlendirilmeli.'
          : 'Yüksek risk; yatış ve yakın/yoğun değerlendirme gerekir.';
    const missing = [];
    if (age === null) missing.push('yaş');
    if (!by.urea && !by.bun) missing.push('üre/BUN');
    if (v.rr === null) missing.push('solunum sayısı');
    if (v.sbp === null && v.dbp === null) missing.push('tansiyon');
    const crit = [];
    if (confusion) crit.push('konfüzyon');
    if (ureaHigh) crit.push('üre/BUN yüksek');
    if (rrHigh) crit.push('SS ≥30');
    if (bpLow) crit.push('TA düşük');
    if (age65) crit.push('yaş ≥65');
    out.push({
      ad: 'CURB-65',
      amac: 'Toplum kökenli pnömonide 30 günlük mortalite riskini tahmin eder; ayaktan tedavi/yatış kararını destekler.',
      sonuc: `${score} puan`,
      yorum: `${risk}${crit.length ? ` Kriterler: ${crit.join(', ')}.` : ''}${missing.length ? ` Girilmeyen kriterler normal kabul edildi (${missing.join(', ')}).` : ''}`.slice(0, 360),
      eksik_veri: [],
      dogrulandi: true,
      yerel: true
    });
  }

  // ——— qSOFA (enfeksiyon/sepsis bağlamı) —————————————————
  const qRelevant = /sepsis|septik|enfeksiyon|ates|fever|piyelonefrit|idrar yolu|pn[oö]moni|pneumonia/.test(txt);
  if (qRelevant) {
    const rrHigh = v.rr !== null && v.rr >= 22;
    const sbpLow = v.sbp !== null && v.sbp <= 100;
    const mental = hasConfusion(txt);
    const score = [rrHigh, sbpLow, mental].filter(Boolean).length;
    const missing = [];
    if (v.rr === null) missing.push('solunum sayısı');
    if (v.sbp === null) missing.push('tansiyon');
    out.push({
      ad: 'qSOFA',
      amac: 'Enfeksiyon şüphesinde kötü prognozu hızlı tarar; sepsis tanısı koydurmaz, klinik değerlendirmeyi destekler.',
      sonuc: `${score} puan`,
      yorum: `${score >= 2 ? 'Yüksek risk; sepsis açısından acil değerlendirme.' : 'Düşük risk; sepsis dışlanması klinik değerlendirmeye bağlı.'}${missing.length ? ' Girilmeyen kriterler normal kabul edildi.' : ''}`,
      eksik_veri: [],
      dogrulandi: true,
      yerel: true
    });
  }

  // ——— Şok indeksi (HR / SBP) ————————————————————————————
  if (v.hr !== null && v.sbp !== null && v.sbp > 0) {
    const si = v.hr / v.sbp;
    const relevant = si >= 0.9 || /kanama|sepsis|[şs]ok|koroner|stemi|acs|dehidratasyon|hipovolemi|bay[ıi]lma|senkop/.test(txt);
    if (relevant) {
      out.push({
        ad: 'Şok indeksi',
        amac: 'Nabız / sistolik TA oranıyla hipoperfüzyon ve şok riskini hızlı tarar; dolaşım değerlendirmesini destekler.',
        sonuc: `${si.toFixed(2)} (${v.hr}/${v.sbp})`,
        yorum: si >= 1.0
          ? '1.0 üzeri: hipoperfüzyon/şok riski artmış; resüsitasyon ve yakın izlem.'
          : '1.0 altı; klinik bağlamla birlikte değerlendirilmeli.',
        eksik_veri: [],
        dogrulandi: true,
        yerel: true
      });
    }
  }

  return out.slice(0, 4);
}

function scoreMatches(ad, name) {
  const n = normAd(name);
  if (ad === 'CURB-65') return /curb/.test(n);
  if (ad === 'qSOFA') return /qsofa/.test(n);
  if (ad === 'Şok indeksi') return /[şs]ok indeksi|shock index/.test(n);
  return normAd(ad) === n;
}

/**
 * Yerel doğrulanmış puanları AI skorlarıyla birleştirir: aynı skor varsa puanı yerel puanla düzeltir,
 * yoksa listeye ekler. Böylece AI'ın hatalı skor hesabı ekrana yansımaz.
 */
export function mergeLocalScores(assessment, localScores = []) {
  if (!localScores?.length) return assessment;
  const out = { ...assessment, skorlar: Array.isArray(assessment.skorlar) ? assessment.skorlar.map((s) => ({ ...s })) : [] };
  for (const ls of localScores) {
    const idx = out.skorlar.findIndex((s) => scoreMatches(ls.ad, s.ad));
    if (idx >= 0) {
      const existing = out.skorlar[idx];
      out.skorlar[idx] = {
        ...existing,
        ad: existing.ad || ls.ad,
        amac: ls.amac || existing.amac || '',
        sonuc: ls.sonuc,
        yorum: `${ls.yorum}${existing.yorum ? ' ' + existing.yorum : ''}`.slice(0, 420),
        eksik_veri: [],
        dogrulandi: true,
        yerel: true
      };
    } else if (out.skorlar.length < 4) {
      out.skorlar.unshift(ls);
    }
  }
  out.skorlar = out.skorlar.slice(0, 4);
  return out;
}
