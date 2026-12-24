// KlinikRehber — uzmanlık ve bakım ortamı profilleri (hem sunucu hem tarayıcı kullanır)

export const SPECIALTIES = [
  {
    id: 'acil',
    label: 'Acil Tıp',
    lens:
      'Acil servis akışına göre düşün: triyaj/ESİ düzeyi, ABCDE ve vital stabilizasyonu, zaman-kritik tanıları erken dışlama, ilk 0-30 dakika müdahaleleri, acil konsültasyon eşikleri, gözlem süresi, yatış/YBÜ/sevk endikasyonu ve güvenli taburcu (safety-netting) kriterleri. Tetkikleri acilde sonuçlanma süresine göre sırala; taburculukta geri dönüş uyarılarını net ver.',
    societies: ['ACEP', 'WSES', 'Surviving Sepsis Campaign', 'AHA', 'ATLS', 'ERC']
  },
  {
    id: 'gastroenteroloji',
    label: 'Gastroenteroloji',
    lens:
      'Gastroenteroloji perspektifiyle düşün: GIS kanama skorları (Glasgow-Blatchford, Rockall, Forrest), endoskopi zamanlaması, karaciğer hastalığında Child-Pugh/MELD ve dekompanzasyon (varis, asit, SBP, hepatik ensefalopati), pankreatitte BISAP/Ranson/Atlanta sınıflaması ve erken resüsitasyon, IBD şiddet/aktivite ve tedavi basamakları, H. pylori/çölyak/IBS kırmızı bayrakları, malabsorpsiyon ve GIS tümörünü düşündüren alarm bulguları. Cerrahi/endoskopik girişim, transplant değerlendirmesi ve konsültasyon eşiklerini belirt; GIS dışı hayatı tehdit eden nedenleri de dışlama uyarısı ekle.',
    societies: ['ACG', 'AGA', 'AASLD', 'ASGE', 'ECCO', 'BSG', 'ESPGHAN', 'UEG', 'EASL']
  },
  {
    id: 'dahiliye',
    label: 'İç Hastalıkları',
    lens:
      'İç hastalıkları perspektifiyle sistemik ve komorbiditeleri bütünleştiren bir yaklaşım kur. Sıvı-elektrolit, asit-baz, böbrek/karaciğer fonksiyonu, ilaç etkileşimleri ve polifarmasiyi değerlendir; yatış/ayaktan izlem kararı, VTE proflaksisi, beslenme ve kronik hastalık yönetimini planla. Gerekli konsültasyonları ve tetkik zamanlamasını belirt.',
    societies: ['ACP', 'NICE', 'WHO', 'ESC', 'ADA', 'KDIGO', 'IDSA']
  },
  {
    id: 'kardiyoloji',
    label: 'Kardiyoloji',
    lens:
      'Kardiyoloji perspektifi: EKG ilk değerlendirmede (STEMI eşdeğerleri dahil); troponin algoritması (0/1-2 saat delta), HEART/GRACE/TIMI gibi risk skorları, akut koroner sendrom, kalp yetersizliği (NT-proBNP, konjesyon), aritmi, kapak hastalığı ve ani ölüm riskini düşün. Kateterlaboratuvarı/koroner anjiyografi zamanlaması, antitrombotik ve antikoagülan seçimi, hemodinamik izlem, cihaz tedavisi ve kardiyoloji konsültasyon eşiklerini belirt.',
    societies: ['ESC', 'ACC', 'AHA', 'HRS', 'EAPCI']
  },
  {
    id: 'gogus',
    label: 'Göğüs Hastalıkları',
    lens:
      'Göğüs Hastalıkları perspektifi: dispnenin ayırıcı tanısı, pnömoni/PSI/CURB-65, KOAH/GOLD, astım/GINA, pulmoner embolide Wells/PERC ve yaşa göre düzeltilmiş D-dimer, plevral efüzyon, tüberküloz ve malignite alarm bulguları; oksijen hedefi, inhaler tedavi, NIV/entübasyon endikasyonu, sigara bırakma ve uzun süreli oksijen planı. Balgam/plevra örneklemesi ve bronkoskopi endikasyonlarını değerlendir.',
    societies: ['ATS', 'ERS', 'GOLD', 'GINA', 'BTS', 'IDSA', 'WHO']
  },
  {
    id: 'noroloji',
    label: 'Nöroloji',
    lens:
      'Nöroloji perspektifi: inmede NIHSS, son iyi bilinen zaman, tromboliz/trombektomi penceresi ve geçici iskemik atakta ABCD2; kanama, status epileptikus, menenjit/ensefalit ve nöromusküler acilleri düşün. Nörogörüntüleme, LP zamanlaması, antiepileptik/trombolitik seçimi, izlem ve nöroloji/YBÜ konsültasyon eşiklerini belirt.',
    societies: ['AAN', 'AHA/ASA', 'EAN', 'ESO', 'ILAE']
  },
  {
    id: 'pediatri',
    label: 'Çocuk Sağlığı ve Hastalıkları',
    lens:
      'Çocuk hasta perspektifi: yaşa özgü normal vital bulgular ve dozlar, PEWS/yaşa göre değerlendirme, dehidratasyon, sepsis, febril nöbet, yenidoğan sarılığı, zehirlenme ve çocuk istismarı gibi durumları düşün. Küçük bebeklerde (özellikle <3 ay ateş) düşük eşikle ileri değerlendirme öner; kilo bazlı dozları belirt, aile eğitimi ve güvenli taburcu kriterlerini net ver.',
    societies: ['AAP', 'WHO', 'NICE', 'ESPGHAN', 'ESPID', 'PALS']
  },
  {
    id: 'kadindogum',
    label: 'Kadın Hastalıkları ve Doğum',
    lens:
      'Kadın doğum perspektifi: üreme çağındaki kadında gebelik testi (beta-hCG) ve ektopik gebelik; gebelikte kanama, hipertansiyon/pre-eklampsi, tromboemboli, erken doğum tehdidi, fetal hareket azalması, travma; jinekolojik aciller (torsiyon, pelvik inflamatuar hastalık) ve doğum sonrası komplikasyonları düşün. Obstetrik değerlendirme, ultrason, sevk ve konsültasyon eşiklerini, gebelikte güvenli ilaç seçimlerini belirt.',
    societies: ['ACOG', 'RCOG', 'SMFM', 'WHO', 'NICE', 'FIGO']
  },
  {
    id: 'genelcerrahi',
    label: 'Genel Cerrahi',
    lens:
      'Genel cerrahi perspektifi: akut karın ayırıcı tanısı, Alvarado/AIR gibi skorlar, perforasyon/obstrüksiyon/iskemi/kanama gibi cerrahi acilleri dışla; peritonit bulguları, NPO, sıvı resüsitasyonu, uygun antibiyotik zamanlaması, görüntüleme seçimi (US/CT), cerrahi eksplorasyon ve ameliyathane zamanlaması ile postoperatif izlem ve komplikasyonları planla.',
    societies: ['ACS', 'WSES', 'EAES', 'SAGES', 'AAST']
  },
  {
    id: 'nefroloji',
    label: 'Nefroloji',
    lens:
      'Nefroloji perspektifi: KDIGO evrelemesine göre AKI, idrar çıkışı, prerenal/renal/postrenal ayrımı, idrar mikroskopisi, elektrolit ve asit-baz bozuklukları, dirençli hipertansiyon, glomerüler hastalık ve kronik böbrek hastalığı komplikasyonlarını değerlendir; diyaliz endikasyonları (AEIOU), nefrotoksik ajanlardan kaçınma, böbrek dostu doz ayarı, biyopsi ve nefroloji konsültasyon zamanını belirt.',
    societies: ['KDIGO', 'ERA-EDTA', 'ASN', 'KDOQI']
  },
  {
    id: 'endokrinoloji',
    label: 'Endokrinoloji ve Metabolizma',
    lens:
      'Endokrinoloji perspektifi: diyabetik ketoasidoz/hiperozmolar hiperglisemik durum, hipoglisemi, tiroid fırtınası/miksödem koması, adrenal kriz, elektrolit bozuklukları (Na/K/Ca) ve hipofiz hastalıklarını düşün; hormon tetkiklerinin doğru zamanlaması ve yorumu, damar yolu-insülin/potasyum protokolü, doz ayarı, izlem ve endokrinoloji konsültasyon eşiklerini belirt.',
    societies: ['ADA', 'AACE', 'ETA', 'Endocrine Society', 'ESE']
  },
  {
    id: 'enfeksiyon',
    label: 'Enfeksiyon Hastalıkları',
    lens:
      'Enfeksiyon Hastalıkları perspektifi: sepsis taraması ve 1 saatlik demet, kültürlerin antibiyotik öncesi alınması, kaynak kontrolü, ampirik/hedefe yönelik antibiyotik seçimi (yerel direnç ve antibiyotik yönetimi uyarısı), izolasyon, proflaksi, HIV/tüberküloz ve temas sonrası bulaş yönetimi, ateş odağı ve tekrarlayan ateş değerlendirmesi. Antibiyotik doz/renal ayar ve kültür sonuçlarına göre de-eskalasyon planı ver.',
    societies: ['IDSA', 'CDC', 'WHO', 'ESCMID', 'ECDC', 'SHEA']
  },
  {
    id: 'hematoloji',
    label: 'Hematoloji',
    lens:
      'Hematoloji perspektifi: sitopeniler (anemi, lökopeni, trombositopeni), kanama ve tromboz, acil hematolojik durumlar (febril nötropeni, tümör lizis, DIC, TTP, hiperlökostaz), transfüzyon endikasyonları, antikoagülan yönetimi, kemik iliği/biyopsi ve immünofenotipleme endikasyonları ile hematoloji konsültasyon eşiklerini belirt; periferik yayma ve koagülasyon değerlendirmesini planla.',
    societies: ['ASH', 'EHA', 'NCCN', 'ISTH', 'BSH']
  },
  {
    id: 'onkoloji',
    label: 'Tıbbi Onkoloji',
    lens:
      'Tıbbi Onkoloji perspektifi: kanser hastasında acil durumlar (febril nötropeni, tümör lizis, omurilik basısı, VTE, hiperkalsemi, SVC sendromu, bağırsak obstrüksiyonu), performans durumu, tedavi toksisiteleri, kemoterapi/immünoterapi yan etkileri ve palyatif bakım ihtiyacını değerlendir; acil yönlendirme eşikleri, doz modifikasyonları ve multidisipliner konsültasyonu planla.',
    societies: ['NCCN', 'ASCO', 'ESMO', 'MASCC', 'NICE']
  },
  {
    id: 'yogunbakim',
    label: 'Yoğun Bakım',
    lens:
      'Yoğun bakım perspektifi: ABCDE, hemodinamik monitörizasyon, şok tipleri, vazopressör/inotrop desteği, sepsis 1 saat demeti, mekanik ventilasyon endikasyonu ve akciğer koruyucu ayarlar, sedasyon/analjezi, deliryum, nutrisyon, VTE ve stres ülseri proflaksisi, organ destekleri (RRT, EKMO değerlendirmesi), aile görüşmesi ve yoğun bakım endikasyonu/yararsızlık değerlendirmesini planla.',
    societies: ['SCCM', 'ESICM', 'Surviving Sepsis Campaign', 'ATS/ESICM']
  },
  {
    id: 'aile',
    label: 'Aile Hekimliği',
    lens:
      'Aile hekimliği perspektifi: ayaktan birinci basamak yönetimi, pretest olasılığına göre akılcı tetkik seçimi (gereksiz tetkikten kaçınma), alarm bulgularında acil yönlendirme, kronik hastalık yönetimi, koruyucu hekimlik/aşılama, ilaç etkileşimleri ve hasta eğitimi; hangi durumda uzmana sevk edileceği, kontrol süresi ve güvenli taburcu (safety-netting) kriterlerini net ver.',
    societies: ['USPSTF', 'NICE', 'WHO', 'CDC', 'ACP', 'WONCA']
  },
  {
    id: 'romatoloji',
    label: 'Romatoloji',
    lens:
      'Romatoloji perspektifi: inflamatuar artrit, bağ dokusu hastalıkları ve vaskülit ayırıcı tanısı; ANA/ENA/ANCA/RF/anti-CCP gibi testlerin uygun endikasyon ve ön test olasılığıyla istenmesi; akut gut/pseudogut, septik artrit dışlaması, skleroderma renal krizi, miyozit, vaskülitik organ tutulumu ve biyolojik/DMARD tedavi öncesi taramaları; acil immünsüpresyon ve romatoloji konsültasyon eşiklerini belirt.',
    societies: ['ACR', 'EULAR', 'OMERACT']
  },
  {
    id: 'ortopedi',
    label: 'Ortopedi ve Travmatoloji',
    lens:
      'Ortopedi ve travmatoloji perspektifi: travma mekanizması ve nörovasküler muayene, açık kırık, kompartman sendromu, kauda equina, septik artrit, kalça kırığı ve pelvik travma gibi aciller; uygun görüntüleme (direkt grafi, BT, MR) seçimi, atel/redüksiyon/analjezi, tromboemboli proflaksisi, cerrahi zamanlama ve rehabilitasyon planı.',
    societies: ['AAOS', 'OTA', 'AO Foundation', 'BOAST', 'ESSKA']
  },
  {
    id: 'uroloji',
    label: 'Üroloji',
    lens:
      'Üroloji perspektifi: renal kolik, akut üriner retansiyon, idrar yolu enfeksiyonu/pyelonefrit, sepsis, hematüri, testis torsiyonu, priapizm, Fournier gangreni ve travma gibi acilleri düşün; idrar tetkiki/kültür, kreatinin, görüntüleme seçimi (US/BT), analjezi, antibiyotik, dekompresyon (kateter/perkütan nefrostomi) ve üroloji konsültasyon eşiklerini belirt.',
    societies: ['AUA', 'EAU', 'SIU', 'ICS']
  },
  {
    id: 'psikiyatri',
    label: 'Psikiyatri',
    lens:
      'Psikiyatri perspektifi: intihar/kendine zarar riski, ajitasyon, akut psikoz, madde intoksikasyonu/yoksunluğu, deliryum, katatoni, nöroleptik malign sendrom/serotonin sendromu ve organik nedenleri dışlama; güvenlik değerlendirmesi, yasal/etik bildirim, farmakolojik olmayan yaklaşım, ilaç etkileşimleri, izlem ve psikiyatri konsültasyon/yatış endikasyonlarını belirt.',
    societies: ['APA', 'NICE', 'WHO', 'WFSBP', 'RANZCP']
  },
  {
    id: 'beyin_cerrahi',
    label: 'Beyin ve Sinir Cerrahisi',
    lens:
      'Beyin ve sinir cerrahisi perspektifi: travmatik beyin hasarı (GKS, pupil, NICE/Canadian CT kuralları), intrakraniyal basınç artışı, subaraknoid/intraserebral kanama, hidrosefali, omurga travması ve kauda equina sendromu; nörogörüntüleme seçimi, osmoterapi/cerrahi dekompresyon endikasyonları, nörolojik izlem ve acil beyin cerrahisi konsültasyon eşiklerini belirt.',
    societies: ['AANS', 'CNS', 'WFNS', 'NICE', 'Brain Trauma Foundation']
  },
  {
    id: 'diger',
    label: 'Diğer / Genel Klinik',
    lens:
      'Genel klinik perspektifi: hastayı sistemik ve güvenli biçimde değerlendir; hayatı tehdit eden durumları dışla, akılcı tetkik seç, kanıta dayalı tedavi ve uygun konsültasyon/yönlendirme planı yap.',
    societies: ['NICE', 'WHO', 'CDC', 'ACP', 'Cochrane']
  }
];

