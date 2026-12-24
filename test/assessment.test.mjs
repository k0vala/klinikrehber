import test from 'node:test';
import assert from 'node:assert/strict';
import { extractJson, normalizePlan, normalizeAssessment, isUsableAssessment, wrapRawAssessment } from '../server/assessment.mjs';
import { applyLocalSafety } from '../server/fallback.mjs';
import { cleanQueries, extractConceptTerms, normalizeCustomSources } from '../server/literature.mjs';

test('extractJson düz, kod bloklu ve açıklamalı yanıtları çıkarır', () => {
  assert.deepEqual(extractJson('{"a":1}'), { a: 1 });
  assert.deepEqual(extractJson('```json\n{"a": 2}\n```'), { a: 2 });
  const mixed = 'İşte yanıt:\n```json\n{"acil_mudahale": true, "kaynaklar": [1,2,]}\n```\nUmarım yardımcı olur.';
  assert.deepEqual(extractJson(mixed), { acil_mudahale: true, kaynaklar: [1, 2] });
  assert.equal(extractJson('geçerli json yok'), null);
  assert.equal(extractJson(''), null);
});

test('normalizePlan yalnızca başlık, sorgular ve UpToDate terimlerini döndürür', () => {
  const p = normalizePlan({
    case_title: 'Pnömoni — 45 yaş erkek',
    search_queries: ['community acquired pneumonia guideline', '  ', 123, 'pneumonia CURB-65', 'pneumonia antibiotic treatment'],
    uptodate_terms: ['pneumonia', 'CAP'],
    differentials: [{ name: 'yok sayılır' }]
  }, 'Yedek');
  assert.equal(p.case_title, 'Pnömoni — 45 yaş erkek');
  assert.deepEqual(p.search_queries, ['community acquired pneumonia guideline', 'pneumonia CURB-65', 'pneumonia antibiotic treatment']);
  assert.deepEqual(p.uptodate_terms, ['pneumonia', 'CAP']);
  assert.equal(p.differentials, undefined);
  assert.equal(normalizePlan({}, 'Yedek').case_title, 'Yedek');
});

test('normalizeAssessment sade şemayı doldurur, ön tanı ve aksiyonları yapılandırır, kaynakları filtreler', () => {
  const a = normalizeAssessment({
    ozet: 'Kısa özet [1]',
    on_tani: [
      { tani: 'Toplum kökenli pnömoni', olasilik: 'yüksek', neden: 'Ateş, öksürük, fokal ral' },
      { tani: 'Viral alt solunum yolu enfeksiyonu', olasilik: 'orta', neden: 'Grip benzeri seyir' },
      'Bronşit',
      'Fazla tanı'
    ],
    acil_mudahale: false,
    aciliyet: 'acil', // taburcu kararıyla çelişiyor -> planli'ye çekilmeli
    disposition: { karar: 'Taburcu + reçete', gerekce: 'CURB-65 düşük [1]', kriterler: ['Stabil vital', 'Oral alım iyi', 'Takip uyumu', 'Fazla kriter'] },
    skorlar: [{ ad: 'CURB-65', sonuc: '1 puan', yorum: 'Düşük risk', eksik_veri: ['BUN'] }, { ad: 'İkinci', sonuc: '2', yorum: 'x' }, { ad: 'Üç', sonuc: '3', yorum: 'x' }, { ad: 'Dört', sonuc: '4', yorum: 'x' }, { ad: 'Beş', sonuc: '5', yorum: 'x' }],
    simdi_yapilacaklar: ['a', 'b', 'c', 'd', 'fazla'],
    hazirda_bekletilecekler: ['entübasyon seti', 'x', 'y', 'fazla'],
    sonra_yapilacaklar: ['troponin 1-3 saat', 'EKO', 'x', 'fazla'],
    konsultasyonlar: [{ bolum: 'Kardiyoloji', zamanlama: 'hemen', neden: 'Troponin yüksekliği ve ST değişikliği' }, 'Nöroloji', { bolum: '' }],
    tetkikler: Array.from({ length: 9 }, (_, i) => ({ tetkik: `Test ${i + 1}`, amac: 'amaç', oncelik: i === 0 ? 'acil' : i === 1 ? 'optional' : 'hemen' })),
    tedavi: [{ baslik: 'Reçete', icerik: '**Amoksisilin** 1 g 3x1 5 gün [1]' }, { baslik: 'İzlem', icerik: '48-72 saat' }],
    lab_yorumlari: [{ parametre: 'K', deger: '6.4 ↑', yorum: 'Hiperkalemi', yonlendirme: 'EKG' }],
    dikkat: ['Kritik K', 'Uyarı 2', 'Uyarı 3', 'Uyarı 4'],
    eksik_bilgi: ['BUN/üre', 'Bilinç durumu', 'PA grafi', 'Fazla'],
    kaynaklar: [1, 2, 99, '3']
  }, 3);
  assert.equal(a.ozet, 'Kısa özet [1]');
  assert.equal(a.on_tani.length, 3);
  assert.deepEqual(a.on_tani[0], { tani: 'Toplum kökenli pnömoni', olasilik: 'yüksek', neden: 'Ateş, öksürük, fokal ral' });
  assert.equal(a.on_tani[1].olasilik, 'orta');
  assert.deepEqual(a.on_tani[2], { tani: 'Bronşit', olasilik: '', neden: '' });
  assert.equal(a.acil_mudahale, false);
  assert.equal(a.aciliyet, 'planli');
  assert.equal(a.disposition.karar, 'Taburcu + reçete');
  assert.equal(a.disposition.kriterler.length, 3);
  assert.equal(a.skorlar.length, 4);
  assert.equal(a.simdi_yapilacaklar.length, 4);
  assert.equal(a.hazirda_bekletilecekler.length, 3);
  assert.equal(a.sonra_yapilacaklar.length, 3);
  assert.equal(a.konsultasyonlar.length, 2);
  assert.equal(a.konsultasyonlar[0].bolum, 'Kardiyoloji');
  assert.equal(a.konsultasyonlar[0].zamanlama, 'hemen');
  assert.equal(a.tetkikler.length, 7);
  assert.equal(a.tetkikler[0].oncelik, 'acil');
  assert.equal(a.tetkikler[1].oncelik, 'opsiyonel');
  assert.equal(a.tedavi.length, 2);
  assert.equal(a.lab_yorumlari.length, 1);
  assert.equal(a.dikkat.length, 3);
  assert.equal(a.eksik_bilgi.length, 3);
  assert.deepEqual(a.kaynaklar, [1, 2, 3]);
  assert.equal(a._raw, false);
  // kaynak sayısı 1 ise 2 ve 3 düşer
  assert.deepEqual(normalizeAssessment({ kaynaklar: [1, 2] }, 1).kaynaklar, [1]);
  // boş nesne güvenli varsayılanlar
  const c = normalizeAssessment({}, 0);
  assert.equal(c.acil_mudahale, false);
  assert.equal(c.aciliyet, 'planli');
  assert.deepEqual(c.tetkikler, []);
  assert.deepEqual(c.simdi_yapilacaklar, []);
  assert.deepEqual(c.konsultasyonlar, []);
  // acil_mudahale true -> aciliyet acil
  assert.equal(normalizeAssessment({ acil_mudahale: true }, 0).aciliyet, 'acil');
  // eski alan adları da kabul edilir
  const old = normalizeAssessment({ hemen_adimlar: ['eski adım'], konsultasyon: [{ bolum: 'Kardiyoloji', zamanlama: 'hemen', gerekce: 'troponin' }] }, 0);
  assert.deepEqual(old.simdi_yapilacaklar, ['eski adım']);
  assert.equal(old.konsultasyonlar[0].neden, 'troponin');
});

