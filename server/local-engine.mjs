// KlinikRehber — AI sağlayıcısı yokken veya hata verdiğinde çalışan yerel güvenlik motoru.
// Amaç: kırmızı bayrakları yakalamak, başlangıç tetkiklerini önermek ve laboratuvar değerlerini yorumlamak.
// Tanı koymaz; kılavuz sentezi için LLM gerekir.

import { interpretLabs, normalizeLabText } from '../shared/labs.mjs';
import { describeProfile } from '../shared/specialties.mjs';

export function foldTr(s) {
  return String(s)
    .replace(/[İIı]/g, 'i')
    .replace(/[ğĞ]/g, 'g')
    .replace(/[üÜ]/g, 'u')
    .replace(/[şŞ]/g, 's')
    .replace(/[öÖ]/g, 'o')
    .replace(/[çÇ]/g, 'c')
    .replace(/[âÂ]/g, 'a')
    .replace(/[îÎ]/g, 'i')
    .replace(/[ûÛ]/g, 'u');
}

const reCache = new Map();
function compileRe(re) {
  const key = `${re.source}/${re.flags}`;
  let c = reCache.get(key);
  if (!c) {
    const flags = re.flags.includes('i') ? re.flags : `${re.flags}i`;
    c = new RegExp(foldTr(re.source), flags);
    reCache.set(key, c);
  }
  return c;
}
function testRe(re, text) {
  return compileRe(re).test(text);
}