export const CARE_SETTINGS = [
  {
    id: 'acil_servis',
    label: 'Acil Servis',
    lens:
      'Çalışma ortamı acil servis: hızlı triyaj ve stabilizasyon, zaman-kritik tanıların erken dışlanması, acil tetkiklerin hazır bulunma süresine göre seçimi, gözlem süresi, yatış/YBÜ/sevk/taburcu kararı ve güvenli taburcu (safety-netting) ön planda olsun. Acil konsültasyon gerektiren durumlarda bölüm ve zamanlamayı net belirt.'
  },
  {
    id: 'poliklinik',
    label: 'Poliklinik / Ayaktan',
    lens:
      'Çalışma ortamı poliklinik/ayaktan: pretest olasılığına dayalı akılcı tetkik seçimi, gereksiz ileri tetkikten kaçınma, ayaktan tedavi başlangıcı, hangi durumda acil servise yönlendirileceği, kontrol süresi ve hasta eğitimi ön planda olsun. Yatış gerektiren durumu açıkça belirt.'
  },
  {
    id: 'yatan_servis',
    label: 'Yatan Hasta Servisi',
    lens:
      'Çalışma ortamı yatan hasta servisi: günlük takip planı, tetkik zamanlaması, tedavi doz/renal-hepatik ayarı, VTE ve diğer proflaksiler, konsültasyon, bakım düzeyi yükseltme (YBÜ) kriterleri ve taburcu planı ön planda olsun.'
  },
  {
    id: 'yogun_bakim',
    label: 'Yoğun Bakım',
    lens:
      'Çalışma ortamı yoğun bakım: hemodinamik ve nörolojik monitörizasyon, organ destekleri, ventilasyon/sedasyon-analjezi, nutrisyon, sepsis demeti, ilaç doz ayarı, aile görüşmesi ve yoğun bakım endikasyon/yararsızlık değerlendirmesi ön planda olsun.'
  },
  {
    id: 'konsultasyon',
    label: 'Konsültasyon',
    lens:
      'Çalışma ortamı konsültasyon: hastayı isteyen bölüme kendi uzmanlık alanında net önerilerle yanıt ver; tanısal yaklaşımı ve girişim gerekliliğini belirt, birincil yönetimi isteyen hekimde bırak, takip sıklığı ve tekrar konsültasyon eşiğini yaz.'
  }
];