test('geçersiz kaynak numaraları metinden temizlenir', () => {
  const a = normalizeAssessment({
    ozet: 'Kısa özet [1][9] ve [2, 7].',
    on_tani: [{ tani: 'Pnömoni', olasilik: 'yüksek', neden: 'Ateş [3] ve uydurma [12]' }],
    tedavi: [{ baslik: 'Reçete', icerik: '**Amoksisilin** [1, 2, 99]' }],
    kaynaklar: [1, 9]
  }, 3);
  assert.equal(a.ozet, 'Kısa özet [1] ve [2].');
  assert.equal(a.on_tani[0].neden, 'Ateş [3] ve uydurma');
  assert.equal(a.tedavi[0].icerik, '**Amoksisilin** [1, 2]');
  assert.deepEqual(a.kaynaklar, [1]);
});

test('wrapRawAssessment ham yanıtı korur', () => {
  const a = wrapRawAssessment('Düz metin yanıt [1]');
  assert.equal(a._raw, true);
  assert.equal(a.raw_text, 'Düz metin yanıt [1]');
  assert.ok(a.eksik_bilgi.length);
});

test('applyLocalSafety taburcu kararını güvenlik uyarısıyla düzeltir, listeyi şişirmez', () => {
  const base = normalizeAssessment({
    ozet: 'Hasta iyi görünüyor.',
    acil_mudahale: false,
    aciliyet: 'planli',
    disposition: { karar: 'Taburcu + reçete', gerekce: 'Klinik iyi.', kriterler: [] },
    dikkat: [],
    eksik_bilgi: [],
    kaynaklar: []
  }, 2);
  const flags = [{ id: 'acs', bulgu: 'Göğüs ağrısı + terleme', gerekce: 'Akut koroner sendrom dışlanmalı', action: 'EKG ve troponin', seviye: 'acil' }];
  const { assessment, added } = applyLocalSafety(base, flags, 2);
  assert.equal(added.length, 1);
  assert.equal(assessment.aciliyet, 'acil');
  assert.match(assessment.disposition.karar, /Acil değerlendirme/);
  assert.ok(assessment.dikkat.some((d) => /Göğüs ağrısı/.test(d)));
  assert.ok(assessment.dikkat.length <= 4);
  assert.ok(assessment.simdi_yapilacaklar.some((x) => /EKG ve troponin/.test(x)));
  assert.ok(assessment.konsultasyonlar.some((k) => k.bolum === 'Kardiyoloji' && k.zamanlama === 'hemen'));
  assert.ok(assessment.konsultasyonlar.length <= 4);
  // Zaten kapsanmışsa tekrar eklemez
  const second = applyLocalSafety(assessment, flags, 2);
  assert.equal(second.added.length, 0);
});

