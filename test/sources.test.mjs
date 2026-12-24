import test from 'node:test';
import assert from 'node:assert/strict';
import { searchNhs, searchOpenFda, typeLabelFor } from '../server/sources.mjs';

test('NHS arama sonuçlarını resmi sayfa bağlantısına çevirir', async () => {
  const realFetch = globalThis.fetch;
  const html = `<ul><li><a class="app-search-results-item" data-score="1" href="/search/click?url=%2Fconditions%2Fchest-infection%2F&amp;pos=4&amp;hash=x"> Chest infection </a><p class="nhsuk-body-s"> Find out about chest infections and when to see a GP. </p></li></ul>`;
  globalThis.fetch = async () => new Response(html, { status: 200, headers: { 'Content-Type': 'text/html' } });
  try {
    const list = await searchNhs('pneumonia antibiotic guideline', { queryIndex: 0, limit: 2 });
    assert.equal(list.length, 1);
    assert.equal(list[0].provider, 'nhs');
    assert.equal(list[0].url, 'https://www.nhs.uk/conditions/chest-infection/');
    assert.equal(list[0].title, 'Chest infection');
    assert.match(list[0].abstract, /chest infections/i);
    assert.equal(list[0].kind, 'official_info');
    assert.equal(typeLabelFor(list[0]), 'NHS resmi hasta bilgisi');
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('FDA openFDA güncel etiketlerinden endikasyon/doz/kontrendikasyon derler', async () => {
  const realFetch = globalThis.fetch;
  const payload = {
    results: [
      {
        id: 'label-1', set_id: 'set-1', effective_time: String(new Date().getFullYear()) + '0316',
        openfda: { brand_name: ['Augmentin'], generic_name: ['AMOXICILLIN AND CLAVULANATE POTASSIUM'], manufacturer_name: ['GSK'] },
        indications_and_usage: ['INDICATIONS AND USAGE Augmentin is indicated for pneumonia and sinusitis caused by susceptible bacteria.'],
        dosage_and_administration: ['DOSAGE AND ADMINISTRATION 875 mg/125 mg every 12 hours.'],
        contraindications: ['Contraindicated in penicillin allergy.'],
        warnings: ['Warnings: hypersensitivity reactions.']
      }
    ]
  };
  globalThis.fetch = async () => new Response(JSON.stringify(payload), { status: 200, headers: { 'Content-Type': 'application/json' } });
  try {
    const list = await searchOpenFda('community acquired pneumonia antibiotic guideline', { queryIndex: 0, limit: 2, years: 10 });
    assert.equal(list.length, 1);
    assert.equal(list[0].provider, 'fda');
    assert.equal(list[0].kind, 'drug_label');
    assert.match(list[0].title, /Augmentin/);
    assert.match(list[0].title, /AMOXICILLIN/);
    assert.match(list[0].abstract, /Doz:/);
    assert.match(list[0].abstract, /Kontrendikasyon:/);
    assert.ok(list[0].links.fda.includes('dailymed.nlm.nih.gov'));
    assert.equal(typeLabelFor(list[0]), 'FDA ürün etiketi (openFDA)');
  } finally {
    globalThis.fetch = realFetch;
  }
});