export function normalizeTr(text) {
  return foldTr(
    String(text ?? '')
      .toLocaleLowerCase('tr-TR')
      .replace(/\u00a0/g, ' ')
      .replace(/[^\p{L}\p{N}\s/.,;+-]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  );
}

export function patientAge(patient = {}) {
  const n = Number.parseInt(patient.age, 10);
  return Number.isFinite(n) ? n : null;
}

function stripNegated(text) {
  // "nefes darlığı yok", "ateş yok" gibi olumsuz ifadeleri kural eşleşmesinden çıkar
  return String(text || '')
    .replace(/\b[^.,;]{0,80}?\s+(?:yok|yoktur|yoktu|olmadi|bulunmuyor|mevcut degil|degil)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function clinicalText(patient = {}, extra = '') {
  const base = foldTr(
    String(
      [patient.complaints, patient.history, patient.knownDiagnosis, patient.labs, extra].filter(Boolean).join(' ')
        .toLocaleLowerCase('tr-TR')
        .replace(/\u00a0/g, ' ')
        .replace(/[^\p{L}\p{N}\s/.,;+-]/gu, ' ')
    )
  );
  return stripNegated(base);
}

export function vitalsOf(patient = {}) {
  const v = patient.vitals || {};
  const num = (x) => {
    const n = Number(String(x ?? '').replace(',', '.'));
    return Number.isFinite(n) && String(x ?? '').trim() !== '' ? n : null;
  };
  return {
    temp: num(v.temp),
    sbp: num(v.sbp),
    dbp: num(v.dbp),
    hr: num(v.hr),
    rr: num(v.rr),
    spo2: num(v.spo2)
  };
}

// ——— Kırmızı bayraklar ————————————————————————————————————————————————

function flag(id, bulgu, gerekce, action, seviye = 'acil') {
  return { id, bulgu, gerekce, action, seviye };
}

export function detectVitalFlags(patient = {}) {
  const flags = [];
  const { temp, sbp, dbp, hr, rr, spo2 } = vitalsOf(patient);
  const map = sbp && dbp ? (sbp + 2 * dbp) / 3 : null;

  if (spo2 !== null && spo2 < 90) {
    flags.push(flag('hypoxemia', `SpO2 %${spo2} (<%90)`, 'Ciddi hipoksemi; solunum yetmezliği/şok nedeni olabilir.', 'Oksijen, monitörizasyon, kan gazı ve acil değerlendirme.', 'acil'));
  }
  if (sbp !== null && sbp < 90) {
    flags.push(flag('hypotension', `Sistolik kan basıncı ${sbp} mmHg (<90)`, 'Hipotansiyon; şok, sepsis, kanama, dehidratasyon veya kardiyojenik neden.',
      'Damar yolu, sıvı resüsitasyonu, EKG, laktat, kan gazı ve şok nedenini araştırın.', 'acil'));
  } else if (map !== null && map < 65) {
    flags.push(flag('hypotension', `Ortalama arter basıncı ${Math.round(map)} mmHg (<65)`, 'Doku perfüzyonunu tehdit eden hipotansiyon.', 'Damar yolu, monitörizasyon ve şok değerlendirmesi.', 'acil'));
  }
  if (hr !== null && (hr > 130 || hr < 40)) {
    flags.push(flag('arrhythmia', `Nabız ${hr}/dk`, 'Ciddi taşikardi/bradikardi; aritmi veya hemodinamik bozulma göstergesi olabilir.', '12 derivasyonlu EKG ve monitörizasyon; hemodinamik instabiliteyi değerlendirin.', 'acil'));
  }
  if (rr !== null && (rr >= 30 || rr <= 8)) {
    flags.push(flag('respiratory', `Solunum sayısı ${rr}/dk`, 'Ciddi takipne/bradipne; solunum yetmezliği veya metabolik asidoz göstergesi.', 'Havayolu-solunum değerlendirmesi, kan gazı, oksijen desteği.', 'acil'));
  }
  if (temp !== null && temp >= 40) {
    flags.push(flag('hyperpyrexia', `Ateş ${temp} °C (≥40)`, 'Hiperpiroksi; ciddi enfeksiyon, ısı çarpması veya santral neden.', 'Acil değerlendirme, enfeksiyon odağı ve organ disfonksiyonu taraması.', 'acil'));
  }
  if (temp !== null && temp <= 35) {
    flags.push(flag('hypothermia', `Ateş ${temp} °C (≤35)`, 'Hipotermi; sepsis, hipotiroidi, hipoglisemi veya çevresel maruziyet.', 'Acil değerlendirme, sepsis taraması, glukoz ve tiroid tetkikleri.', 'acil'));
  }
  const age = patientAge(patient);
  if (age !== null && age < 3 && temp !== null && temp >= 38) {
    flags.push(flag('young-infant-fever', `3 aydan küçük bebekte ateş (${temp} °C)`, 'Genç infantta ateş ciddi bakteriyel enfeksiyon/menenjit riski taşır.', 'Acil pediatrik değerlendirme; sepsis tetkikleri ve ampirik tedavi değerlendirmesi.', 'acil'));
  }
  return flags;
}

export function detectKeywordFlags(patient = {}, extraText = '') {
  const txt = clinicalText(patient, extraText);
  const flags = [];
  const has = (re) => testRe(re, txt);
  const vNow = vitalsOf(patient);
  const hasFever = has(/ate[şs]|febril|y[üu]ksek [ıi]s[ıi]/) || (vNow.temp !== null && (vNow.temp >= 38 || vNow.temp <= 35));

  // Akut koroner sendrom / aort diseksiyonu
  if (has(/g[öo]ğ[üu]s a[ğg]r[ıi]|g[öo]ğ[üu]s s[ıi]k[ıi][şs]|retrosternal|prekordiyal|kalp krizi/)) {
    if (has(/terleme|dispne|nefes darl[ıi]|bay[ıi]l|senkop|kola yay|kollara yay|[çc]eneye yay|s[ıi]rta yay|bulant[ıi]|kusma|hipotansiyon|ta[şs]ikardi|so[ğg]uk ter/)) {
      flags.push(flag('acs', 'Göğüs ağrısı + iskemik/otonomik eşlikçi belirtiler', 'Akut koroner sendrom (veya aort diseksiyonu/PE) dışlanmalı; zaman-kritik durum.',
        'İlk 10 dakikada 12 derivasyonlu EKG, sürekli monitörizasyon, damar yolu, yüksek duyarlı troponin (0/1-2 saat), aspirinin kontrendike olmadığı doğrulanarak erken değerlendirilmesi.', 'acil'));
    }
    if (has(/y[ıi]rt[ıi]l|s[ıi]rta yay[ıi]lan|ani [şs]iddetli|s[ıi]rtta [şs]iddetli/)) {
      flags.push(flag('aortic-dissection', 'Ani başlangıçlı, sırta yayılan/ yırtıcı göğüs veya sırt ağrısı', 'Aort diseksiyonu dışlanmalı; mortalitesi yüksek acil durum.',
        'Acil damar yolu, iki kol tansiyonu, EKG, göğüs grafisi ve kontrastlı torakoabdominal BT anjiyografi planı; kardiyovasküler cerrahi/kardiyoloji acil konsültasyonu.', 'acil'));
    }
  }
  if (has(/nefes darl[ıi]|dispne|solunum s[ıi]k[ıi]nt[ıi]s[ıi]|k[ıi]sa nefes/)) {
    if (has(/tek tarafl[ıi] (bacak|bald[ıi]r) [şs]i[şs]|hemoptizi|kan t[üu]kr[üu]r|yak[ıi]n zamanda (ameliyat|cerrahi|yatak|immobil)|uzun yol/)) {
      flags.push(flag('pe', 'Dispne + pulmoner emboli risk/ek belirtisi', 'Pulmoner emboli dışlanmalı; hemoptizi, tek taraflı bacak şişliği veya immobilizasyon riski.',
        'Hemodinami, oksijen, EKG, D-dimer (pretest düşük/orta ise) ve klinik uygunsa CTPA; yüksek riskli hastada acil değerlendirme.', 'acil'));
    }
  }

  // Subaraknoid kanama
  if (has(/hayat[ıi]m[ıi]n en [şs]iddetli ba[şs] a[ğg]r[ıi]s[ıi]|[şs]im[şs]ek [çc]ak|ani ba[şs]layan [çc]ok [şs]iddetli ba[şs] a[ğg]r[ıi]s[ıi]|thunderclap|en [şs]iddetli ba[şs] a[ğg]r[ıi]s[ıi]/)) {
    flags.push(flag('sah', 'Ani başlayan, hayatının en şiddetli baş ağrısı', 'Subaraknoid kanama dışlanmalı.',
      'Acil non-kontrast kraniyal BT (ilk 6 saatte yüksek duyarlılık); BT negatif + klinik şüphe varsa LP (ksantokromi) ve nöroloji/beyin cerrahisi konsültasyonu.', 'acil'));
  }

  // Menenjit / sepsis
  if (hasFever && has(/ense sert|boyun sert|ense sertli[ğg]i|bilin[çc] bulan|konf[üu]zyon|bilin[çc] de[ğg]i[şs]|pete[şs]i|purpura|deliryum/)) {
    flags.push(flag('meningitis', 'Ateş + meningismus veya bilinç değişikliği', 'Menenjit/ensefalit veya sepsis dışlanmalı.',
      'Acil değerlendirme, kan kültürü, lomber ponksiyon (kontrendikasyon kontrolüyle) ve gecikmeden ampirik antibiyotik; nöroloji/enfeksiyon konsültasyonu.', 'acil'));
  }
  if ((hasFever || has(/enfeksiyon/)) && vNow.sbp !== null && vNow.sbp < 100) {
    flags.push(flag('sepsis', 'Enfeksiyon şüphesi + hipotansiyon', 'Sepsis/septik şok açısından acil değerlendirme gerekir.',
      'Sepsis 1 saat demeti: laktat, kan kültürü (antibiyotik öncesi), geniş spektrumlu antibiyotik, 30 mL/kg kristalloid (bireyselleştirilmiş), idrar çıkışı ve perfüzyon takibi.', 'acil'));
  }

  // GIS kanaması
  if (has(/hematemez|kan kusma|melena|siyah d[ıi][şs]k[ıi]|hematokezya|rektal kanama|kanl[ıi] d[ıi][şs]k[ıi]|bol kanama|gizli kan pozitif/)) {
    const severe = has(/bol kanama|[şs]iddetli kanama|bay[ıi]l|senkop|hipotansiyon|ta[şs]ikardi|so[ğg]uk ter/) || (vitalsOf(patient).sbp !== null && vitalsOf(patient).sbp < 100);
    if (severe) {
      flags.push(flag('gi-bleed', 'Gastrointestinal kanama + hemodinamik bozulma/şiddet bulgusu', 'Üst/alt GIS kanaması; hayatı tehdit eden kanama olabilir.',
        'Acil resüsitasyon: iki geniş damar yolu, kan grubu/crossmatch, hemogram, PT/INR, fibrinojen, laktat; volüm/eşik değerlendirmesine göre kan ürünü, IV PPI, erken endoskopi ve gastroenteroloji/cerrahi konsültasyonu.', 'acil'));
    } else {
      flags.push(flag('gi-bleed', 'Gastrointestinal kanama belirtisi (hematemez/melena/hematokezya)', 'GIS kanaması dışlanmalı; skorlama ve endoskopi zamanlaması gerekir.',
        'Hemogram, kan grubu, PT/INR, böbrek/karaciğer testleri, laktat; Glasgow-Blatchford skoru, endoskopi planı (gastroenteroloji).', 'acil'));
    }
  }

  // İnme
  if (has(/y[üu]zde kayma|y[üu]z kaymas[ıi]|konu[şs]ma bozuk|afazi|dizartri|tek tarafl[ıi] g[üu][çc] kayb|kol ve bacakta g[üu][çc] kayb|ani g[öo]rme kayb|hemiparezi|hemipleji|ani ba[şs]layan uyu[şs]ma/)) {
    flags.push(flag('stroke', 'Akut fokal nörolojik defisit (inme belirtileri)', 'Akut iskemik inme/kanama; son iyi bilinen zaman kritik.',
      'Son iyi bilinen zamanı kaydedin, acil non-kontrast kraniyal BT, NIHSS, kan glukozu; tromboliz/trombektomi penceresi için nöroloji ve inme merkezi acil değerlendirmesi.', 'acil'));
  }

  // Anaflaksi
  if (has(/anafilaksi|anaflaktik/) || (has(/alerji|besin|ila[çc]|ar[ıi] sokmas[ıi]|g[ıi]da/) && has(/dudak [şs]i[şs]|dil [şs]i[şs]|bo[ğg]azda [şs]i[şs]|stridor|h[ıi][ıi]lt[ıi]|dispne|nefes darl[ıi]/) && has(/[üu]rtiker|kurde[şs]en|d[öo]k[üu]nt[üu]|ka[şs][ıi]nt[ıi]/))) {
    flags.push(flag('anaphylaxis', 'Anafilaksi belirtileri (hava yolu/ solunum + deri/alerjen maruziyeti)', 'Anafilaksi acil bir durumdur.',
      'Adrenalin 1 mg/mL IM (erişkin 0.3–0.5 mg, çocuk 0.01 mg/kg, uyluk dış yüzü), yatır, hava yolu, oksijen, IV sıvı, monitörizasyon; gerekirse tekrar adrenalin.', 'acil'));
  }

  // Diyabetik acil (DKA/HHS) — dispne tek başına yeterli değil; ketozis/hiperglisemi bulgusu gerekir
  if (has(/diyabet|\bdm\b|[şs]eker hastal|hiperglisemi|poli[üu]ri|[çc]ok su i[çc]me|[çc]ok idrara/) && has(/kusma|bulant[ıi]|kussmaul|asidoz|bilin[çc] bulan|keton|[çc]ok su i[çc]me|[çc]ok idrara|poli[üu]ri/)) {
    flags.push(flag('dka', 'Diyabet öyküsü + ketozis/hiperglisemi düşündüren bulgular', 'Diyabetik ketoasidoz veya hiperozmolar hiperglisemik durum düşünülmeli.',
      'Acil kan glukozu, keton (kan/idrar), kan gazı, elektrolit (özellikle K), böbrek fonksiyonu; IV sıvı ve insülin protokolü, potasyum takibi.', 'acil'));
  }

  // Ektopik gebelik
  if (has(/gebe|hamile|pregnan|adet gecik|son adet/) && has(/kar[ıi]n a[ğg]r|pelvik a[ğg]r|kas[ıi]k a[ğg]r/) && has(/vajinal kanama|vajen kanama|lekelenme|bay[ıi]l|senkop/)) {
    flags.push(flag('ectopic', 'Gebelik olasılığı + karın/pelvik ağrısı + vajinal kanama veya senkop', 'Ektopik gebelik (rüptür) dışlanmalı.',
      'Acil beta-hCG, kan grubu/Rh, hemoglobin, transvaginal ultrason ve kadın doğum konsültasyonu; hemodinamik instabilite varsa acil cerrahi/ resüsitasyon.', 'acil'));
  }

  // Testis torsiyonu
  if (has(/testis a[ğg]r|skrotal a[ğg]r|yumurta a[ğg]r|testiste [şs]i[şs]lik/)) {
    flags.push(flag('torsion', 'Akut testis/skrotal ağrısı', 'Testis torsiyonu cerrahi acil; saatler içinde müdahale gerekir.',
      'Acil üroloji konsültasyonu, Doppler ultrason; klinik şüphe yüksekse görüntüleme bekletmeden cerrahi eksplorasyon kararı.', 'acil'));
  }

  // Akut batın
  if (has(/kar[ıi]n a[ğg]r|abdominal a[ğg]r|epigastrik/)) {
    if (has(/defans|rebound|tahta kar[ıi]n|g[öo]bekte sertlik|dokunmakla [şs]iddetli|peritonit/)) {
      flags.push(flag('acute-abdomen', 'Karın ağrısı + peritonit bulguları (defans/rebound)', 'Akut batın (perforasyon, apandisit, iskemi, obstrüksiyon) dışlanmalı.',
        'Acil cerrahi konsültasyonu, NPO, damar yolu, sıvı, hemogram, laktat, lipaz, karaciğer/böbrek testleri, yatak başı US ve klinik uygunsa kontrastlı batın BT.', 'acil'));
    }
    if (has(/s[ıi]rta yay[ıi]lan|s[ıi]rta vuran|epigastrik.*s[ıi]rt/) && has(/kusma|bulant[ıi]/)) {
      flags.push(flag('pancreatitis', 'Epigastrik ağrı sırta yayılıyor + bulantı/kusma', 'Akut pankreatit düşünülmeli.',
        'Lipaz, karaciğer testleri, trigliserit, kalsiyum, batın US; erken sıvı resüsitasyonu, analjezi ve şiddet skorlaması (BISAP).', 'acil'));
    }
    if (has(/gebe|hamile/) && has(/kanama|lekelenme|ba[şs] d[öo]nmesi/)) {
      // Ektopik kuralı yukarıda; plasental abrupsiyon/akut batın uyarısı
      flags.push(flag('pregnancy-abdomen', 'Gebelikte karın ağrısı + kanama', 'Obstetrik acil (abrupsiyon, ektopik, erken doğum) dışlanmalı.', 'Acil kadın doğum değerlendirmesi, ultrason, kan grubu ve hemogram.', 'acil'));
    }
  }

  // Psikiyatrik acil
  if (has(/intihar|kendine zarar|kendimi [öo]ld[üu]r|ya[şs]amak istemiyor|overdoz|a[şs][ıi]r[ıi] doz ila[çc]/)) {
    flags.push(flag('psych', 'İntihar/kendine zarar düşüncesi veya aşırı doz', 'Acil psikiyatrik değerlendirme ve güvenlik gerekir.',
      'Hastayı yalnız bırakmayın, zarar araçlarını uzaklaştırın, tıbbi stabilizasyon ve acil psikiyatri değerlendirmesi; gerekirse acil servis/yatış.', 'acil'));
  }

  // Pediatrik dehidratasyon vb. genel
  if (has(/[çc]ocuk|bebek|infant/) && has(/emmiyor|a[ğg]z[ıi] kuruluk|g[öo]z ya[şs][ıi] yok|idrar[ıi] az|[çc]ok uyku|uyar[ıi]ya zor cevap/)) {
    flags.push(flag('pediatric-dehydration', 'Çocukta dehidratasyon/letarji belirtileri', 'Orta-ağır dehidratasyon veya sepsis dışlanmalı.',
      'Acil pediatrik değerlendirme, vital bulgular, kilo, elektrolit, glukoz, sıvı resüsitasyonu planı.', 'acil'));
  }

  return flags;
}

export function detectAllFlags(patient = {}, extraText = '', labs = null) {
  const flags = [...detectVitalFlags(patient), ...detectKeywordFlags(patient, extraText)];
  if (labs && Array.isArray(labs.items)) {
    for (const item of labs.items) {
      const nameWithValue = `${item.name} ${item.displayValue}${item.unit ? ' ' + item.unit : ''}`;
      if (item.critical) {
        flags.push(flag(`lab-${item.key}`, `Kritik laboratuvar: ${nameWithValue}`, item.yorum, item.yonlendirme, 'acil'));
      } else if (item.key === 'trop' && item.status === 'high') {
        flags.push(flag('lab-trop', `Troponin yüksekliği: ${nameWithValue}`, item.yorum, item.yonlendirme, 'acil'));
      } else if (item.key === 'lipase' && item.status === 'high' && item.value >= (item.refHigh || 60) * 3) {
        flags.push(flag('lab-lipase', `Belirgin lipaz yüksekliği: ${nameWithValue}`, item.yorum, item.yonlendirme, 'acil'));
      }
    }
  }
  // aynı id'yi tekilleştir
  const seen = new Set();
  return flags.filter((f) => (seen.has(f.id) ? false : (seen.add(f.id), true)));
}

// ——— Türkçe → İngilizce literatür terimleri ————————————————————————————

const TERM_MAP = [
  [/g[öo]ğ[üu]s a[ğg]r[ıi]|g[öo]ğ[üu]s s[ıi]k[ıi][şs]|retrosternal|prekordiyal/, 'chest pain'],
  [/nefes darl[ıi]|dispne|solunum s[ıi]k[ıi]nt[ıi]s[ıi]|k[ıi]sa nefes/, 'dyspnea'],
  [/[öo]ks[üu]r[üu]k/, 'cough'],
  [/ate[şs]|febril|y[üu]ksek [ıi]s[ıi]/, 'fever'],
  [/hematemez|kan kusma/, 'upper gastrointestinal bleeding'],
  [/melena|siyah d[ıi][şs]k[ıi]/, 'gastrointestinal bleeding'],
  [/hematokezya|rektal kanama|kanl[ıi] d[ıi][şs]k[ıi]/, 'lower gastrointestinal bleeding'],
  [/kar[ıi]n a[ğg]r|abdominal a[ğg]r|epigastrik|sa[ğg] [üu]st kadran|sa[ğg] alt kadran|sol alt kadran/, 'abdominal pain'],
  [/bulant[ıi]|kusma|istifra/, 'nausea vomiting'],
  [/ishal|diyare/, 'diarrhea'],
  [/kab[ıi]zl[ıi]k/, 'constipation'],
  [/ba[şs] a[ğg]r[ıi]s[ıi]|migren|sefal/, 'headache'],
  [/ba[şs] d[öo]nmesi|vertigo|sersemlik/, 'dizziness'],
  [/bay[ıi]lma|senkop|bayg[ıi]nl[ıi]k/, 'syncope'],
  [/[çc]arp[ıi]nt[ıi]|palpitasyon/, 'palpitations'],
  [/[öo]dem|[şs]i[şs]lik/, 'edema'],
  [/halsizlik|yorgunluk|k[ıi]rg[ıi]nl[ıi]k/, 'fatigue'],
  [/kilo kayb[ıi]|zay[ıi]flama/, 'weight loss'],
  [/diz[üu]ri|idrar yaparken yanma|idrar yanmas[ıi]|idrar yapamama|idrar retansiyon/, 'dysuria urinary retention'],
  [/hemat[üu]ri|idrarda kan|idrar kan/, 'hematuria'],
  [/yan a[ğg]r[ıi]s[ıi]|b[öo][ğg][üu]r a[ğg]r[ıi]s[ıi]|renal kolik|b[öo]brek a[ğg]r[ıi]s[ıi]/, 'flank pain renal colic'],
  [/s[ıi]k idrara|[ıi]drar s[ıi]kl[ıi][ğg][ıi]|idrar ka[çc][ıi]rma|pollak[üu]ri/, 'urinary frequency'],
  [/bo[ğg]az a[ğg]r[ıi]s[ıi]|farenjit|tonsillit/, 'sore throat'],
  [/kulak a[ğg]r[ıi]s[ıi]|otit/, 'otitis media'],
  [/d[öo]k[üu]nt[üu]|[üu]rtiker|kurde[şs]en|pete[şs]i|purpura|k[ıi]zar[ıi]kl[ıi]k/, 'rash'],
  [/eklem a[ğg]r[ıi]s[ıi]|artralji|artrit/, 'joint pain arthritis'],
  [/bel a[ğg]r[ıi]s[ıi]|s[ıi]rt a[ğg]r[ıi]s[ıi]|boyun a[ğg]r[ıi]s[ıi]/, 'back pain'],
  [/konf[üu]zyon|bilin[çc] bulan[ıi]kl[ıi][ğg][ıi]|bilin[çc] de[ğg]i[şs]ikli[ğg]i|deliryum|ensefalopati/, 'altered mental status'],
  [/n[öo]bet|konv[üu]lziyon|epilepsi/, 'seizure'],
  [/g[üu][çc] kayb[ıi]|kuvvet kayb[ıi]|uyu[şs]ma|y[üu]zde kayma|konu[şs]ma bozuk|afazi|hemipleji|hemiparezi|inme/, 'stroke'],
  [/gebe|hamile|pregnan/, 'pregnancy'],
  [/vajinal kanama|vajen kanama|lekelenme/, 'vaginal bleeding'],
  [/pelvik a[ğg]r[ıi]|kas[ıi]k a[ğg]r[ıi]s[ıi]/, 'pelvic pain'],
  [/testis a[ğg]r[ıi]s[ıi]|skrotal a[ğg]r[ıi]s[ıi]/, 'testicular torsion'],
  [/travma|d[üu][şs]me|kaza|yaralanma/, 'trauma'],
  [/yan[ıi]k/, 'burn'],
  [/zehirlenme|intoksikasyon|a[şs][ıi]r[ıi] doz|overdoz/, 'poisoning overdose'],
  [/anafilaksi|anaflaktik/, 'anaphylaxis'],
  [/diyabet|[şs]eker hastal[ıi][ğg][ıi]|hiperglisemi/, 'diabetes mellitus'],
  [/hipertansiyon|tansiyon y[üu]ksek/, 'hypertension'],
  [/anemi|kans[ıi]zl[ıi]k/, 'anemia'],
  [/b[öo]brek yetmezli|kreatinin y[üu]ksek/, 'acute kidney injury'],
  [/pankreatit/, 'acute pancreatitis'],
  [/pn[öo]moni|zat[üu]rre|akci[ğg]er enfeksiyon/, 'pneumonia'],
  [/kalp yetmezli|kalp yetersizli|konjestif/, 'heart failure'],
  [/koroner sendrom|miyokard enfarkt|kalp krizi|stemi|nstemi/, 'acute coronary syndrome'],
  [/ketoasidoz|dka/, 'diabetic ketoacidosis'],
  [/sepsis|septik [şs]ok/, 'sepsis'],
  [/tiroid|hipotiroid|hipertiroid/, 'thyroid disease'],
  [/idrar yolu enfeks|piyelonefrit|sistit|idrar enfeks/, 'urinary tract infection'],
  [/siroz|karaci[ğg]er yetmezli|hepatit|sar[ıi]l[ıi]k/, 'liver disease'],
  [/[üu]lseratif kolit|crohn|inflamatuar ba[ğg][ıi]rsak/, 'inflammatory bowel disease'],
  [/koah/, 'chronic obstructive pulmonary disease'],
  [/ast[ıi]m|h[ıi][ıi]lt[ıi]l[ıi] solunum/, 'asthma'],
  [/intihar|kendine zarar/, 'suicide self harm'],
  [/depresyon|anksiyete|panik atak|psikoz/, 'depression anxiety psychosis']
];

const LAB_TERM_MAP = {
  wbc: (i) => (i.status === 'low' ? 'leukopenia' : i.status === 'high' ? 'leukocytosis infection' : null),
  hgb: (i) => (i.status === 'low' ? 'anemia' : null),
  plt: (i) => (i.status === 'low' ? 'thrombocytopenia' : i.status === 'high' ? 'thrombocytosis' : null),
  crp: (i) => (i.status === 'high' ? 'inflammation infection' : null),
  pct: (i) => (i.status === 'high' ? 'sepsis bacterial infection' : null),
  glu: (i) => (i.status === 'high' ? 'hyperglycemia' : i.status === 'low' ? 'hypoglycemia' : null),
  hba1c: (i) => (i.status === 'high' ? 'diabetes mellitus' : null),
  crea: (i) => (i.status === 'high' ? 'acute kidney injury' : null),
  egfr: (i) => (i.status === 'low' ? 'chronic kidney disease' : null),
  na: (i) => (i.status === 'low' ? 'hyponatremia' : i.status === 'high' ? 'hypernatremia' : null),
  k: (i) => (i.status === 'low' ? 'hypokalemia' : i.status === 'high' ? 'hyperkalemia' : null),
  alt: (i) => (i.status === 'high' ? 'liver injury hepatitis' : null),
  ast: (i) => (i.status === 'high' ? 'liver injury hepatitis' : null),
  tbil: (i) => (i.status === 'high' ? 'jaundice cholestasis' : null),
  lipase: (i) => (i.status === 'high' ? 'acute pancreatitis' : null),
  amylase: (i) => (i.status === 'high' ? 'acute pancreatitis' : null),
  trop: (i) => (i.status === 'high' ? 'myocardial injury acute coronary syndrome' : null),
  bnp: (i) => (i.status === 'high' ? 'heart failure' : null),
  lactate: (i) => (i.status === 'high' ? 'lactic acidosis sepsis' : null),
  inr: (i) => (i.status === 'high' ? 'coagulopathy' : null),
  ddimer: (i) => (i.status === 'high' ? 'thrombosis pulmonary embolism' : null),
  tsh: (i) => (i.status !== 'normal' ? 'thyroid dysfunction' : null),
  b12: (i) => (i.status === 'low' ? 'vitamin b12 deficiency' : null),
  ferritin: (i) => (i.status === 'low' ? 'iron deficiency anemia' : null),
  calpro: (i) => (i.status === 'high' ? 'inflammatory bowel disease' : null),
  urine_nitrite: () => 'urinary tract infection',
  urine_le: () => 'urinary tract infection',
  hco3: (i) => (i.status === 'low' ? 'metabolic acidosis' : null),
  ph: (i) => (i.status === 'low' ? 'acidosis' : null)
};

function complaintEnglishTerms(patient = {}, extraText = '') {
  const txt = clinicalText(patient, extraText);
  const terms = [];
  for (const [re, term] of TERM_MAP) {
    if (testRe(re, txt) && !terms.includes(term)) terms.push(term);
  }
  return terms;
}

function labEnglishTerms(labs = null) {
  const terms = [];
  if (labs && Array.isArray(labs.items)) {
    for (const item of labs.items) {
      const fn = LAB_TERM_MAP[item.key];
      const t = fn ? fn(item) : null;
      if (t && !terms.includes(t)) terms.push(t);
    }
  }
  return terms;
}

function vitalEnglishTerms(patient = {}) {
  const v = vitalsOf(patient);
  const terms = [];
  const push = (cond, t) => {
    if (cond && !terms.includes(t)) terms.push(t);
  };
  if (v.temp !== null && v.temp >= 38) push(true, 'fever');
  if (v.temp !== null && v.temp <= 35) push(true, 'hypothermia sepsis');
  if (v.spo2 !== null && v.spo2 < 92) push(true, 'hypoxemia');
  if (v.sbp !== null && v.sbp < 90) push(true, 'hypotension shock');
  if (v.hr !== null && v.hr > 100) push(true, 'tachycardia');
  if (v.rr !== null && v.rr > 20) push(true, 'tachypnea');
  return terms;
}

export function englishTerms(patient = {}, extraText = '', labs = null) {
  const out = [];
  for (const t of [...complaintEnglishTerms(patient, extraText), ...labEnglishTerms(labs), ...vitalEnglishTerms(patient)]) {
    if (t && !out.includes(t)) out.push(t);
  }
  return out;
}

export function fallbackQueries(patient = {}, extraText = '', labs = null) {
  const complaint = complaintEnglishTerms(patient, extraText);
  const labTerms = labEnglishTerms(labs);
  const vital = vitalEnglishTerms(patient);
  const queries = [];
  if (complaint.length) {
    queries.push(complaint[0]);
    if (complaint[1]) queries.push(`${complaint[0]} ${complaint[1]}`);
  }
  if (labTerms.length) {
    queries.push(labTerms[0]);
    if (labTerms[1]) queries.push(`${labTerms[0]} ${labTerms[1]}`);
  }
  if (!queries.length && vital.length) {
    queries.push(vital.slice(0, 2).join(' '));
  }
  if (!queries.length) queries.push('clinical practice guideline');
  return [...new Set(queries)].slice(0, 4);
}

// ——— Yerel başlangıç tetkik önerileri ——————————————————————————————————

const T = (tetkik, amac, oncelik = 'hemen') => ({ tetkik, amac, oncelik });

function genericPanel(patient) {
  const age = patientAge(patient);
  const items = [
    T('Tam kan sayımı (hemogram)', 'Anemi, lökositoz/lökopeni, trombositopeni taraması', 'hemen'),
    T('CRP (ve gerekirse prokalsitonin)', 'İnflamasyon/enfeksiyon yükünün değerlendirilmesi', 'hemen'),
    T('Glukoz', 'Hiper/hipoglisemi taraması', 'hemen'),
    T('Üre, kreatinin, eGFR ve elektrolitler (Na, K, Cl)', 'Böbrek fonksiyonu, volüm ve elektrolit bozukluğu', 'hemen'),
    T('ALT, AST, ALP, GGT, total bilirubin', 'Hepatobiliyer hasar/kolestaz taraması', 'hemen'),
    T('Tam idrar tetkiki', 'İdrar yolu enfeksiyonu, hematüri, proteinüri, keton taraması', 'hemen')
  ];
  if ((age !== null && age >= 40) || testRe(/g[öo]ğ[üu]s|nefes|[çc]arp|senkop|hipertansiyon|diyabet/, normalizeTr(JSON.stringify(patient)))) {
    items.unshift(T('12 derivasyonlu EKG', 'Aritmi, iskemi veya iletim bozukluğu taraması', 'hemen'));
  }
  return items;
}

export function starterTests(patient = {}, extraText = '') {
  const txt = clinicalText(patient, extraText);
  const has = (re) => testRe(re, txt);
  const age = patientAge(patient);
  const female = patient.sex === 'female';

  if (has(/hematemez|kan kusma|melena|siyah d[ıi][şs]k[ıi]|hematokezya|rektal kanama|kanl[ıi] d[ıi][şs]k[ıi]|gizli kan pozitif/)) {
    return [
      T('Hemogram', 'Kanama şiddeti ve anemi değerlendirmesi', 'acil'),
      T('Kan grubu ve crossmatch', 'Transfüzyon hazırlığı', 'acil'),
      T('PT/INR, aPTT, fibrinojen', 'Koagülopati/DIC değerlendirmesi', 'acil'),
      T('Üre, kreatinin, elektrolitler, karaciğer testleri', 'Volüm durumu, karaciğer hastalığı ve bazal değerlendirme', 'acil'),
      T('Laktat', 'Doku hipoperfüzyonu değerlendirmesi', 'acil'),
      T('12 derivasyonlu EKG', 'Hipotansiyon/taşikardi varlığında kardiyak değerlendirme', 'acil'),
      T('Üst GIS endoskopisi', 'Tanı ve hemostaz; hemodinamik stabilizasyon sonrası erken dönemde', 'acil')
    ];
  }
  if (has(/g[öo]ğ[üu]s a[ğg]r[ıi]|g[öo]ğ[üu]s s[ıi]k[ıi][şs]|retrosternal|prekordiyal/)) {
    return [
      T('12 derivasyonlu EKG (ilk 10 dakika)', 'STEMI ve iskemik değişikliklerin erken tespiti', 'acil'),
      T('Yüksek duyarlı troponin (0/1–2 saat delta)', 'Miyokard hasarı/akut koroner sendrom değerlendirmesi', 'acil'),
      T('Tam kan sayımı, CRP', 'Anemi, enfeksiyon/inflamasyon', 'hemen'),
      T('Üre, kreatinin, elektrolitler, glukoz', 'Metabolik durum ve tedavi güvenliği', 'hemen'),
      T('Göğüs grafisi', 'Aort diseksiyonu, pnömoni, pnömotoraks, kalp yetmezliği', 'hemen'),
      T('D-dimer', 'Wells skoruna göre PE dışlaması (düşük/orta olasılık)', 'opsiyonel'),
      T('Yatak başı EKO', 'Bölgesel duvar hareket kusuru, perikardiyal efüzyon, sağ ventrikül yüklenmesi', 'opsiyonel'),
      T('Lipid paneli', 'Risk faktörü değerlendirmesi (akut dönemden sonra)', 'opsiyonel')
    ];
  }
  if (has(/nefes darl[ıi]|dispne|solunum s[ıi]k[ıi]nt[ıi]s[ıi]/)) {
    return [
      T('SpO2 ve arteriyel kan gazı', 'Hipoksemi ve asit-baz durumu', 'acil'),
      T('12 derivasyonlu EKG', 'İskemi, aritmi, PE bulguları', 'acil'),
      T('Troponin, NT-proBNP', 'Akut koroner sendrom ve kalp yetmezliği ayrımı', 'acil'),
      T('Tam kan sayımı, CRP, prokalsitonin', 'Enfeksiyon/inflamasyon değerlendirmesi', 'hemen'),
      T('Böbrek fonksiyonları ve elektrolitler', 'Metabolik bozukluk/renal nedenler', 'hemen'),
      T('Göğüs grafisi', 'Pnömoni, ödem, plevral efüzyon, pnömotoraks', 'hemen'),
      T('D-dimer (Wells ile) → CTPA', 'Pulmoner emboli değerlendirmesi', 'opsiyonel'),
      T('Yatak başı EKO / akciğer US', 'Kalp fonksiyonu, B çizgileri, efüzyon, pnömotoraks', 'opsiyonel')
    ];
  }
  if (has(/kar[ıi]n a[ğg]r|abdominal a[ğg]r|epigastrik|sa[ğg] [üu]st kadran|sa[ğg] alt kadran|sol alt kadran/)) {
    const list = [
      T('Tam kan sayımı, CRP', 'Enfeksiyon/inflamasyon ve anemi', 'hemen'),
      T('Lipaz', 'Akut pankreatit değerlendirmesi', 'hemen'),
      T('ALT, AST, ALP, GGT, total/direkt bilirubin', 'Hepatobiliyer nedenler', 'hemen'),
      T('Üre, kreatinin, elektrolitler', 'Dehidratasyon, böbrek fonksiyonu, elektrolit bozukluğu', 'hemen'),
      T('Tam idrar tetkiki', 'İdrar yolu enfeksiyonu, taş, gebelik ilişkisi', 'hemen'),
      T('Laktat', 'Ciddi hastalık/iskemi/şok göstergesi', 'opsiyonel'),
      T('Batın ultrasonografisi', 'Safra taşı/kolesistit, apandisit, aort anevrizması, ektopik gebelik', 'hemen'),
      T('Kontrastlı batın BT', 'Perforasyon, apandisit, obstrüksiyon, iskemi, pankreatit komplikasyonları (endikasyona göre)', 'opsiyonel')
    ];
    if (female && (age === null || (age >= 12 && age <= 55))) {
      list.splice(5, 0, T('Beta-hCG', 'Gebelik/ektopik gebelik dışlaması', 'hemen'));
    }
    return list;
  }
  if (has(/ate[şs]|febril|y[üu]ksek [ıi]s[ıi]|enfeksiyon/)) {
    return [
      T('Tam kan sayımı + formül', 'Lökositoz/lökopeni, nötrofil/lenfosit dağılımı', 'acil'),
      T('CRP ve prokalsitonin', 'İnflamasyon/enfeksiyon yükü', 'hemen'),
      T('Kan kültürü (2 set, antibiyotik öncesi)', 'Etken tespiti ve antibiyotik seçimi', 'acil'),
      T('Tam idrar tetkiki + idrar kültürü', 'Üriner enfeksiyon odağı', 'hemen'),
      T('Göğüs grafisi', 'Pnömoni/akciğer odağı', 'hemen'),
      T('Üre, kreatinin, elektrolitler, karaciğer testleri', 'Organ fonksiyonu ve kaynak değerlendirmesi', 'hemen'),
      T('Laktat', 'Sepsis/hipoperfüzyon taraması', 'acil'),
      T('Periferik yayma', 'Uygun klinik bağlamda (sitopeni, şüpheli hematolojik hastalık)', 'opsiyonel')
    ];
  }
  if (has(/ba[şs] a[ğg]r[ıi]s[ıi]|migren|konf[üu]zyon|bilin[çc]|n[öo]bet|inme|uyu[şs]ma|g[üu][çc] kayb|ba[şs] d[öo]nmesi|senkop|bay[ıi]lma/)) {
    return [
      T('Non-kontrast kraniyal BT', 'Kırmızı bayrak varsa kanama/kitle dışlaması (acil)', 'acil'),
      T('Glukoz, sodyum, kalsiyum, üre/kreatinin', 'Metabolik nedenlerin dışlanması', 'acil'),
      T('Tam kan sayımı, CRP, ESR', 'Enfeksiyon/inflamasyon taraması', 'hemen'),
      T('12 derivasyonlu EKG', 'Senkop/çarpıntı/iskemi değerlendirmesi', 'hemen'),
      T('Koagülasyon paneli (PT/INR, aPTT)', 'Kanama riski / antikoagülan kullanımı', 'hemen'),
      T('Kraniyal MR + MR anjiyografi', 'İskemik inme, vasküler patoloji, etyoloji (endikasyonla)', 'opsiyonel'),
      T('Lomber ponksiyon', 'Subaraknoid kanama (BT negatif+şüphe) veya menenjit (kontrendikasyon kontrolüyle)', 'opsiyonel')
    ];
  }
  if (has(/diz[üu]ri|idrar yaparken yanma|idrar yanma|idrar s[ıi]kl[ıi][ğg][ıi]|s[ıi]k idrara|piyelonefrit|idrar yolu enfeks/)) {
    return [
      T('Tam idrar tetkiki (mikroskopi dahil)', 'Piyüri, bakteriüri, hematüri, nitrit', 'hemen'),
      T('İdrar kültürü', 'Etken ve antibiyotik duyarlılığı', 'hemen'),
      T('Tam kan sayımı, CRP', 'Sistemik enfeksiyon/piyelonefrit değerlendirmesi', 'hemen'),
      T('Beta-hCG', 'Gebelik olasılığında güvenli tedavi seçimi', 'hemen'),
      T('Üre, kreatinin, elektrolitler', 'Böbrek fonksiyonu, sepsis/piyelonefrit', 'opsiyonel'),
      T('Batın/renal ultrasonografi', 'Obstrüksiyon, apse, taş (komplike/tekrarlayan olguda)', 'opsiyonel')
    ];
  }
  if (has(/ishal|diyare/)) {
    return [
      T('Tam kan sayımı, CRP', 'Şiddet ve inflamasyon değerlendirmesi', 'hemen'),
      T('Üre, kreatinin, elektrolitler', 'Dehidratasyon ve elektrolit kaybı', 'hemen'),
      T('Dışkı mikroskopisi / gaitada lökosit', 'İnflamatuar ishal ayrımı', 'hemen'),
      T('Kalprotektin (gaita)', 'İnflamatuar bağırsak hastalığı taraması', 'opsiyonel'),
      T('Dışkı kültürü / patojen paneli', 'Kanlı ishal, ateş, şiddetli seyir veya riskli hasta', 'opsiyonel'),
      T('C. difficile toksin/gen testi', 'Antibiyotik kullanımı, hastane yatışı veya şüpheli klinik', 'opsiyonel')
    ];
  }
  if (has(/bo[ğg]az a[ğg]r[ıi]s[ıi]|farenjit|tonsillit/)) {
    return [
      T('Hızlı Strep A testi (veya boğaz kültürü)', 'Grup A streptokok farenjiti tanısı', 'hemen'),
      T('Tam kan sayımı, CRP', 'Şiddetli seyir, derin boyun enfeksiyonu şüphesi veya klinik gerekçe', 'opsiyonel'),
      T('Enfeksiyöz mononükleoz testi (EBV)', 'Uzun süren seyir, lenfadenopati, splenomegali, hepatit bulgusu', 'opsiyonel')
    ];
  }
  if (has(/d[öo]k[üu]nt[üu]|[üu]rtiker|kurde[şs]en/)) {
    return [
      T('Tam kan sayımı + periferik yayma gerekirse', 'İlaç/alerji, eozinofili, trombositopeni, sistemik hastalık', 'hemen'),
      T('CRP, karaciğer/böbrek testleri', 'Sistemik tutulum/DRESS, vaskülit değerlendirmesi', 'hemen'),
      T('Cilt biyopsisi / dermatoloji konsültasyonu', 'Atipik, kalıcı veya sistemik bulgulu döküntü', 'opsiyonel')
    ];
  }
  return genericPanel(patient);
}

// ——— Yerel değerlendirme nesnesi (LLM şemasıyla aynı) ——————————————————

function patientSummary(patient = {}, profileInfo, labsCounts) {
  const parts = [];
  const age = patientAge(patient);
  if (age !== null) parts.push(`${age} yaş`);
  if (patient.sex === 'female') parts.push(patient.pregnancy === 'var' ? 'kadın (gebe)' : 'kadın');
  else if (patient.sex === 'male') parts.push('erkek');
  const v = patient.vitals || {};
  const vitals = [];
  if (v.temp) vitals.push(`T ${v.temp}°C`);
  if (v.sbp || v.dbp) vitals.push(`TA ${v.sbp || '?'}/${v.dbp || '?'}`);
  if (v.hr) vitals.push(`NA ${v.hr}/dk`);
  if (v.rr) vitals.push(`SS ${v.rr}/dk`);
  if (v.spo2) vitals.push(`SpO2 %${v.spo2}`);
  const complaint = String(patient.complaints || '').replace(/\s+/g, ' ').trim();
  let out = `${parts.join(' ')} hasta.`.trim();
  if (vitals.length) out += ` Vital bulgular: ${vitals.join(', ')}.`;
  if (complaint) out += ` Başvuru: ${complaint.slice(0, 400)}${complaint.length > 400 ? '…' : ''}`;
  if (labsCounts && labsCounts.total > 0) {
    out += ` ${labsCounts.total} laboratuvar değeri ayrıştırıldı (${labsCounts.abnormal} anormal, ${labsCounts.critical} kritik).`;
  }
  out += ` Değerlendirme profili: ${profileInfo.label}.`;
  out += ' Bu özet yerel kural motoruyla oluşturuldu; AI sentezi değildir.';
  return out;
}

export function buildFallbackPlanner({ patient = {}, profile = {}, extraText = '', labs = null }) {
  const p = describeProfile(profile);
  const flags = detectAllFlags(patient, extraText, labs);
  const summary = patientSummary(patient, p, labs?.counts);
  const queries = fallbackQueries(patient, extraText, labs);
  return {
    case_title: quickTitle(patient),
    clinical_summary: summary,
    differentials: [],
    red_flags: flags.map((f) => ({ finding: f.bulgu, rationale: f.gerekce })),
    search_queries: queries,
    uptodate_terms: englishTerms(patient, extraText, labs).slice(0, 4),
    _fallback: true
  };
}

export function quickTitle(patient = {}) {
  const complaint = String(patient.complaints || '').replace(/\s+/g, ' ').trim();
  let first = complaint.split(/[.,;!?\n]/)[0] || 'Yeni vaka';
  // Baştaki zaman/süre ifadelerini at (ör. "2 saattir", "3 gündür", "Sabah")
  first = first.replace(/^\s*(\d+\s*(dk|dakika|saat|gün|hafta|ay|yıl)\s*(tir|tır|dir|dır|tur|tür|dür|dür)?|sabah|bugün|dün|akşam|gece|yaklaşık)\s+/i, '').trim() || first;
  const words = first.split(' ').filter(Boolean).slice(0, 5).join(' ');
  const age = patientAge(patient);
  const sex = patient.sex === 'female' ? 'K' : patient.sex === 'male' ? 'E' : '';
  const suffix = [age !== null ? `${age}${sex}` : '', sex && age === null ? sex : ''].filter(Boolean).join('');
  return `${words || 'Yeni vaka'}${suffix ? ` · ${suffix}` : ''}`.slice(0, 80);
}

export function allTextFor(patient = {}, previousFollowups = [], followupText = '') {
  return [patient.complaints, patient.history, patient.knownDiagnosis, patient.labs, ...(previousFollowups || []), followupText]
    .filter(Boolean)
    .join('\n');
}

export function allLabsText(patient = {}, previousFollowups = [], followupText = '') {
  return [patient.labs, ...(previousFollowups || []), followupText].filter(Boolean).join('\n');
}

export function buildFallbackAssessment({
  patient = {},
  profile = {},
  previousFollowups = [],
  followupText = '',
  previousAssessment = null,
  isFollowUp = false,
  reason = '',
  sources = []
} = {}) {
  const p = describeProfile(profile);
  const allExtra = [...(previousFollowups || []), followupText].filter(Boolean).join('\n');
  const allText = allTextFor(patient, previousFollowups, followupText);
  const labs = interpretLabs(allLabsText(patient, previousFollowups, followupText), { sex: patient.sex });
  const flags = detectAllFlags(patient, allExtra, labs);
  const acil = flags.length > 0;
  const aciliyet = !acil ? 'planli' : flags.some((f) => f.seviye === 'resusitasyon' || f.seviye === 'acil') ? 'acil' : 'ivedi';

  const kirmizi = flags.map((f) => ({
    bulgu: f.bulgu,
    gerekce: `${f.gerekce} ${f.action}`.trim()
  }));

  const uniqueActions = [];
  for (const f of flags) {
    if (!uniqueActions.includes(f.action)) uniqueActions.push(f.action);
  }
  const hemen = [...uniqueActions];
  if (!isFollowUp) {
    hemen.push('Önerilen ilk tetkikleri isteyin ve hastayı uygun izlem alanına alın.');
    hemen.push('Tetkik sonuçlarını bu vaka dosyasına ekleyerek değerlendirmeyi güncelleyin.');
  } else {
    hemen.push('Laboratuvar değerlerini klinik durum ve önceki sonuçlarla karşılaştırın; kritik/anormal değerleri doğrulayın.');
    hemen.push('Kritik değerlerde acil düzeltme ve tekrar ölçüm planı yapın; yeni kırmızı bayrak gelişirse acil değerlendirin.');
  }
  if (!acil) {
    hemen.unshift('Vital bulguları değerlendirin; klinik instabilite yoksa ayaktan/ servis akışına uygun ilerleyin.');
  }

  const labYorumlari = labs.items
    .filter((x) => x.status !== 'normal')
    .map((x) => ({
      parametre: `${x.name}${x.critical ? ' (KRİTİK)' : ''}`,
      deger: `${x.displayValue}${x.unit ? ' ' + x.unit : ''}${x.status === 'high' ? ' ↑' : x.status === 'low' ? ' ↓' : ' (+)'} (ref: ${x.refText})`,
      yorum: x.yorum,
      yonlendirme: x.yonlendirme || 'Klinik bağlamla değerlendirin.'
    }));

  const tetkikler = isFollowUp ? [] : starterTests(patient, allExtra);

  const labCritList = labs.items.filter((x) => x.status !== 'normal').slice(0, 6).map((x) => `${x.short || x.name}: ${x.displayValue}${x.unit ? ' ' + x.unit : ''} (${x.status === 'high' ? 'yüksek' : x.status === 'low' ? 'düşük' : 'pozitif'})`);
  let klinikOzet = patientSummary(patient, p, labs.counts);
  if (isFollowUp) {
    klinikOzet += followupText ? ` Yeni bilgi: ${String(followupText).replace(/\s+/g, ' ').slice(0, 350)}${String(followupText).length > 350 ? '…' : ''}` : '';
    if (labCritList.length) klinikOzet += ` Öne çıkan laboratuvar bulguları: ${labCritList.join('; ')}.`;
  }

  const disposition = acil
    ? {
        karar: p.setting === 'acil_servis' || p.setting === 'yogun_bakim'
          ? 'Acil değerlendirme, stabilizasyon ve uygun konsültasyon (yerel güvenlik uyarısı)'
          : 'Acil servise / acil uzman değerlendirmesine yönlendirme',
        gerekce: 'Kırmızı bayrak ve/veya kritik laboratuvar bulgusu saptandı. Bu uyarı kural tabanlıdır; hekim değerlendirmesi esastır.',
        kriterler: ['Havayolu-solunum-dolaşım değerlendirmesi', 'Kritik değerleri doğrulama ve acil düzeltme', 'Uygun branş konsültasyonu']
      }
    : {
        karar: p.setting === 'poliklinik'
          ? 'Ayaktan değerlendirme; tetkik sonuçlarıyla yeniden değerlendirme'
          : p.setting === 'acil_servis'
            ? 'Acil serviste klinik değerlendirme ve tetkik sonuçlarına göre karar (gözlem/yatış/taburcu)'
            : 'Klinik değerlendirme ve önerilen tetkiklerin tamamlanması',
        gerekce: 'Yerel kural motoru kırmızı bayrak saptamadı; ancak bu bir dışlama veya tanı değildir.',
        kriterler: ['Tetkik sonuçlarını bu panele girin', 'Klinik kötüleşme veya yeni kırmızı bayrak gelişirse acil değerlendirme']
      };

  const belirsizlikler = [
    reason ||
      'AI sağlayıcısı yapılandırılmadığı için kanıta dayalı kılavuz sentezi, ayırıcı tanı ve tedavi planı üretilmedi. Ayarlar bölümünden bir sağlayıcı (Gemini, OpenAI, Anthropic, OpenRouter veya Ollama) yapılandırın.',
    'Yerel mod yalnızca kural tabanlı kırmızı bayrak uyarıları, başlangıç tetkik önerileri ve laboratuvar referans değerlendirmesi sunar; kesin tanı veya tedavi amacı taşımaz.',
    'İlaç dozları, kontrendikasyonlar ve lokal protokoller hekim tarafından doğrulanmalıdır.'
  ];
  if (sources.length) {
    belirsizlikler.push(`Literatür taraması ${sources.length} kaynak buldu; ancak AI sentezi olmadığı için bu kaynaklar özetlenmedi. Kaynaklar sağ panelde incelenebilir.`);
  }

  const ekSorular = isFollowUp
    ? []
    : [
        { soru: 'Semptomların başlangıcı, süresi ve seyri nasıl?', neden: 'Akut/kronik ayrımı ve aciliyet değerlendirmesi için.' },
        { soru: 'Ateş, kilo kaybı, gece terlemesi, son dönemde yeni ilaç veya seyahat öyküsü var mı?', neden: 'Enfeksiyon, malignite ve ilaç ilişkili nedenleri taramak için.' },
        { soru: 'Kronik hastalıklar, düzenli ilaçlar, alerjiler ve gebelik durumu nedir?', neden: 'Tedavi güvenliği ve ayırıcı tanı için.' },
        { soru: 'Aile öyküsünde benzer hastalık veya ani ölüm var mı?', neden: 'Kalıtsal/kardiyovasküler risk değerlendirmesi için.' }
      ];

  return {
    acil_durum: acil,
    aciliyet,
    klinik_ozet: klinikOzet,
    kirmizi_bayraklar: kirmizi,
    ayirici_tani: [],
    tetkikler,
    lab_yorumlari: labYorumlari,
    ek_anamnez_sorulari: ekSorular,
    hemen_yapilacaklar: [...new Set(hemen)].slice(0, 8),
    disposition,
    tedavi: [],
    konsultasyon: acil && isFollowUp
      ? []
      : [],
    izlem: [
      'Vital bulguları ve klinik durumu düzenli aralıklarla yeniden değerlendirin.',
      'Anormal laboratuvar değerlerini trend olarak izleyin; kritik değerleri tekrar ölçün.',
      'Kırmızı bayraklar geriledikçe veya yeni bulgular eklendikçe değerlendirmeyi güncelleyin.'
    ],
    taburcu_kriterleri: [],
    hasta_egitimi: [],
    bolum_notlari:
      'Bu değerlendirme **yerel güvenlik modu** ile üretildi. Uzmanlık alanınıza (`' + p.label + '`) özgü kılavuz sentezi için Ayarlar’dan AI sağlayıcısını yapılandırın. Sağ paneldeki literatür kaynakları, AI etkinleştirildiğinde [n] atıflarıyla sentezlenecek şekilde hazırlanmıştır.',
    guideline_ozeti: [],
    belirsizlikler,
    kaynaklar: [],
    _fallback: true
  };
}
