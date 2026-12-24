import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readFeedback, recordFeedback, feedbackStatsFor, feedbackBonusForSource, summarizeFeedback } from '../server/feedback.mjs';

test('kaynak puanı kaydedilir, aynı değerlendirme yeniden puanlanınca eski puan değiştirilir', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'klinik-feedback-'));
  const file = path.join(dir, 'feedback.json');
  try {
    assert.deepEqual(readFeedback(file).entries, {});
    recordFeedback(file, {
      entryId: 'entry_abc123', score: 5, specialty: 'acil', setting: 'acil_servis',
      sources: [
        { provider: 'europepmc', org: 'ATS/ERS', kind: 'guideline' },
        { provider: 'nice', org: 'NICE', kind: 'guideline' }
      ]
    });
    let stats = feedbackStatsFor(readFeedback(file), { specialty: 'acil', setting: 'acil_servis' });
    assert.equal(stats.count, 1);
    assert.equal(stats.org['ATS/ERS'].avg, 5);
    assert.equal(stats.org['NICE'].avg, 5);

    // Aynı vaka yeniden 10 puanlanınca eski 5 puan sayılmaz
    recordFeedback(file, {
      entryId: 'entry_abc123', score: 10, specialty: 'acil', setting: 'acil_servis',
      sources: [{ provider: 'europepmc', org: 'ACEP', kind: 'guideline' }]
    });
    const data = readFeedback(file);
    assert.equal(Object.keys(data.entries).length, 1);
    stats = feedbackStatsFor(data, { specialty: 'acil', setting: 'acil_servis' });
    assert.equal(stats.org['ACEP'].avg, 10);
    assert.equal(stats.org['ATS/ERS'], undefined);
    assert.ok(feedbackBonusForSource({ provider: 'europepmc', org: 'ACEP', kind: 'guideline' }, stats) > 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('yüksek puan alan kaynak öne alınır, düşük puan alan geri iter; başka uzmanlık bağlamı karışmaz', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'klinik-feedback-'));
  const file = path.join(dir, 'feedback.json');
  try {
    for (let i = 0; i < 3; i++) {
      recordFeedback(file, {
        entryId: `entry_high_${i}`, score: 10, specialty: 'acil', setting: 'acil_servis',
        sources: [{ provider: 'europepmc', org: 'ACEP', kind: 'guideline' }]
      });
      recordFeedback(file, {
        entryId: `entry_low_${i}`, score: 3, specialty: 'acil', setting: 'acil_servis',
        sources: [{ provider: 'europepmc', org: 'ATS/ERS', kind: 'guideline' }]
      });
      recordFeedback(file, {
        entryId: `entry_chest_${i}`, score: 10, specialty: 'gogus', setting: 'poliklinik',
        sources: [{ provider: 'europepmc', org: 'ATS/ERS', kind: 'guideline' }]
      });
    }
    const data = readFeedback(file);
    const acil = feedbackStatsFor(data, { specialty: 'acil', setting: 'acil_servis' });
    assert.equal(acil.scope, 'context');
    assert.equal(acil.count, 6); // sadece acil bağlamı
    const high = feedbackBonusForSource({ provider: 'europepmc', org: 'ACEP', kind: 'guideline' }, acil);
    const low = feedbackBonusForSource({ provider: 'europepmc', org: 'ATS/ERS', kind: 'guideline' }, acil);
    assert.ok(high > 3.5, `yüksek bonus: ${high}`);
    assert.ok(low < -2, `düşük ceza: ${low}`);

    // Göğüs hastalıkları bağlamında ATS/ERS yüksek puanlıdır
    const gogus = feedbackStatsFor(data, { specialty: 'gogus', setting: 'poliklinik' });
    assert.equal(gogus.scope, 'context');
    assert.ok(feedbackBonusForSource({ provider: 'europepmc', org: 'ATS/ERS', kind: 'guideline' }, gogus) > 5);

    const summary = summarizeFeedback(data, { specialty: 'acil', setting: 'acil_servis' });
    assert.match(summary, /ACEP/);
    assert.match(summary, /ATS\/ERS/);
    assert.match(summary, /yüksek puanlıları öne al/i);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('geçersiz puan reddedilir; hasta metni saklanmaz', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'klinik-feedback-'));
  const file = path.join(dir, 'feedback.json');
  try {
    assert.throws(() => recordFeedback(file, { entryId: 'entry_x1', score: 11, sources: [] }), /1–10/);
    assert.throws(() => recordFeedback(file, { entryId: 'entry_x1', score: 0, sources: [] }), /1–10/);
    recordFeedback(file, { entryId: 'entry_x1', score: 9, specialty: 'acil', setting: 'acil_servis', sources: [{ provider: 'nice', org: 'NICE', kind: 'guideline' }], patientText: 'HASTA GİZLİ BİLGİ' });
    const raw = fs.readFileSync(file, 'utf8');
    assert.ok(!raw.includes('HASTA GİZLİ'));
    assert.ok(!raw.includes('patientText'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
