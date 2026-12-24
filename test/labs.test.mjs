import test from 'node:test';
import assert from 'node:assert/strict';
import { interpretLabs, normalizeLabText, referenceRange, LAB_TESTS } from '../shared/labs.mjs';

test('normalizeLabText Türkçe binlik ve ondalık ayraçlarını çevirir', () => {
  assert.equal(normalizeLabText('WBC 14.200, CRP 86,5'), 'wbc 14200, crp 86.5');
});

test('temel laboratuvar değerlerini tanır ve yönünü belirler', () => {
  const { items, counts } = interpretLabs('WBC 14.2, Hb 11.8 g/dL, Hgb 9.5, PLT 320000, CRP 86 mg/L, K 6.2, Na 118', { sex: 'male' });
  const by = Object.fromEntries(items.map((x) => [x.key, x]));
  assert.equal(by.wbc.status, 'high');
  assert.equal(by.wbc.value, 14.2);
  assert.equal(by.hgb.status, 'low'); // son değer (9.5) geçerli
  assert.equal(by.plt.value, 320);
  assert.equal(by.plt.status, 'normal');
  assert.equal(by.crp.status, 'high');
  assert.equal(by.k.critical, true);
  assert.equal(by.k.status, 'high');
  assert.equal(by.na.critical, true);
  assert.equal(by.na.status, 'low');
  assert.equal(counts.critical, 2);
  assert.ok(by.k.yorum.includes('Kritik hiperkalemi'));
});

test('cinsiyete göre hemoglobin ve kreatinin referansı değişir', () => {
  const f = interpretLabs('Hb 12.5, kreatinin 1.2', { sex: 'female' });
  const m = interpretLabs('Hb 12.5, kreatinin 1.2', { sex: 'male' });
  assert.equal(f.items.find((x) => x.key === 'hgb').status, 'normal');
  assert.equal(m.items.find((x) => x.key === 'hgb').status, 'low');
  assert.equal(f.items.find((x) => x.key === 'crea').status, 'high');
  assert.equal(m.items.find((x) => x.key === 'crea').status, 'normal');
  assert.deepEqual(referenceRange(LAB_TESTS.find((t) => t.key === 'hgb'), 'female'), { low: 12, high: 15.5 });
});

test('idrar nitrit/esteraz gibi nitel testleri tanır; idrar lökositini WBC sanmaz', () => {
  const r = interpretLabs('İdrar: lökosit esteraz +, nitrit pozitif, protein +, kan negatif', { sex: 'female' });
  const keys = r.items.map((x) => x.key);
  assert.ok(keys.includes('urine_nitrite'));
  assert.ok(keys.includes('urine_le'));
  assert.ok(keys.includes('urine_protein'));
  assert.ok(!keys.includes('urine_blood'));
  const wbc = interpretLabs('idrar lökosit 40', { sex: 'female' });
  assert.ok(!wbc.items.some((x) => x.key === 'wbc'));
});

test('gaitada gizli kan idrar kanı olarak yorumlanmaz', () => {
  const r = interpretLabs('Gaitada gizli kan pozitif. İdrar: kan negatif.', { sex: 'male' });
  assert.ok(r.items.some((x) => x.key === 'stool_ob'));
  assert.ok(!r.items.some((x) => x.key === 'urine_blood'));
});

test('CA 125, kalsiyum olarak yanlış ayrıştırılmaz; troponin ve HbA1c doğru eşleşir', () => {
  const r = interpretLabs('CA 125: 35, HbA1c 8.2, hs-cTnI 250 ng/L, pH 7.28, HCO3 14', { sex: 'female' });
  const by = Object.fromEntries(r.items.map((x) => [x.key, x]));
  assert.ok(!by.ca);
  assert.equal(by.hba1c.value, 8.2);
  assert.equal(by.trop.status, 'high');
  assert.equal(by.ph.status, 'low');
  assert.equal(by.ph.critical, false);
  assert.equal(by.hco3.status, 'low');
  const acid = interpretLabs('pH 7.12', { sex: 'male' }).items.find((x) => x.key === 'ph');
  assert.equal(acid.critical, true);
});

test('kritik laktat ve glukoz eşikleri', () => {
  const r = interpretLabs('laktat 4.5, glukoz 45', { sex: 'male' });
  const by = Object.fromEntries(r.items.map((x) => [x.key, x]));
  assert.equal(by.lactate.critical, true);
  assert.equal(by.glu.critical, true);
  assert.equal(by.glu.status, 'low');
});

test('sayısal değer olmadan artmış/azalmış/yükselmiş gibi nitel ifadeleri kaydeder', () => {
  const r = interpretLabs('crp 30, spo2 normal, akciğer grafisi normal, BT normal, sedim artmış,', { sex: 'male' });
  const by = Object.fromEntries(r.items.map((x) => [x.key, x]));
  assert.equal(by.crea, undefined);
  assert.ok(by.crp);
  assert.equal(by.crp.value, 30);
  assert.equal(by.esr?.qualitative, true);
  assert.equal(by.esr?.status, 'high');
  assert.equal(by.esr?.displayValue, 'artmış');
  assert.equal(by.esr?.unit, '');
  assert.match(by.esr?.yorum || '', /Sedimantasyon yüksekliği/);
  assert.ok(!by.wbc);
  assert.ok(!by.spo2);
});

test('yüksek/düşük varyantları, büyük harf ve diakritiksiz yazım ile olumsuzlama', () => {
  const r = interpretLabs('Sedim yüksek, CRP yükselmiş, Hb düşmüş, trombosit azalmış, kreatinin yüksekliği, crp yüksek değil', { sex: 'male' });
  const by = Object.fromEntries(r.items.map((x) => [x.key, x]));
  assert.equal(by.esr.status, 'high');
  assert.equal(by.esr.displayValue, 'yüksek');
  assert.equal(by.crp.displayValue, 'yükselmiş');
  assert.equal(by.hgb.status, 'low');
  assert.equal(by.hgb.displayValue, 'düşmüş');
  assert.equal(by.plt.status, 'low');
  assert.equal(by.plt.displayValue, 'azalmış');
  assert.equal(by.crea.displayValue, 'yüksek');
  // "CRP yüksek değil" yükselmiş gibi sayılmaz; aynı metinde başka CRP ifadesi yoksa crp eklenmez.
  const neg = interpretLabs('CRP yüksek değil, sedim normal', { sex: 'male' });
  const negBy = Object.fromEntries(neg.items.map((x) => [x.key, x]));
  assert.equal(negBy.crp, undefined);
  assert.equal(negBy.esr.status, 'normal');
  assert.equal(negBy.esr.qualitative, true);
  // Diakritiksiz yazım
  const ascii = interpretLabs('hgb dusuk, plt azalmis, crp yuksek', { sex: 'male' });
  const asciiBy = Object.fromEntries(ascii.items.map((x) => [x.key, x]));
  assert.equal(asciiBy.hgb.status, 'low');
  assert.equal(asciiBy.plt.displayValue, 'azalmış');
  assert.equal(asciiBy.crp.status, 'high');
});

test('sayısal değer varsa nitel ifade aynı testi ikinci kez eklemez', () => {
  const r = interpretLabs('sedim 45 yüksek, crp 30', { sex: 'male' });
  const esr = r.items.filter((x) => x.key === 'esr');
  assert.equal(esr.length, 1);
  assert.equal(esr[0].value, 45);
  assert.equal(esr[0].qualitative, undefined);
});
