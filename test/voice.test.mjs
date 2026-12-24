import test from 'node:test';
import assert from 'node:assert/strict';
import { parseVoiceDictation, normalizeVoiceText } from '../shared/voice.mjs';

test('Türkçe sayı sözcüklerini ve ondalıkları normalize eder', () => {
  assert.equal(normalizeVoiceText('Kırk beş yaşında'), '45 yaşında');
  assert.equal(normalizeVoiceText('tansiyonu yüz yirmi seksen'), 'tansiyonu 120 80');
  assert.equal(normalizeVoiceText('ateşi otuz sekiz buçuk'), 'ateşi 38.5');
  assert.equal(normalizeVoiceText('oksijen yüzde doksan altı'), 'oksijen yüzde 96');
  assert.equal(normalizeVoiceText('otuz sekiz nokta beş derece'), '38.5 derece');
});

test('sesli dikte: yaş, cinsiyet, vitaller, öykü ve lab alanlarını doldurur', () => {
  const text = 'Kırk beş yaşında erkek hasta. Ateşi otuz sekiz buçuk, tansiyonu yüz yirmi seksen, nabzı doksan altı, solunum on sekiz, oksijen yüzde doksan altı. İki gündür ateş ve öksürük var, balgam var. Hipertansiyon hastası, düzenli ilaç kullanıyor. Penisilin alerjisi yok. CRP kırk iki, hemoglobin on bir buçuk.';
  const r = parseVoiceDictation(text, { scope: 'initial' });
  assert.equal(r.patientPatch.age, '45');
  assert.equal(r.patientPatch.sex, 'male');
  assert.equal(r.vitals.temp, '38.5');
  assert.equal(r.vitals.sbp, '120');
  assert.equal(r.vitals.dbp, '80');
  assert.equal(r.vitals.hr, '96');
  assert.equal(r.vitals.rr, '18');
  assert.equal(r.vitals.spo2, '96');
  assert.match(r.historyText, /hipertansiyon/i);
  assert.match(r.historyText, /alerji/i);
  assert.match(r.patientPatch.knownDiagnosis, /Hipertansiyon/);
  assert.match(r.labsText, /crp 42/i);
  assert.match(r.labsText, /hemoglobin 11.5/i);
  assert.ok(r.changed.includes('yaş 45'));
  assert.ok(r.changed.includes('TA 120/80'));
});

test('sesli dikte: kadın, gebelik ve vital bulguları ayırır', () => {
  const r = parseVoiceDictation('Yetmiş iki yaşında kadın, gebe değil. Tansiyon 85/50, nabız 118, ateş 36.4, solunum 26, satürasyon 91. Nefes darlığı ve halsizlik var. KOAH ve kalp yetmezliği öyküsü.', { scope: 'initial' });
  assert.equal(r.patientPatch.age, '72');
  assert.equal(r.patientPatch.sex, 'female');
  assert.equal(r.patientPatch.pregnancy, 'yok');
  assert.equal(r.vitals.sbp, '85');
  assert.equal(r.vitals.dbp, '50');
  assert.equal(r.vitals.hr, '118');
  assert.equal(r.vitals.temp, '36.4');
  assert.equal(r.vitals.rr, '26');
  assert.equal(r.vitals.spo2, '91');
  assert.match(r.patientPatch.knownDiagnosis, /KOAH/);
  assert.match(r.patientPatch.knownDiagnosis, /Kalp yetmezliği/);
});

test('takip diktesi vital ve lab değerlerini çıkarır; olmayan alanları zorlamaz', () => {
  const r = parseVoiceDictation('Takip: tansiyon 90 60, nabız 120, laktat 4.2, CRP 86, potasyum 5.8.', { scope: 'followup' });
  assert.equal(r.scope, 'followup');
  assert.equal(r.vitals.sbp, '90');
  assert.equal(r.vitals.dbp, '60');
  assert.equal(r.vitals.hr, '120');
  assert.equal(r.patientPatch.age, undefined); // "tansiyon 90 60" yaş olarak yakalanmamalı
  assert.match(r.labsText, /laktat 4.2/i);
  assert.match(r.labsText, /crp 86/i);
  const empty = parseVoiceDictation('Hasta iyi görünüyor, şikayeti yok.', { scope: 'followup' });
  assert.deepEqual(empty.vitals, {});
  assert.equal(empty.patientPatch.age, undefined);
  assert.ok(empty.normalizedText.length > 10);
});
