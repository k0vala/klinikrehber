// Test amaçlı OpenAI uyumlu sahte LLM sunucusu.
// Doğrudan çalıştırma: node test/mock-llm.mjs (varsayılan port 4399)

import http from 'node:http';

export function mockPlan(overrides = {}) {
  return {
    case_title: 'Üst GIS kanaması — 62 yaş erkek',
    search_queries: [
      'upper gastrointestinal bleeding ACG guideline',
      'variceal bleeding vasoactive therapy antibiotic prophylaxis',
      'upper gastrointestinal bleeding endoscopy timing'
    ],
    uptodate_terms: ['upper gastrointestinal bleeding', 'variceal hemorrhage'],
    ...overrides
  };
}

export function mockAssessment({ followUp = false, sourceCount = 5 } = {}) {
  const base = {
    ozet: followUp
      ? 'Takipte Hb 8.9 g/dL, K 3.1 mmol/L ve laktat 3.8 mmol/L saptandı. Aktif kanama ve hipoperfüzyon bulguları sürüyor; resüsitasyon ve erken endoskopi planı güncellenmeli [1][2].'
      : '62 yaş erkekte siroz zemininde hematemez ve melena; TA 96/58, nabız 112. Ön planda varis kaynaklı üst GIS kanaması; Glasgow-Blatchford yüksek risk, acil resüsitasyon ve erken endoskopi gerekli [1][2].',
    on_tani: [
      { tani: 'Varis kaynaklı üst GIS kanaması', olasilik: 'yüksek', neden: 'Siroz + hematemez/melena + taşikardi ve sınırda hipotansiyon' },
      { tani: 'Peptik ülser kanaması', olasilik: 'orta', neden: 'Son günlerde NSAID kullanımı ve üst GIS kanama bulguları' }
    ],
    alternatif_senaryolar: [
      { durum: 'Melena olmasaydı ve yalnızca hematemez olsaydı', dusunce: 'Mallory-Weiss veya peptik ülser kanaması ön plana çıkardı.' },
      { durum: 'TA 90 altına düşer ve bilinç bulanıklığı eklenirse', dusunce: 'Masif kanama/şok ve hava yolu koruması gerekçesiyle acil endoskopi ve YBÜ düşünürdük.' }
    ],
    acil_mudahale: true,
    aciliyet: 'acil',
    disposition: {
      karar: 'Acil değerlendirme + gastroenteroloji konsültasyonu',
      gerekce: 'Aktif üst GIS kanaması, taşikardi ve sınırda hipotansiyon nedeniyle acil stabilizasyon ve erken endoskopi gerekir [1][2].',
      kriterler: ['Hemodinamik stabilizasyon', 'Erken endoskopi (ilk 12 saat)', 'Kanama tekrarlarsa acil endoskopi/balon tamponadı']
    },
    skorlar: followUp
      ? [{ ad: 'Glasgow-Blatchford', amac: 'Üst GIS kanamasında yatış ve müdahale ihtiyacını tahmin eder; erken endoskopi/yatış kararını destekler.', sonuc: '14 puan', yorum: 'Çok yüksek risk; yoğun bakım/gastroenteroloji takibi ve erken endoskopi [1].', eksik_veri: [] }]
      : [{ ad: 'Glasgow-Blatchford', amac: 'Üst GIS kanamasında yatış ve müdahale ihtiyacını tahmin eder; erken endoskopi/yatış kararını destekler.', sonuc: '13 puan', yorum: 'Yüksek risk; yatış ve erken endoskopi gerektirir [1].', eksik_veri: [] }],
    simdi_yapilacaklar: followUp
      ? [
          'Hemodinamik değerlendirmeyi tekrarla, sıvı-kan ihtiyacını güncelle [1]',
          'K 3.1 için EKG takibi ve kontrollü replasman başlat',
          'Laktat yüksekliği için perfüzyonu optimize et [2]'
        ]
      : [
          'İki geniş damar yolu aç, monitörize et; kan grubu/crossmatch gönder',
          'Kristalloid resüsitasyonu; Hb ve hemodinamiye göre eritrosit süspansiyonu [1]',
          '**Terlipresin** başla; **seftriakson** profilaksisi ve erken endoskopi planla [1][2]'
        ],
    hazirda_bekletilecekler: [
      'Entübasyon seti ve hava yolu ekibi hazırda bekletilsin',
      'Kan ürünü ve endoskopi ekibi hazırda bekletilsin'
    ],
    sonra_yapilacaklar: followUp
      ? ['Endoskopi sonrası hemostaz kontrolü', 'Elektrolit ve Hb trendini izle']
      : ['Endoskopi sonrası hemostaz kontrolü', 'Elektrolit ve Hb trendini izle'],
    konsultasyonlar: [
      { bolum: 'Gastroenteroloji', zamanlama: 'hemen', neden: 'Aktif üst GIS kanaması; erken endoskopi ve hemostaz [1][2]' },
      { bolum: 'Yoğun Bakım', zamanlama: 'gerektiğinde', neden: 'Hipotansiyon derinleşir veya vazoaktif destek gerekirse' }
    ],
    tetkikler: followUp
      ? [{ tetkik: 'Hemogram ve elektrolitlerin tekrarı', amac: 'Kanama ve replasman yanıtını izleme', oncelik: 'acil' }]
      : [
          { tetkik: 'Tam kan sayımı, kan grubu ve crossmatch', amac: 'Anemi ve transfüzyon hazırlığı', oncelik: 'acil' },
          { tetkik: 'PT/INR, aPTT, fibrinojen', amac: 'Koagülopati değerlendirmesi', oncelik: 'acil' },
          { tetkik: 'Üre, kreatinin, elektrolitler, karaciğer testleri', amac: 'Volüm durumu ve bazal karaciğer rezervi', oncelik: 'acil' },
          { tetkik: 'Laktat', amac: 'Doku hipoperfüzyonu', oncelik: 'acil' },
          { tetkik: '12 derivasyonlu EKG', amac: 'Taşikardi ve kardiyak risk değerlendirmesi', oncelik: 'hemen' }
        ],
    tedavi: followUp
      ? [
          { baslik: 'Resüsitasyona devam', icerik: 'Sıvı ve kan ürünü ihtiyacını hemodinamiye göre güncelle; **terlipresin** tedavisine devam et [1].' },
          { baslik: 'Potasyum replasmanı', icerik: 'K 3.1 mmol/L: *kontrollü potasyum replasmanı* ve **magnezyum** kontrolü; EKG takibi.' }
        ]
      : [
          { baslik: 'Vazoaktif tedavi', icerik: '**Terlipresin** (veya **oktopresin**) erken başlanmalı [1][2]. Doz renal/karaciğer durumuna göre ayarlanmalı.' },
          { baslik: 'Antibiyotik profilaksisi', icerik: '**Seftriakson** ile kısa süreli profilaksi; alerji ve lokal dirence göre alternatif [1][2].' },
          { baslik: 'Endoskopik hemostaz', icerik: 'Stabilizasyon sonrası *erken endoskopi* (ilk 12 saat); varis kanamasında *bant ligasyonu* [1][2].' }
        ],
    ileri_tedavi_takip: followUp
      ? [
          { baslik: 'Antibiyotik süresi', aciklama: 'Klinik enfeksiyon şüphesi yoksa profilaksiyi uzatma; ateş/lökositoz gelişirse **seftriakson** kapsamını yeniden değerlendir.', tur: 'antibiyotik' }
        ]
      : [
          { baslik: 'Antibiyotik düşünülebilir', aciklama: 'Enfeksiyon şüphesi veya yüksek risk varsa **seftriakson** düşünülebilir; alerji ve renal ayarı kontrol edin.', tur: 'antibiyotik' },
          { baslik: 'Semptomatik / destek tedavi', aciklama: 'Bulantı-kusma için **ondansetron** düşünülebilir; oral alım düzelene kadar IV sıvı sürdürülür.', tur: 'semptomatik' },
          { baslik: 'Takip', aciklama: 'Endoskopi sonrası 24. saatte Hb, laktat ve vital bulguları yeniden değerlendirin; yeniden kanamada acil endoskopi düşünün.', tur: 'takip' }
        ],
    lab_yorumlari: followUp
      ? [
          { parametre: 'Hemoglobin', deger: '8.9 g/dL ↓', yorum: 'Belirgin anemi; kanama ve hemodilüsyon katkılı [1].', yonlendirme: 'Transfüzyon eşiğini hemodinami ve klinik duruma göre değerlendir.' },
          { parametre: 'Potasyum (K)', deger: '3.1 mmol/L ↓', yorum: 'Hipokalemi; kusma veya diüretik ile ilişkili olabilir.', yonlendirme: 'EKG takibi ve kontrollü replasman.' },
          { parametre: 'Laktat', deger: '3.8 mmol/L ↑', yorum: 'Doku hipoperfüzyonu/şok göstergesi [2].', yonlendirme: 'Resüsitasyonu yoğunlaştır; laktat trendini izle.' }
        ]
      : [],
    dikkat: followUp
      ? ['K 3.1 mmol/L: EKG takibi ve replasman gerekli.', 'Laktat 3.8 mmol/L: hipoperfüzyon sürüyor.']
      : ['Hematemez + melena + taşikardi: aktif kanama; erken endoskopi gecikmemeli.'],
    eksik_bilgi: followUp ? ['Endoskopi bulgusu (varis derecesi, aktif kanama)'] : ['Bilinen karaciğer hastalığı evresi (Child-Pugh/MELD)'],
    kaynaklar: followUp ? [1, 2] : [1, 2, 3]
  };
  if (sourceCount > 0) base.kaynaklar = base.kaynaklar.filter((n) => n <= sourceCount);
  return base;
}

