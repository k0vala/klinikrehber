import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { mkdtempSync, rmSync } from 'node:fs';

// Test veri klasörü, modüller yüklenmeden önce ayarlanmalı
const tmpData = mkdtempSync(path.join(os.tmpdir(), 'klinik-rehber-test-'));
process.env.KLINIK_DATA_DIR = tmpData;
process.env.KLINIK_NO_CACHE = '1';
delete process.env.GEMINI_API_KEY;
delete process.env.GOOGLE_API_KEY;
delete process.env.OPENAI_API_KEY;
delete process.env.ANTHROPIC_API_KEY;
delete process.env.OPENROUTER_API_KEY;

const { createMockLlmServer } = await import('./mock-llm.mjs');
const { updateConfig } = await import('../server/config.mjs');
const { runAnalysis } = await import('../server/pipeline.mjs');

const mock = await createMockLlmServer(0);
const mockBase = `http://127.0.0.1:${mock.port}/`;
const realFetch = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const url = typeof input === 'string' ? input : input?.url || String(input);
  if (url.startsWith(mockBase)) return realFetch(input, init);
  return Promise.reject(new Error('Test ortamında dış ağ erişimi kapalı'));
};

after(async () => {
  globalThis.fetch = realFetch;
  await new Promise((resolve) => mock.server.close(resolve));
  try { rmSync(tmpData, { recursive: true, force: true }); } catch { /* yoksay */ }
});

const giPatient = {
  age: '62', sex: 'male', pregnancy: '', pregnancyWeek: '',
  vitals: { temp: '36.5', sbp: '96', dbp: '58', hr: '112', rr: '22', spo2: '96' },
  complaints: 'Sabah 2 kez kan kusma (hematemez) ve siyah renkli dışkılama (melena) oldu. Baş dönmesi ve halsizlik var.',
  history: 'Alkol ilişkili karaciğer sirozu ve özofagus varisi öyküsü. Son 3 gündür NSAID kullanmış.',
  knownDiagnosis: 'Siroz'
};
const giProfile = { specialty: 'gastroenteroloji', setting: 'yatan_servis', roleNote: '' };

function collect() {
  const events = [];
  return { events, emit: (event, data) => events.push({ event, data }) };
}

test('AI yapılandırılmışsa planlayıcı → sentez akışı sade şemayla çalışır', async () => {
  updateConfig({ provider: 'custom', model: 'mock-med', baseUrl: `http://127.0.0.1:${mock.port}/v1`, maxSources: 10, recencyYears: 10 });
  const { events, emit } = collect();
  const result = await runAnalysis({
    body: { mode: 'initial', profile: giProfile, patient: giPatient, previousFollowups: [], followupText: '', previousAssessment: null, customSources: [] },
    emit
  });
  const names = events.map((e) => e.event);
  for (const n of ['status', 'plan', 'sources', 'result', 'done']) assert.ok(names.includes(n), n);
  assert.equal(result.meta.fallback, false);
  assert.equal(result.meta.llmConfigured, true);
  assert.equal(result.meta.model, 'mock-med');
  assert.equal(result.plan.case_title, 'Üst GIS kanaması — 62 yaş erkek');
  assert.ok(result.searchLog.plannerQueries.includes('upper gastrointestinal bleeding ACG guideline'));
  assert.ok(result.searchLog.queriesUsed.includes('upper gastrointestinal bleeding ACG guideline'));
  const a = result.assessment;
  assert.equal(a.acil_mudahale, true);
  assert.equal(a.aciliyet, 'acil');
  assert.ok(a.ozet.length > 20);
  assert.ok(a.on_tani.length >= 2 && a.on_tani.length <= 3);
  assert.ok(a.on_tani[0].tani && a.on_tani[0].olasilik === 'yüksek' && a.on_tani[0].neden.length > 5);
  assert.ok(a.alternatif_senaryolar.length >= 2 && a.alternatif_senaryolar[0].durum && a.alternatif_senaryolar[0].dusunce);
  assert.ok(a.skorlar.some((s) => s.ad.includes('Blatchford') && s.amac && /mortalite|müdahale|yatış/i.test(s.amac)));
  assert.ok(a.ileri_tedavi_takip.length >= 2 && a.ileri_tedavi_takip.some((x) => x.tur === 'antibiyotik') && a.ileri_tedavi_takip.some((x) => x.tur === 'takip'));
  assert.ok(a.disposition.karar.length > 0);
  assert.ok(a.skorlar.length >= 1 && a.skorlar.some((s) => s.ad.includes('Blatchford')));
  assert.ok(a.skorlar.some((s) => s.dogrulandi === true)); // yerel doğrulanmış şok indeksi eklendi
  assert.ok(a.tetkikler.length >= 4 && a.tetkikler.length <= 7);
  assert.ok(a.tedavi.length >= 2 && a.tedavi.length <= 4);
  assert.ok(a.simdi_yapilacaklar.length >= 2 && a.simdi_yapilacaklar.length <= 4);
  assert.ok(a.hazirda_bekletilecekler.length >= 1 && a.hazirda_bekletilecekler.length <= 3);
  assert.ok(a.sonra_yapilacaklar.length >= 1 && a.sonra_yapilacaklar.length <= 3);
  assert.ok(a.konsultasyonlar.length >= 1 && a.konsultasyonlar[0].bolum === 'Gastroenteroloji' && a.konsultasyonlar[0].zamanlama === 'hemen');
  assert.ok(a.dikkat.length <= 4);
  assert.ok(a.eksik_bilgi.length <= 3);
  // Dış ağ kapalı olduğundan literatür kaynağı gelmez
  assert.deepEqual(result.sources, []);
  assert.equal(result.meta.profile.specialtyLabel, 'Gastroenteroloji');
});

