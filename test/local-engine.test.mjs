import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeTr,
  detectKeywordFlags,
  detectVitalFlags,
  detectAllFlags,
  starterTests,
  fallbackQueries,
  quickTitle
} from '../server/local-engine.mjs';
import { buildFallbackPlanner, buildFallbackAssessment } from '../server/fallback.mjs';
import { interpretLabs } from '../shared/labs.mjs';

test('Türkçe karakter olmadan yazılan semptomlar da tanınır', () => {
  const p = {
    age: 58, sex: 'male',
    vitals: { temp: '36.8', sbp: '105', dbp: '65', hr: '118', rr: '24', spo2: '93' },
    complaints: '2 saattir gogus agrisi, terleme ve nefes darligi var. Kollara yayiliyor.',
    history: 'HT, DM, 20 yil sigara.'
  };
  const flags = detectKeywordFlags(p);
  assert.equal(flags.length, 1);
  assert.equal(flags[0].id, 'acs');
  const tests = starterTests(p).map((t) => t.tetkik).join(' | ');
  assert.match(tests, /EKG/);
  assert.match(tests, /troponin/i);
});

test('olumsuz ifadeler ("nefes darlığı yok") kırmızı bayrak tetiklemez', () => {
  const p = {
    age: 45, sex: 'male',
    vitals: { temp: '38.4', sbp: '118', dbp: '72', hr: '102', rr: '24', spo2: '94' },
    complaints: '2 gündür ateş, öksürük ve sağ yan göğüs ağrısı var. Balgam çıkarıyor, nefes darlığı yok.',
    history: 'Sigara 15 paket-yıl, başka hastalık yok, ilaç alerjisi yok.'
  };
  const flags = detectKeywordFlags(p);
  assert.ok(!flags.some((f) => f.id === 'acs'), 'nefes darlığı yok ifadesi ACS bayrağı üretmemeli');
  const tests = starterTests(p).map((t) => t.tetkik).join(' | ');
  assert.match(tests, /grafisi|BT/i);
});

test('DKA kuralı yalnızca dispne varlığında yanlış tetiklenmez', () => {
  const p = { age: 58, sex: 'male', complaints: 'nefes darlığı ve halsizlik', history: 'DM, HT' };
  const flags = detectKeywordFlags(p);
  assert.ok(!flags.some((f) => f.id === 'dka'));
});

test('vital bulgu kırmızı bayrakları', () => {
  const flags = detectVitalFlags({ age: 70, vitals: { sbp: '82', dbp: '50', hr: '135', rr: '32', spo2: '86', temp: '38.2' } });
  const ids = flags.map((f) => f.id);
  for (const id of ['hypoxemia', 'hypotension', 'arrhythmia', 'respiratory']) assert.ok(ids.includes(id), id);
  assert.ok(!ids.includes('hyperpyrexia'));
});

test('genç infantta ateş kırmızı bayrak', () => {
  const flags = detectVitalFlags({ age: 2, vitals: { temp: '38.3' } });
  assert.ok(flags.some((f) => f.id === 'young-infant-fever'));
});

test('kritik lab değerleri kırmızı bayrak olarak eklenir', () => {
  const labs = interpretLabs('K 6.4, laktat 4.2, Hb 6.2', { sex: 'male' });
  const flags = detectAllFlags({ age: 60 }, '', labs);
  const ids = flags.map((f) => f.id);
  assert.ok(ids.includes('lab-k'));
  assert.ok(ids.includes('lab-lactate'));
  assert.ok(ids.includes('lab-hgb'));
});

test('fallback sorguları semptom ve lablardan üretilir, tüm terimleri tek sorguda birleştirmez', () => {
  const p = { age: 58, sex: 'male', complaints: 'göğüs ağrısı ve nefes darlığı', vitals: { hr: '118' } };
  const q = fallbackQueries(p, '', interpretLabs(''));
  assert.deepEqual(q.slice(0, 2), ['chest pain', 'chest pain dyspnea']);
  const labs = interpretLabs('K 6.4, laktat 4.2, kreatinin 3.1', { sex: 'male' });
  const q2 = fallbackQueries({ age: 60, sex: 'male', complaints: 'halsizlik' }, '', labs);
  assert.ok(q2.some((x) => /hyperkalemia|metabolic acidosis|acute kidney injury/i.test(x)));
});