export function createMockLlmServer(port = 0) {
  const server = http.createServer((req, res) => {
    if (req.method !== 'POST' || !req.url.includes('/chat/completions')) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'not found' }));
      return;
    }
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      let body = {};
      try { body = JSON.parse(raw); } catch { /* yoksay */ }
      const messages = body.messages || [];
      const system = messages.find((m) => m.role === 'system')?.content || '';
      const textOf = (c) => {
        if (typeof c === 'string') return c;
        if (Array.isArray(c)) return c.filter((p) => p && p.type === 'text' && typeof p.text === 'string').map((p) => p.text).join('\n');
        return '';
      };
      const user = messages.filter((m) => m.role === 'user').map((m) => textOf(m.content)).join('\n');
      const isPlanner = system.includes('search_queries') && system.includes('case_title');
      let payload;
      if (isPlanner) {
        const isFollow = /Bu bir TAKİP turudur/.test(user);
        payload = mockPlan(
          isFollow
            ? {
                case_title: 'Üst GIS kanaması — takip',
                search_queries: [
                  'variceal bleeding vasoactive therapy antibiotic prophylaxis',
                  'upper gastrointestinal bleeding endoscopy timing'
                ]
              }
            : {}
        );
      } else {
        const isFollow = /GÖREV\s*[-—–]\s*TAKİP/.test(user);
        const sourceMatches = [...user.matchAll(/^\[(\d+)\]\s/gm)];
        const sourceCount = sourceMatches.length ? Number(sourceMatches[sourceMatches.length - 1][1]) : 5;
        payload = mockAssessment({ followUp: isFollow, sourceCount });
      }
      const content = JSON.stringify(payload);
      const out = { id: 'mock-' + Date.now(), object: 'chat.completion', created: Math.floor(Date.now() / 1000), model: body.model || 'mock-med', choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }], usage: { prompt_tokens: 100, completion_tokens: 400, total_tokens: 500 } };
      const text = JSON.stringify(out);
      res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(text) });
      res.end(text);
    });
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

if (process.argv[1]?.endsWith('mock-llm.mjs')) {
  const port = Number(process.env.MOCK_PORT || 4399);
  const { port: actual } = await createMockLlmServer(port);
  console.log(`Mock LLM listening on http://127.0.0.1:${actual}/v1`);
}