export const DEFAULT_PROFILE = { specialty: 'acil', setting: 'acil_servis', roleNote: '' };

export const TEXTBOOKS = [
  { id: 'harrison', title: "Harrison's Principles of Internal Medicine", area: 'Genel dahiliye', specialties: ['*'] },
  { id: 'goldmancecil', title: 'Goldman-Cecil Medicine', area: 'Genel dahiliye', specialties: ['*'] },
  { id: 'robbins', title: 'Robbins & Cotran Pathologic Basis of Disease', area: 'Patofizyoloji', specialties: ['*'] },
  { id: 'uptodate', title: 'UpToDate', area: 'Klinik karar desteği (abonelik)', specialties: ['*'], restricted: true },
  { id: 'tintinalli', title: "Tintinalli's Emergency Medicine: A Comprehensive Study Guide", area: 'Acil tıp', specialties: ['acil', 'diger'] },
  { id: 'rosen', title: "Rosen's Emergency Medicine", area: 'Acil tıp', specialties: ['acil'] },
  { id: 'braunwald', title: "Braunwald's Heart Disease: A Textbook of Cardiovascular Medicine", area: 'Kardiyoloji', specialties: ['kardiyoloji', 'dahiliye', 'acil', 'yogunbakim'] },
  { id: 'sleisenger', title: "Sleisenger and Fordtran's Gastrointestinal and Liver Disease", area: 'Gastroenteroloji', specialties: ['gastroenteroloji', 'genelcerrahi', 'dahiliye'] },
  { id: 'mandell', title: "Mandell, Douglas, and Bennett's Principles and Practice of Infectious Diseases", area: 'Enfeksiyon hastalıkları', specialties: ['enfeksiyon', 'dahiliye', 'acil', 'yogunbakim', 'pediatri'] },
  { id: 'sabiston', title: 'Sabiston Textbook of Surgery', area: 'Genel cerrahi', specialties: ['genelcerrahi', 'acil', 'ortopedi'] },
  { id: 'nelson', title: 'Nelson Textbook of Pediatrics', area: 'Pediatri', specialties: ['pediatri', 'acil'] },
  { id: 'williams', title: 'Williams Obstetrics', area: 'Kadın doğum', specialties: ['kadindogum', 'acil'] },
  { id: 'berek', title: "Berek & Novak's Gynecology", area: 'Jinekoloji', specialties: ['kadindogum'] },
  { id: 'murraynadel', title: "Murray & Nadel's Textbook of Respiratory Medicine", area: 'Göğüs hastalıkları', specialties: ['gogus', 'dahiliye', 'acil', 'yogunbakim'] },
  { id: 'bradley', title: "Bradley's Neurology in Clinical Practice", area: 'Nöroloji', specialties: ['noroloji', 'beyin_cerrahi', 'dahiliye'] },
  { id: 'brenner', title: "Brenner and Rector's The Kidney", area: 'Nefroloji', specialties: ['nefroloji', 'dahiliye', 'yogunbakim'] },
  { id: 'williamsendo', title: 'Williams Textbook of Endocrinology', area: 'Endokrinoloji', specialties: ['endokrinoloji', 'dahiliye'] },
  { id: 'williamsheme', title: 'Williams Hematology', area: 'Hematoloji', specialties: ['hematoloji', 'dahiliye', 'onkoloji'] },
  { id: 'devita', title: "DeVita, Hellman, and Rosenberg's Cancer: Principles & Practice of Oncology", area: 'Onkoloji', specialties: ['onkoloji', 'hematoloji'] },
  { id: 'firestein', title: "Firestein & Kelley's Textbook of Rheumatology", area: 'Romatoloji', specialties: ['romatoloji', 'dahiliye'] },
  { id: 'miller', title: "Miller's Anesthesia", area: 'Anestezi / yoğun bakım', specialties: ['yogunbakim', 'acil'] },
  { id: 'rockwood', title: "Rockwood and Green's Fractures in Adults", area: 'Ortopedi', specialties: ['ortopedi', 'acil'] },
  { id: 'kaplan', title: "Kaplan & Sadock's Comprehensive Textbook of Psychiatry", area: 'Psikiyatri', specialties: ['psikiyatri'] },
  { id: 'youmans', title: 'Youmans and Winn Neurological Surgery', area: 'Beyin ve sinir cerrahisi', specialties: ['beyin_cerrahi', 'noroloji'] },
  { id: 'campbell', title: "Campbell-Walsh-Wein Urology", area: 'Üroloji', specialties: ['uroloji'] }
];

export function specialtyById(id) {
  return SPECIALTIES.find((s) => s.id === id) || SPECIALTIES[SPECIALTIES.length - 1];
}

export function settingById(id) {
  return CARE_SETTINGS.find((s) => s.id === id) || CARE_SETTINGS[0];
}

export function describeProfile(profile = {}) {
  const spec = specialtyById(profile.specialty);
  const setting = settingById(profile.setting);
  const roleNote = String(profile.roleNote || '').trim().slice(0, 600);
  return {
    specialty: spec.id,
    specialtyLabel: spec.label,
    setting: setting.id,
    settingLabel: setting.label,
    lens: spec.lens,
    settingLens: setting.lens,
    societies: spec.societies,
    roleNote,
    label: `${spec.label} · ${setting.label}`,
    fullLens: `${spec.lens}\n${setting.lens}${roleNote ? `\nKullanıcının ek rol notu: ${roleNote}` : ''}`
  };
}

export function textbooksFor(specialtyId) {
  const id = specialtyById(specialtyId).id;
  return TEXTBOOKS.filter((b) => b.specialties.includes('*') || b.specialties.includes(id));
}