test('quickTitle baştaki süre ifadesini temizler', () => {
  assert.equal(quickTitle({ age: 58, sex: 'male', complaints: '2 saattir göğüs ağrısı, terleme ve nefes darlığı var.' }), 'göğüs ağrısı · 58E');
  assert.equal(quickTitle({ age: 62, sex: 'male', complaints: 'Sabah kan kusma oldu.' }), 'kan kusma oldu · 62E');
  assert.equal(quickTitle({ age: 62, sex: 'male', complaints: '3 gündür karın ağrısı ve ateş' }), 'karın ağrısı ve ateş · 62E');
});

test('yerel güvenlik modu sade değerlendirme şemasına uygun çıktı üretir', () => {
  const p = {
    age: 58, sex: 'male',
    vitals: { sbp: '105', dbp: '65', hr: '118', rr: '24', spo2: '93' },
    complaints: '2 saattir göğüs ağrısı, terleme ve nefes darlığı var.'
  };
  const planner = buildFallbackPlanner({ patient: p, profile: { specialty: 'acil', setting: 'acil_servis' }, labs: interpretLabs('') });
  assert.ok(Array.isArray(planner.search_queries) && planner.search_queries.length >= 1);
  assert.equal(planner.differentials, undefined);
  const a = buildFallbackAssessment({ patient: p, profile: { specialty: 'acil', setting: 'acil_servis' } });
  assert.equal(a._fallback, true);
  assert.equal(a.acil_mudahale, true);
  assert.equal(a.aciliyet, 'acil');
  assert.ok(a.ozet.length > 20);
  assert.ok(a.on_tani.length >= 1 && a.on_tani.length <= 3);
  assert.ok(a.on_tani[0].tani && a.on_tani[0].olasilik);
  assert.ok(a.tetkikler.length >= 1 && a.tetkikler.length <= 6);
  assert.ok(a.simdi_yapilacaklar.length >= 1 && a.simdi_yapilacaklar.length <= 3);
  assert.ok(Array.isArray(a.hazirda_bekletilecekler) && a.hazirda_bekletilecekler.length >= 1);
  assert.ok(Array.isArray(a.sonra_yapilacaklar) && a.sonra_yapilacaklar.length >= 1);
  assert.ok(a.konsultasyonlar.some((k) => k.bolum === 'Kardiyoloji'));
  assert.ok(a.dikkat.length >= 1 && a.dikkat.length <= 3);
  assert.ok(a.disposition.karar.length > 0);
});

test('sade pnömoni vakasında yerel güvenlik modu aşırı uyarı üretmez', () => {
  const p = {
    age: 45, sex: 'male',
    vitals: { temp: '38.4', sbp: '118', dbp: '72', hr: '102', rr: '24', spo2: '94' },
    complaints: '2 gündür ateş, öksürük ve sağ yan göğüs ağrısı var. Balgam çıkarıyor, nefes darlığı yok.',
    history: 'Başka hastalık yok, ilaç alerjisi yok.'
  };
  const a = buildFallbackAssessment({ patient: p, profile: { specialty: 'acil', setting: 'acil_servis' } });
  assert.equal(a.acil_mudahale, false);
  assert.equal(a.dikkat.length, 0);
  assert.equal(a.on_tani.length, 0);
  assert.ok(a.tetkikler.length <= 6);
});

test('normalizeTr Türkçe karakterleri ASCII katlar', () => {
  assert.equal(normalizeTr('Göğüs Ağrısı, ŞİDDETLİ, Çarpıntı, Ülser'), 'gogus agrisi, siddetli, carpinti, ulser');
});
