import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateLocalScores, mergeLocalScores } from '../server/scores.mjs';

test('CURB-65, qSOFA ve şok indeksi verilerden doğru hesaplanır', () => {
  const patient = {
    age: '72', sex: 'male',
    vitals: { temp: '38.6', sbp: '85', dbp: '50', hr: '120', rr: '30', spo2: '89' },
    complaints: 'Ateş, balgam ve öksürük var; pnömoni düşünülüyor. Hasta konfüzyonda.',
    history: ''
  };
  const scores = calculateLocalScores({ patient, labsText: 'üre 60, kreatinin 1.4', extraText: '' });
  const by = Object.fromEntries(scores.map((s) => [s.ad, s]));
  assert.equal(by['CURB-65'].sonuc, '5 puan');
  assert.equal(by['CURB-65'].dogrulandi, true);
  assert.match(by['CURB-65'].yorum, /Yüksek risk|yüksek/i);
  assert.equal(by['qSOFA'].sonuc, '3 puan');
  assert.equal(by['Şok indeksi'].sonuc, '1.41 (120/85)');
  assert.match(by['Şok indeksi'].yorum, /1\.0 üzeri/);
});

test('boş bırakılan alanlar normal kabul edilerek puanlanır', () => {
  const scores = calculateLocalScores({ patient: { complaints: '2 gündür öksürük ve balgam, pnömoni ön planda.' }, labsText: '', extraText: '' });
  const by = Object.fromEntries(scores.map((s) => [s.ad, s]));
  assert.equal(by['CURB-65'].sonuc, '0 puan');
  assert.equal(by['qSOFA'].sonuc, '0 puan');
  assert.equal(by['Şok indeksi'], undefined);
  assert.match(by['CURB-65'].yorum, /Düşük risk/i);
  assert.match(by['CURB-65'].yorum, /normal kabul/i);
});

test('CURB-65 tek kriter (yaş ≥65) ve hipotansiyon eşiği', () => {
  const p1 = { age: '70', complaints: 'pnömoni' };
  const s1 = calculateLocalScores({ patient: p1, labsText: '' });
  assert.equal(s1.find((s) => s.ad === 'CURB-65').sonuc, '1 puan');
  const p2 = { age: '40', vitals: { sbp: '88', dbp: '55' }, complaints: 'pnömoni' };
  const s2 = calculateLocalScores({ patient: p2, labsText: '' });
  assert.equal(s2.find((s) => s.ad === 'CURB-65').sonuc, '1 puan');
  const p3 = { age: '40', complaints: 'pnömoni', history: 'KOAH' };
  const s3 = calculateLocalScores({ patient: p3, labsText: 'BUN 24' });
  assert.equal(s3.find((s) => s.ad === 'CURB-65').sonuc, '1 puan');
});

test('olumsuz ifadeler ("konfüzyon yok") puanı artırmaz', () => {
  const p = { age: '70', vitals: { rr: '24', sbp: '120' }, complaints: 'pnömoni var, konfüzyon yok.' };
  const curb = calculateLocalScores({ patient: p, labsText: '' }).find((s) => s.ad === 'CURB-65');
  assert.equal(curb.sonuc, '1 puan'); // sadece yaş
});

test('mergeLocalScores AI’ın hatalı puanını yerel doğrulanmış puanla düzeltir', () => {
  const assessment = {
    skorlar: [
      { ad: 'CURB-65', sonuc: '3 puan', yorum: 'Orta risk', eksik_veri: ['BUN'] },
      { ad: 'CRB-65', sonuc: '1 puan', yorum: 'x', eksik_veri: [] }
    ]
  };
  const local = [
    { ad: 'CURB-65', sonuc: '1 puan', yorum: 'Düşük-orta risk.', eksik_veri: [], dogrulandi: true, yerel: true },
    { ad: 'qSOFA', sonuc: '0 puan', yorum: 'Düşük risk.', eksik_veri: [], dogrulandi: true, yerel: true }
  ];
  const merged = mergeLocalScores(assessment, local);
  const curb = merged.skorlar.find((s) => s.ad === 'CURB-65');
  assert.equal(curb.sonuc, '1 puan');
  assert.equal(curb.dogrulandi, true);
  assert.deepEqual(curb.eksik_veri, []);
  assert.match(curb.yorum, /Düşük-orta risk/);
  assert.ok(merged.skorlar.some((s) => s.ad === 'qSOFA' && s.dogrulandi));
  // orijinal nesne değiştirilmez
  assert.equal(assessment.skorlar[0].sonuc, '3 puan');
});