test('takip turu yeni lab değerlerini yorumlar ve kararı günceller', async () => {
  updateConfig({ provider: 'custom', model: 'mock-med', baseUrl: `http://127.0.0.1:${mock.port}/v1`, maxSources: 10, recencyYears: 10 });
  const first = await runAnalysis({
    body: { mode: 'initial', profile: giProfile, patient: giPatient, previousFollowups: [], followupText: '', previousAssessment: null, customSources: [] },
    emit: () => {}
  });
  const { events, emit } = collect();
  const second = await runAnalysis({
    body: {
      mode: 'followup', profile: giProfile, patient: giPatient, previousFollowups: [],
      followupText: 'Kontrol: Hb 8.9, K 3.1, laktat 3.8, CRP 42', previousAssessment: first.assessment, customSources: []
    },
    emit
  });
  assert.equal(second.meta.fallback, false);
  assert.equal(second.plan.case_title, 'Üst GIS kanaması — takip');
  assert.equal(second.assessment.lab_yorumlari.length, 3);
  assert.ok(second.assessment.ileri_tedavi_takip.length >= 1 && second.assessment.ileri_tedavi_takip[0].tur === 'antibiyotik');
  assert.ok(second.assessment.lab_yorumlari.some((l) => /Potasyum/.test(l.parametre)));
  assert.ok(second.assessment.lab_yorumlari.some((l) => /Laktat/.test(l.parametre)));
  assert.ok(second.assessment.ozet.includes('8.9'));
  assert.equal(second.assessment.acil_mudahale, true);
  assert.ok(events.some((e) => e.event === 'result'));
});

test('AI yapılandırılmadıysa yerel güvenlik modu devreye girer', async () => {
  updateConfig({ provider: 'gemini', model: 'gemini-2.5-pro', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', clearKey: true });
  const chest = {
    age: 58, sex: 'male', pregnancy: '', pregnancyWeek: '',
    vitals: { temp: '36.8', sbp: '105', dbp: '65', hr: '118', rr: '24', spo2: '93' },
    complaints: '2 saattir göğüs ağrısı, terleme ve nefes darlığı var. Kollara yayılıyor.',
    history: 'HT, DM, sigara.', knownDiagnosis: ''
  };
  const result = await runAnalysis({
    body: { mode: 'initial', profile: { specialty: 'acil', setting: 'acil_servis' }, patient: chest, previousFollowups: [], followupText: '', previousAssessment: null, customSources: [] },
    emit: () => {}
  });
  assert.equal(result.meta.fallback, true);
  assert.match(result.meta.fallbackReason, /yapılandırılmadı|AI sağlayıcısı/i);
  const a = result.assessment;
  assert.equal(a._fallback, true);
  assert.equal(a.acil_mudahale, true);
  assert.ok(a.on_tani.length >= 1 && a.on_tani.length <= 3);
  assert.ok(a.tetkikler.some((t) => /EKG/.test(t.tetkik)));
  assert.ok(a.tetkikler.some((t) => /troponin/i.test(t.tetkik)));
  assert.ok(a.disposition.karar.length > 0);
  assert.ok(a.simdi_yapilacaklar.length >= 1 && a.simdi_yapilacaklar.length <= 4);
  assert.ok(a.hazirda_bekletilecekler.length >= 1);
  assert.ok(a.konsultasyonlar.some((k) => k.bolum === 'Kardiyoloji'));
  assert.ok(a.dikkat.length >= 1 && a.dikkat.length <= 3);
  assert.ok(a.eksik_bilgi.some((x) => /AI sağlayıcısı/i.test(x)));
});

test('geçersiz istekler UserError ile reddedilir', async () => {
  await assert.rejects(
    () => runAnalysis({ body: { mode: 'initial', profile: giProfile, patient: { ...giPatient, complaints: '   ' } }, emit: () => {} }),
    /Ana yakınma/
  );
  await assert.rejects(
    () => runAnalysis({ body: { mode: 'followup', profile: giProfile, patient: giPatient, followupText: '' }, emit: () => {} }),
    /Takip için/
  );
  await assert.rejects(
    () => runAnalysis({ body: { mode: 'initial', profile: giProfile, patient: { ...giPatient, age: '999' } }, emit: () => {} }),
    /Yaş/
  );
});