test('cleanQueries tekrarları temizler ve sınırlar', () => {
  const q = cleanQueries(['  chest pain guideline ', 'CHEST PAIN GUIDELINE', '', 123, 'a', 'b', 'c', 'd']);
  assert.equal(q.length, 5);
  assert.equal(q[0], 'chest pain guideline');
  assert.ok(!q.includes('CHEST PAIN GUIDELINE'));
});

test('extractConceptTerms genel kelimeleri atar', () => {
  assert.deepEqual(extractConceptTerms('Upper gastrointestinal bleeding treatment guideline systematic review'), ['upper', 'gastrointestinal', 'bleeding']);
  assert.deepEqual(extractConceptTerms('chest pain'), ['chest', 'pain']);
});

test('normalizeCustomSources güvenli kaynak nesneleri üretir', () => {
  const list = normalizeCustomSources([
    { title: '<b>UpToDate</b> özeti', sourceType: 'Klinik başvuru (UpToDate)', org: 'UpToDate', year: '2026', url: 'javascript:alert(1)', abstract: 'Özet metni' },
    { title: '', abstract: 'yok' },
    { title: 'İkinci', url: 'https://example.org/x', abstract: 'metin' }
  ]);
  assert.equal(list.length, 2);
  assert.equal(list[0].provider, 'clinician');
  assert.equal(list[0].title, 'UpToDate özeti');
  assert.equal(list[0].url, '');
  assert.equal(list[1].url, 'https://example.org/x');
});

test('isUsableAssessment boş/alakasız JSON ile gerçek değerlendirmeyi ayırır', () => {
  assert.equal(isUsableAssessment(null), false);
  assert.equal(isUsableAssessment({}), false);
  assert.equal(isUsableAssessment({ error: 'rate limit' }), false);
  assert.equal(isUsableAssessment({ ozet: 'Kısa özet', on_tani: [], disposition: {} }), true);
  assert.equal(isUsableAssessment({ on_tani: [{ tani: 'Pnömoni' }] }), true);
  assert.equal(isUsableAssessment(normalizeAssessment({ ozet: 'x', disposition: { karar: 'Taburcu' } }, 0)), true);
});

test('ileri_tedavi_takip sabit sınır olmadan normalize edilir; senaryolar ve skor amacı korunur', () => {
  const options = Array.from({ length: 9 }, (_, i) => ({
    baslik: `Seçenek ${i + 1}`,
    aciklama: `Koşullu öneri ${i + 1}`,
    tur: i === 0 ? 'antibiyotik' : i === 1 ? 'semptomatik' : i === 2 ? 'takip' : i === 3 ? 'bilinmeyen' : 'alternatif'
  }));
  const a = normalizeAssessment({
    ileri_tedavi_takip: options,
    alternatif_senaryolar: [
      { durum: 'Ateş 39°C üzeri olsaydı', dusunce: 'Bakteriyel pnömoni düşünürdük.' },
      { durum: '', dusunce: 'Yalnızca düşünce metni de kabul edilir.' }
    ],
    skorlar: [{ ad: 'CURB-65', amac: 'Pnömonide mortalite riskini tahmin eder.', sonuc: '1 puan', yorum: 'Düşük risk.', eksik_veri: [] }]
  }, 0);
  assert.equal(a.ileri_tedavi_takip.length, 9); // bilinçli olarak kırpılmaz
  assert.equal(a.ileri_tedavi_takip[0].tur, 'antibiyotik');
  assert.equal(a.ileri_tedavi_takip[1].tur, 'semptomatik');
  assert.equal(a.ileri_tedavi_takip[2].tur, 'takip');
  assert.equal(a.ileri_tedavi_takip[3].tur, 'oneriler');
  assert.equal(a.ileri_tedavi_takip[0].baslik, 'Seçenek 1');
  assert.equal(a.alternatif_senaryolar.length, 2);
  assert.equal(a.alternatif_senaryolar[0].durum, 'Ateş 39°C üzeri olsaydı');
  assert.match(a.alternatif_senaryolar[0].dusunce, /Bakteriyel pnömoni/);
  assert.equal(a.alternatif_senaryolar[1].dusunce, 'Yalnızca düşünce metni de kabul edilir.');
  assert.equal(a.skorlar[0].amac, 'Pnömonide mortalite riskini tahmin eder.');
});
