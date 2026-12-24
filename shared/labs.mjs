// KlinikRehber — laboratuvar metni ayrıştırma ve referans aralığı değerlendirmesi
// Hem sunucu (yerel güvenlik motoru) hem tarayıcı (canlı etiketler) tarafından kullanılır.

const R = (female, male) => ({ female, male });

export const LAB_TESTS = [
  {
    key: 'wbc', name: 'Lökosit (WBC)', short: 'WBC', group: 'Hemogram', unit: '10³/µL',
    aliases: ['wbc', 'lökosit', 'lökosit sayısı', 'akyuvar', 'lue', 'lökositler'],
    low: 4, high: 10.5, criticalLow: 2, criticalHigh: 30, decimals: 1,
    scale: (v) => (v > 100 ? v / 1000 : v), sanity: (v) => v >= 0 && v <= 500,
    contextExclude: /(idrar|ürin|urin|sediment)\s*$/,
    highText: 'Lökositoz (WBC yüksekliği): enfeksiyon, inflamasyon, stres, steroid etkisi veya hematolojik nedenlerle olabilir.',
    highAction: 'Klinik odak, nötrofil/lenfosit dağılımı ve CRP ile birlikte değerlendirin; belirgin yükseklikte periferik yayma düşünün.',
    lowText: 'Lökopeni (WBC düşüklüğü): viral enfeksiyon, ilaç etkisi, otoimmün hastalık veya kemik iliği baskılanması olabilir.',
    lowAction: 'Nötrofil sayısını değerlendirin; ateş varsa febril nötropeni açısından acil değerlendirin.',
    criticalHighText: 'Kritik lökositoz: ciddi enfeksiyon, lösemik tablo veya lökostaz açısından acil değerlendirme gerekir.',
    criticalLowText: 'Kritik lökopeni: ağır nötropeni ve ciddi enfeksiyon riski; acil değerlendirin.'
  },
  {
    key: 'neu_pct', name: 'Nötrofil %', short: 'Neu%', group: 'Hemogram', unit: '%',
    aliases: ['nötrofil yüzdesi', 'nötrofil %', 'nötrofil oranı', 'neu%', 'neu %', 'nötrofil'], low: 40, high: 70, decimals: 0,
    highText: 'Nötrofili: bakteriyel enfeksiyon, inflamasyon, stres yanıtı veya steroid etkisi.',
    highAction: 'Mutlak nötrofil sayısı ve klinik odak ile korele edin.',
    lowText: 'Nötropeni: viral enfeksiyon, ilaç toksisitesi veya kemik iliği yetmezliği olabilir.',
    lowAction: 'Mutlak nötrofil sayısını (ANC) hesaplayın; ateş varsa acil değerlendirin.'
  },
  {
    key: 'lym_pct', name: 'Lenfosit %', short: 'Lym%', group: 'Hemogram', unit: '%',
    aliases: ['lenfosit yüzdesi', 'lenfosit %', 'lenfosit oranı', 'lym%', 'lym %', 'lenfosit'], low: 20, high: 45, decimals: 0,
    highText: 'Lenfositoz: viral enfeksiyonlar, kronik inflamasyon veya lenfoproliferatif hastalıklar.',
    highAction: 'Kalıcı yükseklikte periferik yayma ve klinik değerlendirme.',
    lowText: 'Lenfopeni: akut stres, steroid, viral enfeksiyon veya immünsüpresyon.',
    lowAction: 'Klinik bağlam ve diğer hemogram parametreleri ile değerlendirin.'
  },
  {
    key: 'hgb', name: 'Hemoglobin', short: 'Hb', group: 'Hemogram', unit: 'g/dL',
    aliases: ['hemoglobin', 'hgb', 'hb'], low: R(12, 13), high: R(15.5, 17), criticalLow: 7, criticalHigh: 20, decimals: 1,
    highText: 'Hemoglobin yüksekliği: dehidratasyon, kronik hipoksi (KOAH, yüksek rakım), sigara veya polisitemi.',
    highAction: 'Hidratasyon, oksijenasyon ve polisitemi nedenlerini değerlendirin.',
    lowText: 'Anemi: demir eksikliği, kan kaybı, kronik hastalık, B12/folat eksikliği veya hemoliz olabilir.',
    lowAction: 'Semptomlar, retikülosit, periferik yayma, demir/B12/folat ve gizli kan kaynağı araştırın.',
    criticalLowText: 'Kritik anemi (Hb <7 g/dL): aktif kanama, hemodinamik bozulma veya kardiyopulmoner hastalıkta transfüzyon eşiği klinik duruma göre acilen değerlendirilmelidir.',
    criticalHighText: 'Kritik hemoglobin yüksekliği (polistemia): tromboz riski ve altta yatan neden acilen değerlendirilmeli.'
  },
  {
    key: 'hct', name: 'Hematokrit', short: 'Hct', group: 'Hemogram', unit: '%',
    aliases: ['hematokrit', 'hct', 'hkt'], low: R(36, 40), high: R(46, 52), decimals: 1,
    highText: 'Hematokrit yüksekliği: dehidratasyon, hipoksi veya polisitemi.',
    highAction: 'Hidratasyon durumu ve hemoglobin ile birlikte değerlendirin.',
    lowText: 'Hematokrit düşüklüğü: anemi veya hemodilüsyon.',
    lowAction: 'Hemoglobin, MCV ve retikülosit ile değerlendirin.'
  },
  {
    key: 'mcv', name: 'MCV', short: 'MCV', group: 'Hemogram', unit: 'fL',
    aliases: ['mcv', 'ortalama eritrosit hacmi'], low: 80, high: 100, decimals: 0,
    highText: 'Makrositoz: B12/folat eksikliği, alkol, hipotiroidi, karaciğer hastalığı veya miyelodisplazi.',
    highAction: 'B12, folat, TSH, karaciğer testleri ve periferik yayma düşünün.',
    lowText: 'Mikrositoz: demir eksikliği (en sık), talasemi veya kronik hastalık anemisi.',
    lowAction: 'Demir çalışmaları (ferritin, TSAT), periferik yayma ve gerekirse hemoglobin elektroforezi.'
  },
  {
    key: 'plt', name: 'Trombosit', short: 'PLT', group: 'Hemogram', unit: '10³/µL',
    aliases: ['trombosit', 'platelet', 'plt', 'trombosit sayısı'], low: 150, high: 400, criticalLow: 20, criticalHigh: 1000, decimals: 0,
    scale: (v) => (v > 2000 ? v / 1000 : v), sanity: (v) => v >= 0 && v <= 5000,
    highText: 'Trombositoz: reaktif nedenler (inflamasyon, demir eksikliği, splenektomi, kanama) veya miyeloproliferatif hastalıklar.',
    highAction: 'CRP, demir, klinik bağlam; kalıcı belirgin yükseklikte hematoloji değerlendirmesi.',
    lowText: 'Trombositopeni: ilaç, enfeksiyon, otoimmün (ITP), DIC, karaciğer hastalığı veya kemik iliği baskılanması.',
    lowAction: 'Periferik yayma, PT/aPTT, fibrinojen, karaciğer testleri; kanama bulgularını sorgulayın.',
    criticalLowText: 'Kritik trombositopeni (<20 ×10³/µL): spontan kanama riski; acil hematoloji değerlendirmesi ve kanama önlemleri.',
    criticalHighText: 'Kritik trombositoz: tromboz/kanama riski; hematoloji değerlendirmesi.'
  },
  {
    key: 'crp', name: 'CRP', short: 'CRP', group: 'İnflamasyon', unit: 'mg/L',
    aliases: ['crp', 'hscrp', 'hs-crp', 'c-reaktif protein', 'c reaktif protein'], low: 0, high: 5, decimals: 1,
    highText: 'CRP yüksekliği inflamasyon/bakteriyel enfeksiyon göstergesidir; tek başına tanı koydurmaz. Belirgin yükseklik (ör. >100 mg/L) ciddi bakteriyel enfeksiyon veya septik tabloyu düşündürür.',
    highAction: 'Klinik odak, WBC, prokalsitonin ve görüntüleme ile korele edin; tedavi yanıtı için trend takibi yararlıdır.',
    lowText: 'CRP normal/negatif.',
    lowAction: 'Klinik şüphe yüksekse normal CRP enfeksiyonu dışlamaz.'
  },
  {
    key: 'pct', name: 'Prokalsitonin', short: 'PCT', group: 'İnflamasyon', unit: 'ng/mL',
    aliases: ['prokalsitonin', 'procalcitonin', 'pct'], low: 0, high: 0.5, decimals: 2,
    highText: 'Prokalsitonin yüksekliği bakteriyel enfeksiyon/sepsisi destekler; viral enfeksiyon ve otoimmün durumlarda hafif yükselebilir.',
    highAction: 'Klinik ve kültürlerle birlikte değerlendirin; antibiyotik başlangıç/bitiş kararında trendi kullanın.',
    lowText: 'Prokalsitonin düşük.',
    lowAction: 'Düşük değer bakteriyel enfeksiyonu desteklemez; lokal enfeksiyonda normal olabilir.'
  },
  {
    key: 'esr', name: 'Sedimantasyon (ESR)', short: 'ESR', group: 'İnflamasyon', unit: 'mm/sa',
    aliases: ['sedimantasyon', 'esr', 'sedim', 'eritrosit sedimantasyon hızı'], low: 0, high: R(20, 15), decimals: 0,
    highText: 'Sedimantasyon yüksekliği nonspesifik inflamasyon göstergesidir (enfeksiyon, romatolojik hastalık, malignite, anemi).',
    highAction: 'CRP ve klinik bağlamla birlikte değerlendirin; çok yüksek değerlerde temporal arterit, PMR, enfeksiyon veya malignite düşünün.',
    lowText: 'Sedimantasyon düşük.',
    lowAction: 'Genellikle klinik önemi yoktur (polisitemi, orak hücre hastalığında düşük olabilir).'
  },
  {
    key: 'ferritin', name: 'Ferritin', short: 'Ferritin', group: 'Hemogram', unit: 'ng/mL',
    aliases: ['ferritin'], low: R(15, 24), high: R(307, 336), decimals: 0,
    highText: 'Ferritin akut faz reaktandır; yükseklik inflamasyon, demir yüklenmesi, karaciğer hastalığı veya malignitede görülebilir. Çok yüksek değerlerde hemofagositoz/HLH düşünün.',
    highAction: 'CRP, transferrin satürasyonu ve karaciğer testleriyle değerlendirin.',
    lowText: 'Düşük ferritin demir eksikliğini güçlü destekler.',
    lowAction: 'Anemi varsa neden (GI kan kaybı, menstürasyon, malabsorpsiyon) araştırın; demir replasmanı düşünün.'
  },
  {
    key: 'glu', name: 'Glukoz', short: 'Glu', group: 'Metabolik', unit: 'mg/dL',
    aliases: ['glukoz', 'glucose', 'kan şekeri', 'açlık kan şekeri', 'açlık glukozu', 'glu'], low: 70, high: 100, criticalLow: 54, criticalHigh: 400, decimals: 0,
    refNote: 'Açlık referansı 70–100 mg/dL; tokluk/rastgele ölçümde laboratuvar referansına bakın.',
    highText: 'Hiperglisemi: diyabet veya stres hiperglisemisi; açlık/tokluk durumunu dikkate alın.',
    highAction: 'HbA1c ile doğrulayın; semptom varsa keton/kan gazı bakın; çok yüksek değerlerde DKA/HHS açısından acil değerlendirin.',
    lowText: 'Hipoglisemi: insülin/ilaç, uzamış açlık, sepsis, adrenal yetmezlik veya insülinoma.',
    lowAction: 'Semptomları sorgulayın, glukometri ile doğrulayın; semptomatikse IV glukoz.',
    criticalLowText: 'Kritik hipoglisemi (<54 mg/dL): hemen IV glukoz ve glukagon düşünün; nedeni araştırın.',
    criticalHighText: 'Kritik hiperglisemi (≥400 mg/dL): DKA/HHS açısından acil değerlendirme, keton, kan gazı, elektrolit ve sıvı resüsitasyonu.'
  },
  {
    key: 'hba1c', name: 'HbA1c', short: 'HbA1c', group: 'Metabolik', unit: '%',
    aliases: ['hba1c', 'hb a1c', 'glikolize hemoglobin'], low: 4, high: 5.6, decimals: 1,
    highText: 'HbA1c: 5.7–6.4% pre-diyabet, ≥6.5% diyabet tanı kriteridir (uygun koşullarda doğrulama gerekir); hedefe göre tedavi yoğunluğunu belirler.',
    highAction: 'Açlık glukozu ile doğrulayın; diyabet yönetim hedeflerine göre tedaviyi planlayın.'
  },
  {
    key: 'crea', name: 'Kreatinin', short: 'Krea', group: 'Böbrek', unit: 'mg/dL',
    aliases: ['kreatinin', 'creatinine', 'krea', 'serum kreatinin'], low: 0.5, high: R(1.1, 1.3), criticalHigh: 4, decimals: 2, sanity: (v) => v >= 0 && v <= 30,
    highText: 'Kreatinin yüksekliği böbrek fonksiyon bozukluğunu gösterebilir; akut/kronik ayrımı ve bazal değer önemlidir.',
    highAction: 'Bazal kreatinin, idrar çıkışı, elektrolitler ve idrar tetkiki ile AKI değerlendirin; nefrotoksik ilaçları gözden geçirin, ilaç dozlarını ayarlayın.',
    lowText: 'Kreatinin düşüklüğü: düşük kas kütlesi, malnütrisyon, gebelik veya hipervolemi.',
    lowAction: 'Klinik bağlamda genellikle anlamlı değildir; eGFR ile birlikte yorumlayın.',
    criticalHighText: 'Kritik kreatinin yüksekliği: ciddi böbrek fonksiyon bozukluğu; hiperkalemi, asidoz, sıvı yüklenmesi ve diyaliz endikasyonu açısından acil değerlendirme.'
  },
  {
    key: 'egfr', name: 'eGFR', short: 'eGFR', group: 'Böbrek', unit: 'mL/dk/1.73m²',
    aliases: ['egfr', 'gfr', 'glomerüler filtrasyon hızı'], low: 60, high: null, decimals: 0,
    refNote: 'Normal ≥90; 60–89 hafif azalma (yaşla birlikte).',
    lowText: 'eGFR düşüklüğü (<60): KBH veya AKI ile ilişkili olabilir; yaş, kas kütlesi ve kreatinin trendiyle yorumlayın.',
    lowAction: 'Kronikse albüminüri ile evreleyin; ilaç dozlarını ayarlayın, nefrotoksik ajanlardan kaçının; hızlı düşüşte nefroloji değerlendirmesi.'
  },
  {
    key: 'urea', name: 'Üre', short: 'Üre', group: 'Böbrek', unit: 'mg/dL',
    aliases: ['üre', 'kan üre azotu', 'urea'], low: 17, high: 43, decimals: 0,
    highText: 'Üre yüksekliği: prerenal azotemi (dehidratasyon, kanama, kalp yetmezliği), böbrek yetmezliği, yüksek protein katabolizması veya GIS kanaması.',
    highAction: 'BUN/kreatinin oranı, volüm durumu ve kreatinin ile birlikte değerlendirin.',
    lowText: 'Üre düşüklüğü: düşük protein alımı, karaciğer yetmezliği veya aşırı hidratasyon.',
    lowAction: 'Beslenme ve karaciğer fonksiyonları ile birlikte değerlendirin.'
  },
  {
    key: 'bun', name: 'BUN', short: 'BUN', group: 'Böbrek', unit: 'mg/dL',
    aliases: ['bun', 'blood urea nitrogen'], low: 7, high: 20, decimals: 0,
    highText: 'BUN yüksekliği: prerenal azotemi, böbrek yetmezliği, GIS kanaması veya katabolik durum.',
    highAction: 'Kreatinin ve BUN/kreatinin oranı ile birlikte değerlendirin.',
    lowText: 'BUN düşüklüğü: düşük protein alımı, karaciğer yetmezliği veya aşırı hidratasyon.',
    lowAction: 'Klinik bağlamla değerlendirin.'
  },
  {
    key: 'na', name: 'Sodyum (Na)', short: 'Na', group: 'Elektrolit', unit: 'mmol/L',
    aliases: ['sodyum', 'sodium', 'na'], low: 135, high: 145, criticalLow: 120, criticalHigh: 155, decimals: 0, sanity: (v) => v >= 90 && v <= 190,
    highText: 'Hipernatremi: su kaybı/hipovolemi, diabetes insipidus veya osmotic diürez; nörolojik bulguları değerlendirin.',
    highAction: 'Serbest su açığı ve kaybı hesaplayın; semptom varsa kontrollü, kademeli düzeltin.',
    lowText: 'Hiponatremi: hipovolemik, övolemik (SIADH, hipotiroidi, adrenal yetmezlik) veya hipervolemik (kalp/böbrek/karaciğer) olabilir.',
    lowAction: 'Volüm durumu, serum/ idrar osmolaritesi, idrar Na ve ilaçları değerlendirin; semptomatik veya ağır hiponatremide kontrollü düzeltme.',
    criticalLowText: 'Kritik hiponatremi (<120 mmol/L): nöbet/koma riski; acil uzman değerlendirmesi ve kontrollü hipertonik salin/ düzeltme planı.',
    criticalHighText: 'Kritik hipernatremi (>155 mmol/L): ciddi nörolojik risk; acil değerlendirme ve dikkatli serbest su replasmanı.'
  },
  {
    key: 'k', name: 'Potasyum (K)', short: 'K', group: 'Elektrolit', unit: 'mmol/L',
    aliases: ['potasyum', 'potassium', 'k'], low: 3.5, high: 5.0, criticalLow: 2.5, criticalHigh: 6.0, decimals: 1, sanity: (v) => v >= 1 && v <= 12,
    highText: 'Hiperkalemi: böbrek yetmezliği, ilaçlar (RAAS blokerleri, K koruyucu diüretikler), hemoliz veya doku hasarı olabilir.',
    highAction: 'EKG çekin; hemolizli örnek olabileceğinden tekrar ölçün; ≥6.0 veya EKG değişikliğinde acil tedavi (IV kalsiyum, insülin-glukoz, beta-agonist, K bağlayıcı) ve nefroloji düşünün.',
    lowText: 'Hipokalemi: GI kayıp, diüretik, alkaloz veya magnezyum eksikliği olabilir.',
    lowAction: 'EKG ve Mg kontrolü; replasman ve altta yatan nedeni araştırın.',
    criticalHighText: 'Kritik hiperkalemi (≥6.0 mmol/L): yaşamı tehdit eden aritmi riski; EKG, sürekli monitörizasyon ve acil tedavi (IV kalsiyum, insülin-glukoz, beta-agonist, K bağlayıcı).',
    criticalLowText: 'Kritik hipokalemi (<2.5 mmol/L): ciddi aritmi riski; EKG, monitörizasyon ve acil replasman.'
  },
  {
    key: 'cl', name: 'Klorür (Cl)', short: 'Cl', group: 'Elektrolit', unit: 'mmol/L',
    aliases: ['klorür', 'klor', 'chloride', 'cl'], low: 98, high: 106, decimals: 0, sanity: (v) => v >= 60 && v <= 140,
    highText: 'Hiperkloremik durum: dehidratasyon, normal anyon açıklı metabolik asidoz veya salin yüklenmesi.',
    highAction: 'Anyon açığı ve asit-baz durumuyla birlikte değerlendirin.',
    lowText: 'Hipokloremi: kusma, nazogastrik drenaj veya metabolik alkalozla birlikte olabilir.',
    lowAction: 'Elektrolit ve asit-baz paneliyle değerlendirin.'
  },
  {
    key: 'ca', name: 'Kalsiyum (Ca)', short: 'Ca', group: 'Elektrolit', unit: 'mg/dL',
    aliases: ['kalsiyum', 'calcium', 'ca'], low: 8.5, high: 10.5, criticalLow: 7, criticalHigh: 13, decimals: 1, sanity: (v) => v >= 4 && v <= 20,
    highText: 'Hiperkalsemi: hiperparatiroidi, malignite, D vitamini/ilaçlar; albümine göre düzeltilmiş kalsiyumu hesaplayın.',
    highAction: 'Albüminle düzeltin; PTH, D vitamini, böbrek ve kemik değerlendirmesi; ciddi yükseklikte acil hidrasyon ve tedavi.',
    lowText: 'Hipokalsemi: hipoparatiroidi, D vitamini eksikliği, hipomagnezemi, pankreatit veya sepsis olabilir.',
    lowAction: 'Albümin düzeltmesi, Mg ve EKG (QT) takibi; semptomatikse IV kalsiyum.',
    criticalLowText: 'Kritik hipokalsemi (<7 mg/dL): tetani/aritmi riski; EKG ve acil IV kalsiyum.',
    criticalHighText: 'Kritik hiperkalsemi (≥13 mg/dL): bilinç bozukluğu/aritmi riski; acil hidrasyon ve tedavi.'
  },
  {
    key: 'mg', name: 'Magnezyum (Mg)', short: 'Mg', group: 'Elektrolit', unit: 'mg/dL',
    aliases: ['magnezyum', 'magnesium', 'mg'], low: 1.7, high: 2.2, decimals: 2, sanity: (v) => v >= 0.3 && v <= 8,
    highText: 'Hipermagnezemi: genellikle böbrek yetmezliği veya Mg içeren ilaçlar.',
    highAction: 'Böbrek fonksiyonu ve Mg kaynağını değerlendirin; nöromusküler bulguları izleyin.',
    lowText: 'Hipomagnezemi: diüretik, GI kayıp, alkol veya ilaçlar; dirençli hipokalemi/hipokalsemiye eşlik eder.',
    lowAction: 'Mg replasmanı ve eşlik eden elektrolit bozukluklarını düzeltin.'
  },
  {
    key: 'phos', name: 'Fosfor (P)', short: 'P', group: 'Elektrolit', unit: 'mg/dL',
    aliases: ['fosfor', 'fosfat', 'phosphate', 'phos'], low: 2.5, high: 4.5, decimals: 1, sanity: (v) => v >= 0.3 && v <= 20,
    highText: 'Hiperfosfatemi: böbrek yetmezliği, hücre yıkımı (rabdomiyoliz, tümör lizis) veya hipoparatiroidi.',
    highAction: 'Böbrek fonksiyonu, kalsiyum ve hücre yıkımı belirteçlerini değerlendirin.',
    lowText: 'Hipofosfatemi: açlık, alkol, sepsis, solunum alkalozu veya yeniden besleme sendromu.',
    lowAction: 'Semptomlar, Mg ve yeniden besleme riskini değerlendirin; gerekirse replasman.'
  },
  {
    key: 'uric', name: 'Ürik asit', short: 'Ürik asit', group: 'Metabolik', unit: 'mg/dL',
    aliases: ['ürik asit', 'ürikasit', 'uric acid'], low: R(2.4, 3.4), high: R(6.0, 7.0), decimals: 1,
    highText: 'Hiperürisemi: gut, böbrek yetmezliği, tümör lizis, diüretik veya metabolik sendrom.',
    highAction: 'Klinik bağlam (gut atağı, taş, tümör lizis riski) ile değerlendirin.'
  },
  {
    key: 'alt', name: 'ALT', short: 'ALT', group: 'Karaciğer', unit: 'U/L',
    aliases: ['alt', 'alanin aminotransferaz', 'sgpt'], low: 0, high: R(33, 41), criticalHigh: 1000, decimals: 0, sanity: (v) => v >= 0 && v <= 100000,
    highText: 'ALT yüksekliği hepatoselüler hasar göstergesi; hafif yükseklik sıktır (yağlı karaciğer, ilaç, alkol, viral hepatit).',
    highAction: 'ALP/GGT, bilirubin, viral hepatit serolojisi ve ilaç/alkol öyküsü; belirgin yükseklikte (ör. >5–10×) veya koagülopati/ensefalopati varsa acil hepatoloji değerlendirmesi.',
    criticalHighText: 'Kritik transaminaz yüksekliği (≥1000 U/L): akut hepatoselüler hasar (iskemi, toksin, viral hepatit) açısından acil değerlendirme.'
  },
  {
    key: 'ast', name: 'AST', short: 'AST', group: 'Karaciğer', unit: 'U/L',
    aliases: ['ast', 'aspartat aminotransferaz', 'sgot'], low: 0, high: 40, criticalHigh: 1000, decimals: 0, sanity: (v) => v >= 0 && v <= 100000,
    highText: 'AST yüksekliği karaciğer, kas veya kalp kaynaklı doku hasarını gösterebilir; ALT ile birlikte yorumlayın.',
    highAction: 'ALT, CK, LDH, ALP/GGT ve bilirubin ile değerlendirin; AST/ALT oranı ve alkol öyküsünü dikkate alın.',
    criticalHighText: 'Kritik AST yüksekliği (≥1000 U/L): akut hepatoselüler hasar veya ciddi doku yıkımı açısından acil değerlendirme.'
  },
  {
    key: 'alp', name: 'ALP', short: 'ALP', group: 'Karaciğer', unit: 'U/L',
    aliases: ['alp', 'alkalen fosfataz', 'alkalin fosfataz'], low: 40, high: 130, decimals: 0,
    highText: 'ALP yüksekliği: kolestaz (safra yolu), kemik hastalığı, gebelik veya ilaçlar.',
    highAction: 'GGT ile birlikte değerlendirin; GGT de yüksekse hepatobiliyer kaynak araştırın (US/MRCP endikasyona göre).',
    lowText: 'ALP düşüklüğü: hipofosfatazya, malnütrisyon veya çinko eksikliği (nadir).',
    lowAction: 'Klinik bağlamla değerlendirin.'
  },
  {
    key: 'ggt', name: 'GGT', short: 'GGT', group: 'Karaciğer', unit: 'U/L',
    aliases: ['ggt', 'gama glutamil transferaz', 'gamma gt'], low: R(6, 10), high: R(42, 71), decimals: 0,
    highText: 'GGT yüksekliği: alkol, ilaçlar (enzim indükleyiciler), kolestaz veya yağlı karaciğer.',
    highAction: 'ALP, transaminazlar, alkol/ilaç öyküsü ile birlikte değerlendirin.'
  },
  {
    key: 'tbil', name: 'Total bilirubin', short: 'T.Bil', group: 'Karaciğer', unit: 'mg/dL',
    aliases: ['total bilirubin', 'tbil', 'bilirubin', 'total bilirübin'], low: 0.2, high: 1.2, criticalHigh: 10, decimals: 2, sanity: (v) => v >= 0 && v <= 60,
    highText: 'Hiperbilirubinemi: hemoliz, hepatoselüler hastalık veya kolestaz; direkt/indirekt ayrımı ve ALP/GGT/transaminaz paterni ayırt ettirir.',
    highAction: 'Direkt bilirubin, ALP/GGT, INR, albümin; kolestazda US/MRCP; ateş + kolanjit bulgularında acil değerlendirme.',
    criticalHighText: 'Kritik hiperbilirubinemi (≥10 mg/dL): akut karaciğer yetmezliği, ciddi kolestaz/hemoliz açısından acil değerlendirme.'
  },
  {
    key: 'dbil', name: 'Direkt bilirubin', short: 'D.Bil', group: 'Karaciğer', unit: 'mg/dL',
    aliases: ['direkt bilirubin', 'dbil', 'direct bilirubin', 'konjuge bilirubin'], low: 0, high: 0.3, decimals: 2,
    highText: 'Direkt (konjuge) hiperbilirubinemi: kolestaz veya hepatoselüler atılım bozukluğu (ilaç, sepsis, hepatit).',
    highAction: 'ALP/GGT, transaminazlar ve görüntüleme ile obstrüksiyon açısından değerlendirin.'
  },
  {
    key: 'alb', name: 'Albümin', short: 'Alb', group: 'Karaciğer', unit: 'g/dL',
    aliases: ['albümin', 'albumin', 'alb'], low: 3.5, high: 5.2, decimals: 1,
    highText: 'Albümin yüksekliği genellikle dehidratasyonu gösterir.',
    highAction: 'Volüm durumunu değerlendirin.',
    lowText: 'Hipoalbüminemi: hepatik sentez kaybı, malnütrisyon, inflamasyon (negatif akut faz) veya kayıp (nefrotik sendrom, enteropati).',
    lowAction: 'Karaciğer/böbrek fonksiyonları, idrar proteini ve klinik bağlamı değerlendirin.'
  },
  {
    key: 'tp', name: 'Total protein', short: 'T.Prot', group: 'Karaciğer', unit: 'g/dL',
    aliases: ['total protein', 't.protein', 'tprot', 'total protein'], low: 6.4, high: 8.3, decimals: 1,
    highText: 'Hiperproteinemi: dehidratasyon veya monoklonal gammopati (nadir).',
    highAction: 'Klinik bağlam ve protein elektroforezi gerekirse.',
    lowText: 'Hipoproteinemi: malnütrisyon, hepatik sentez kaybı, nefrotik sendrom veya enteropati.',
    lowAction: 'Albümin, karaciğer/böbrek değerlendirmesi.'
  },
  {
    key: 'ldh', name: 'LDH', short: 'LDH', group: 'Diğer', unit: 'U/L',
    aliases: ['ldh', 'laktat dehidrogenaz'], low: 140, high: 280, decimals: 0,
    highText: 'LDH yüksekliği nonspesifik hücre yıkımı göstergesi (hemoliz, iskemi, doku hasarı, malignite).',
    highAction: 'Hemoliz belirteçleri (haptoglobulin, retikülosit, periferik yayma) ve klinik bağlam.'
  },
  {
    key: 'ck', name: 'CK (CPK)', short: 'CK', group: 'Diğer', unit: 'U/L',
    aliases: ['ck', 'cpk', 'kreatin kinaz', 'kreatin fosfokinaz'], low: 30, high: 200, decimals: 0, criticalHigh: 5000,
    highText: 'CK yüksekliği: rabdomiyoliz, miyozit, travma, egzersiz, ilaçlar (statin) veya hipotiroidi.',
    highAction: 'Miyoglobinüri, böbrek fonksiyonu ve potasyum; ciddi yükseklikte IV sıvı ve nefroloji takibi.',
    criticalHighText: 'Kritik CK yüksekliği (≥5000 U/L): rabdomiyoliz/AKI riski; agresif hidratasyon, idrar çıkışı takibi ve nefroloji değerlendirmesi.'
  },
  {
    key: 'nh3', name: 'Amonyak', short: 'NH3', group: 'Karaciğer', unit: 'µmol/L',
    aliases: ['amonyak', 'ammonia', 'nh3'], low: 15, high: 45, decimals: 0, sanity: (v) => v >= 5 && v <= 500,
    highText: 'Hiperamonyemi: karaciğer yetmezliği, portosistemik şant, üre döngüsü bozukluğu veya valproat kullanımı.',
    highAction: 'Karaciğer fonksiyonları, bilinç durumu ve ensefalopati bulgularını acilen değerlendirin.'
  },
  {
    key: 'lipase', name: 'Lipaz', short: 'Lipaz', group: 'GİS / Pankreas', unit: 'U/L',
    aliases: ['lipaz', 'lipase'], low: 13, high: 60, decimals: 0, sanity: (v) => v >= 0 && v <= 100000,
    highText: 'Lipaz yüksekliği akut pankreatit için en değerli enzimdir; üst sınırın >3 katı + karakteristik epigastrik ağrı tanıyı destekler.',
    highAction: 'Sıvı resüsitasyonu, analjezi, US/CT endikasyonu ve etiyoloji (safra taşı, alkol, trigliserit, kalsiyum, ilaç) araştırın.',
    lowText: 'Lipaz düşüklüğü genellikle klinik önemsizdir.'
  },
  {
    key: 'amylase', name: 'Amilaz', short: 'Amilaz', group: 'GİS / Pankreas', unit: 'U/L',
    aliases: ['amilaz', 'amylase'], low: 25, high: 125, decimals: 0,
    highText: 'Amilaz yüksekliği pankreatit, tükürük bezi hastalığı veya barsak perforasyonu/iskemide görülebilir; pankreatitte lipaz daha spesifiktir.',
    highAction: 'Lipaz ve klinik tablo ile korele edin.',
    lowText: 'Amilaz düşüklüğü genellikle klinik önemsizdir.'
  },
  {
    key: 'calpro', name: 'Kalprotektin (gaita)', short: 'Kalprotektin', group: 'GİS / Pankreas', unit: 'µg/g',
    aliases: ['kalprotektin', 'calprotectin', 'fekal kalprotektin'], low: 0, high: 50, decimals: 0, sanity: (v) => v >= 0 && v <= 10000,
    refNote: '50–200 µg/g sınırda; >200 µg/g belirgin inflamasyon.',
    highText: 'Kalprotektin yüksekliği bağırsak inflamasyonunu destekler (IBD aktivitesi, enfeksiyon); fonksiyonel bağırsak hastalıklarında genellikle normaldir.',
    highAction: 'Semptomlar, CRP, gaitada patojen ve alarm bulgularına göre endoskopi endikasyonunu değerlendirin.'
  },
  {
    key: 'trop', name: 'Troponin', short: 'Troponin', group: 'Kardiyak', unit: 'ng/L',
    aliases: ['troponin', 'troponin i', 'troponin t', 'hs-troponin', 'hstroponin', 'hs-ctn', 'hscTn', 'hs-cTnI', 'hs-cTnT', 'ctni', 'ctnt'], low: 0, high: 14, decimals: 1, sanity: (v) => v >= 0 && v <= 200000,
    refNote: 'Örnek eşik: hs-cTnT 14 ng/L; kendi laboratuvarınızın 99. persentil üst sınırını kullanın.',
    highText: 'Troponin yüksekliği miyokard hasarı göstergesidir; her yükseklik ACS demek değildir (miyokardit, PE, böbrek yetmezliği, sepsis, taşikardi).',
    highAction: 'EKG ile birlikte 0/1–2 saat delta değerlendirin; yükseliş/düşüş varsa akut koroner sendrom protokolü ve kardiyoloji konsültasyonu.'
  },
  {
    key: 'bnp', name: 'NT-proBNP', short: 'NT-proBNP', group: 'Kardiyak', unit: 'pg/mL',
    aliases: ['nt-probnp', 'ntprobnp', 'probnp', 'bnp'], low: 0, high: 125, decimals: 0, sanity: (v) => v >= 0 && v <= 100000,
    refNote: 'Eşik yaş ve böbrek fonksiyonuna göre değişir; akut dispnede kural dışı bırakma değeri yaşa göre yükselir.',
    highText: 'NT-proBNP yüksekliği kalp yetersizliğini destekler; yaş, böbrek fonksiyonu ve obezite etkiler.',
    highAction: 'EKO, konjesyon bulguları ve klinik bağlam; akut dispnede ayırıcı tanıya katkı sağlar.'
  },
  {
    key: 'inr', name: 'INR', short: 'INR', group: 'Koagülasyon', unit: '',
    aliases: ['inr'], low: 0.8, high: 1.2, decimals: 2, sanity: (v) => v >= 0.5 && v <= 20,
    highText: 'INR uzaması: antikoagülan kullanımı, hepatik sentez kaybı, DIC, vitamin K eksikliği veya faktör eksikliği.',
    highAction: 'İlaç/alkol öyküsü, PT/aPTT/fibrinojen ve trombosit; aktif kanamada vitamin K/PCC ve neden tedavisini değerlendirin.'
  },
  {
    key: 'pt', name: 'PT', short: 'PT', group: 'Koagülasyon', unit: 'sn',
    aliases: ['pt', 'protrombin zamanı'], low: 11, high: 14, decimals: 1,
    highText: 'PT uzaması: vitamin K eksikliği, karaciğer hastalığı, warfarin veya DIC.',
    highAction: 'INR, aPTT, fibrinojen ve karaciğer testleriyle değerlendirin.'
  },
  {
    key: 'aptt', name: 'aPTT', short: 'aPTT', group: 'Koagülasyon', unit: 'sn',
    aliases: ['aptt', 'aktif parsiyel tromboplastin zamanı'], low: 25, high: 35, decimals: 1,
    highText: 'aPTT uzaması: heparin, lupusa bağlı antikoagülan, faktör eksikliği veya von Willebrand hastalığı.',
    highAction: 'Heparin etkisi, karışım testi ve faktör değerlendirmesi; aktif kanamada acil hematoloji.',
    lowText: 'aPTT kısalığı genellikle klinik önemsizdir (preanalitik).',
    lowAction: 'Klinik bağlamla değerlendirin.'
  },
  {
    key: 'ddimer', name: 'D-dimer', short: 'D-dimer', group: 'Koagülasyon', unit: 'mg/L FEU',
    aliases: ['d-dimer', 'ddimer', 'd dimer'], low: 0, high: 0.5, decimals: 2, sanity: (v) => v >= 0 && v <= 100,
    refNote: '>50 yaşta yaşa göre düzeltilmiş eşik: yaş × 0.01 mg/L FEU.',
    highText: 'D-dimer yüksekliği nonspesifiktir: PE/DVT dışlamada düşük-orta pretest olasılığında değerlidir; yüksek olasılıkta tanısal değildir.',
    highAction: 'Wells skoru ile yorumlayın; pozitifse ve klinik uygunsa CTPA/venöz US; enfeksiyon, malignite, gebelik, postoperatif dönemde yüksek olabilir.'
  },
  {
    key: 'fib', name: 'Fibrinojen', short: 'Fibrinojen', group: 'Koagülasyon', unit: 'mg/dL',
    aliases: ['fibrinojen', 'fibrinogen'], low: 200, high: 400, decimals: 0,
    highText: 'Fibrinojen yüksekliği akut faz yanıtı (inflamasyon, enfeksiyon, doku hasarı).',
    highAction: 'CRP ve klinik bağlamla değerlendirin.',
    lowText: 'Fibrinojen düşüklüğü: DIC, masif kanama, karaciğer yetmezliği veya konjenital hipofibrinojenemi.',
    lowAction: 'PT/aPTT, D-dimer, trombosit ve aktif kanama açısından acil değerlendirin.'
  },
  {
    key: 'ph', name: 'pH', short: 'pH', group: 'Kan gazı', unit: '',
    aliases: ['ph'], low: 7.35, high: 7.45, criticalLow: 7.2, criticalHigh: 7.6, decimals: 2, sanity: (v) => v >= 6.5 && v <= 7.9,
    highText: 'Alkalemi: metabolik (kusma, diüretik, hipokalemi) veya solunumsal (hiperventilasyon) nedenler.',
    highAction: 'pCO2, HCO3 ve anyon açığı ile kompanzasyonu değerlendirin; altta yatan nedeni tedavi edin.',
    lowText: 'Asidemi: metabolik (ketoasidoz, laktik asidoz, böbrek yetmezliği, toksin) veya solunumsal (hipoventilasyon) nedenler.',
    lowAction: 'pCO2, HCO3, anyon açığı, laktat ve keton ile acil değerlendirme.',
    criticalLowText: 'Kritik asidemi (pH <7.20): acil klinik değerlendirme, ventilasyon ve altta yatan nedenin tedavisi.',
    criticalHighText: 'Kritik alkalemi (pH >7.60): acil değerlendirme ve neden tedavisi.'
  },
  {
    key: 'pco2', name: 'pCO2', short: 'pCO2', group: 'Kan gazı', unit: 'mmHg',
    aliases: ['pco2', 'paCO2', 'karbondioksit parsiyel basıncı'], low: 35, high: 45, decimals: 1, sanity: (v) => v >= 10 && v <= 150,
    highText: 'Hiperkapni: hipoventilasyon (KOAH alevlenmesi, sedatif/opioid, nöromusküler) veya kompanzasyon.',
    highAction: 'Bilinç durumu, solunum işi ve oksijenasyonu değerlendirin; gerekirse NIV/entübasyon.',
    lowText: 'Hipokapni: hiperventilasyon (anksiyete, ağrı, hipoksi, sepsis) veya kompanzasyon.',
    lowAction: 'Klinik bağlam ve pH ile değerlendirin; hipoksiyi dışlayın.'
  },
  {
    key: 'po2', name: 'pO2', short: 'pO2', group: 'Kan gazı', unit: 'mmHg',
    aliases: ['po2', 'paO2', 'oksijen parsiyel basıncı'], low: 80, high: 100, criticalLow: 55, decimals: 1, sanity: (v) => v >= 20 && v <= 700,
    highText: 'pO2 yüksekliği: yüksek FiO2/oksijen tedavisi (hiperoksi).',
    highAction: 'SpO2 hedefine göre oksijen dozunu ayarlayın (KOAH/CO2 retansiyonunda hedef 88–92%).',
    lowText: 'Hipoksemi: ventilasyon/perfüzyon bozukluğu (pnömoni, KOAH, PE, kalp yetersizliği, ARDS).',
    lowAction: 'SpO2, solunum işi, akciğer görüntülemesi ve gerekirse oksijen/NIV/entübasyon.',
    criticalLowText: 'Kritik hipoksemi (pO2 <55 mmHg veya P/F oranı düşük): acil oksijen/ventilasyon desteği ve yoğun bakım değerlendirmesi.'
  },
  {
    key: 'hco3', name: 'HCO3 (bikarbonat)', short: 'HCO3', group: 'Kan gazı', unit: 'mmol/L',
    aliases: ['hco3', 'bikarbonat', 'bicarbonate', 'hco3-'], low: 22, high: 26, decimals: 1, sanity: (v) => v >= 3 && v <= 50,
    highText: 'Bikarbonat yüksekliği metabolik alkaloz (kusma, diüretik, hipokalemi) veya kronik solunumsal asidoz kompanzasyonu.',
    highAction: 'pH, pCO2, Cl, K ve volüm durumunu değerlendirin.',
    lowText: 'Bikarbonat düşüklüğü metabolik asidoz (ketoasidoz, laktik asidoz, böbrek yetmezliği, ishal) veya kompanzasyon.',
    lowAction: 'pH, pCO2, anyon açığı, laktat, keton ve böbrek fonksiyonlarını değerlendirin.'
  },
  {
    key: 'lactate', name: 'Laktat', short: 'Laktat', group: 'Kan gazı', unit: 'mmol/L',
    aliases: ['laktat', 'laktad', 'lactate', 'lac'], low: 0.5, high: 2.0, criticalHigh: 4, decimals: 1, sanity: (v) => v >= 0 && v <= 40,
    highText: 'Laktat yüksekliği doku hipoperfüzyonu, sepsis/şok, hipoksi, nöbet veya ilaçlar (metformin) ile ilişkili olabilir.',
    highAction: 'Hemodinami ve perfüzyonu değerlendirin; sepsis/şokta 2–4 saatte tekrar ölçün; ≥4 mmol/L yüksek risk.',
    criticalHighText: 'Kritik laktat (≥4 mmol/L): ciddi hipoperfüzyon/şok; acil resüsitasyon, sepsis demeti ve YBÜ değerlendirmesi.'
  },
  {
    key: 'tsh', name: 'TSH', short: 'TSH', group: 'Endokrin', unit: 'mIU/L',
    aliases: ['tsh', 'tiroid uyarıcı hormon'], low: 0.4, high: 4.0, decimals: 2, sanity: (v) => v >= 0 && v <= 500,
    highText: 'TSH yüksekliği: subklinik veya aşikar hipotiroidi (FT4 düşükse); ilaç, iyot veya tiroidit sonrası olabilir.',
    highAction: 'FT4 ile birlikte yorumlayın; semptomlar, gebelik ve kardiyovasküler risk tedavi eşiğini etkiler.',
    lowText: 'TSH düşüklüğü: hipertiroidi/subklinik hipertiroidi veya aşırı tiroksin dozu; non-tiroid hastalıkta da görülebilir.',
    lowAction: 'FT4/FT3 ve tiroid otoantikorları; semptomlar ve nodül varsa US; tekrarla doğrulayın.'
  },
  {
    key: 'ft4', name: 'Serbest T4', short: 'FT4', group: 'Endokrin', unit: 'ng/dL',
    aliases: ['ft4', 'serbest t4', 'serbest tiroksin', 'free t4'], low: 0.8, high: 1.8, decimals: 2, sanity: (v) => v >= 0 && v <= 20,
    highText: 'FT4 yüksekliği tirotoksikoz (Graves, tiroidit, ilaç) lehine.',
    highAction: 'TSH, T3 ve klinik/semptomlarla değerlendirin; tiroid fırtınası açısından acil durumu gözden geçirin.',
    lowText: 'FT4 düşüklüğü hipotiroidi (primer veya santral) lehine.',
    lowAction: 'TSH ile birlikte yorumlayın; santral hipotiroidide hipofiz değerlendirmesi.'
  },
  {
    key: 'b12', name: 'B12 vitamini', short: 'B12', group: 'Vitamin', unit: 'pg/mL',
    aliases: ['b12', 'b12 vitamini', 'vitamin b12', 'kobalamin'], low: 200, high: 900, decimals: 0,
    highText: 'B12 yüksekliği: takviye kullanımı, karaciğer hastalığı veya miyeloproliferatif hastalıklar.',
    highAction: 'Takviye öyküsü ve klinik bağlam.',
    lowText: 'B12 düşüklüğü: pernisiyöz anemi, malabsorpsiyon (çölyak, Crohn, gastrektomi), vegan beslenme veya metformin/PPI kullanımı.',
    lowAction: 'Folat, homosistein/metilmalonik asit ve neden araştırması; nörolojik bulgularda replasman.'
  },
  {
    key: 'folate', name: 'Folat', short: 'Folat', group: 'Vitamin', unit: 'ng/mL',
    aliases: ['folat', 'folik asit', 'folate', 'folic acid'], low: 3, high: 17, decimals: 1,
    highText: 'Folat yüksekliği genellikle takviye kaynaklıdır.',
    highAction: 'Takviye öyküsünü değerlendirin.',
    lowText: 'Folat düşüklüğü: yetersiz beslenme, alkol, malabsorpsiyon veya ilaçlar (metotreksat, trimetoprim).',
    lowAction: 'B12 ile birlikte değerlendirin (B12 düşükse folat replasmanı nörolojik hasarı maskeleyebilir); neden araştırması.'
  },
  {
    key: 'vitd', name: '25-OH D vitamini', short: 'Vit D', group: 'Vitamin', unit: 'ng/mL',
    aliases: ['25-oh d vitamini', '25 oh vitamin d', 'd vitamini', 'vitamin d', 'vitd', '25(oh)d'], low: 30, high: 100, decimals: 0, sanity: (v) => v >= 0 && v <= 500,
    refNote: 'Yetersizlik: <20 ng/mL; yetersiz: 20–29 ng/mL (çoğu kılavuz).',
    highText: 'D vitamini yüksekliği: aşırı replasman; hiperkalsemi açısından değerlendirin.',
    highAction: 'Kalsiyum, böbrek fonksiyonları ve dozu gözden geçirin.',
    lowText: 'D vitamini düşüklüğü: güneş maruziyeti/beslenme yetersizliği, malabsorpsiyon, obezite veya böbrek/karaciğer hastalığı.',
    lowAction: 'Kalsiyum, PTH, fosfat ve replasman ihtiyacını değerlendirin.'
  }
];

export const QUALITATIVE_TESTS = [
  {
    key: 'urine_nitrite', name: 'İdrar nitrit', short: 'Nitrit', group: 'İdrar',
    patterns: [/nitrit[^.;\n]{0,18}?(?:\+{1,3}|pozitif|var|mevcut|reaktif)/, /(?:\+{1,3}|pozitif)\s*nitrit/],
    yorum: 'Nitrit pozitifliği üriner enfeksiyonu destekler (özellikle Gram-negatif bakteriler); tek başına tanı koydurmaz.',
    yonlendirme: 'İdrar kültürü ve klinik uyum; ateş/yan ağrı/sistemik bulgu varsa piyelonefrit/sepsis açısından değerlendirin.'
  },
  {
    key: 'urine_le', name: 'Lökosit esteraz', short: 'Lökosit esteraz', group: 'İdrar',
    patterns: [/lökosit\s*esteraz[^.;\n]{0,18}?(?:\+{1,3}|pozitif|var|mevcut)/, /esteraz\s*[:\-]?\s*\(?\+{1,3}\)?/],
    yorum: 'Lökosit esteraz pozitifliği piyüriyi (idrar yolu inflamasyonu/enfeksiyonu) gösterir.',
    yonlendirme: 'İdrar kültürü, cinsiyet/gebelik ve semptomlarla değerlendirin; asemptomatik bakteriyüri her hastada tedavi edilmez.'
  },
  {
    key: 'urine_protein', name: 'İdrar proteini', short: 'Proteinüri', group: 'İdrar',
    patterns: [/(?:idrar\s*)?protein(?:üri)?[^.;\n]{0,15}?(?:\+{1,3}|pozitif)/, /proteinüri\s*(?:var|\+|pozitif)/],
    yorum: 'Proteinüri: geçici (ateş, egzersiz, İYE), ortostatik veya glomerüler/böbrek kaynaklı olabilir.',
    yonlendirme: 'Tekrarlayan proteinüride idrar protein/kreatinin oranı, mikroskopi, kan basıncı ve böbrek fonksiyonları; nefroloji değerlendirmesi.'
  },
  {
    key: 'urine_glucose', name: 'İdrar glukozu', short: 'Glikozüri', group: 'İdrar',
    patterns: [/(?:idrar\s*)?glukoz[^.;\n]{0,15}?(?:\+{1,3}|pozitif)/, /glikozüri\s*(?:var|\+|pozitif)/],
    yorum: 'Glikozüri: hiperglisemi (diyabet) veya renal eşik düşüklüğü (SGLT2 inhibitörleri, gebelik, Fanconi).',
    yonlendirme: 'Kan glukozu/HbA1c ve ilaç öyküsünü değerlendirin.'
  },
  {
    key: 'urine_ketone', name: 'İdrar ketonu', short: 'Ketonüri', group: 'İdrar',
    patterns: [/(?:idrar\s*)?keton[^.;\n]{0,15}?(?:\+{1,3}|pozitif|var)/, /ketonüri\s*(?:var|\+|pozitif)/],
    yorum: 'Ketonüri: açlık, kusma, düşük karbonhidrat veya diyabetik ketoasidoz; klinik bağlam belirleyicidir.',
    yonlendirme: 'Kan glukozu, kan gazı ve elektrolitler; DKA bulguları varsa acil değerlendirme.'
  },
  {
    key: 'urine_blood', name: 'İdrar kanı/eritrosit', short: 'Hematüri', group: 'İdrar',
    patterns: [/(?:idrar\s*)?(?:kan|eritrosit)\s*[:\-]?\s*\(?\+{1,3}\)?/, /(?:idrar\s*)?(?:kan|eritrosit)[^.;\n]{0,15}?(?:pozitif|var)/, /hematüri\s*(?:var|\+|pozitif)/],
    exclude: /(gaita|gizli|dışkı|fekal|stool)/,
    yorum: 'Hematüri: idrar yolu enfeksiyonu, taş, travma, glomerüler hastalık veya ürolojik malignite; kateter/menstürasyon kontaminasyonu dışlanmalı.',
    yonlendirme: 'Mikroskopik değerlendirme, tekrar idrar; yüksek riskli hastada (yaş >40, sigara, makroskopik) üroloji ve görüntüleme.'
  },
  {
    key: 'stool_ob', name: 'Gaitada gizli kan', short: 'GGK', group: 'Gaita',
    patterns: [/(?:gaitada\s*)?(?:gizli\s*kan|ggk)[^.;\n]{0,18}?(?:\+{1,3}|pozitif|var|mevcut)/],
    yorum: 'Gaitada gizli kan pozitifliği: GIS kanaması (ülser, polip, tümör, inflamasyon) araştırılmalı.',
    yonlendirme: 'Anemi ve demir eksikliği varlığında endoskopik değerlendirme; klinik bağlama göre kolonoskopi/üst GIS endoskopisi.'
  }
];

const GENERIC_HIGH_TEXT = 'Değer referans aralığının üzerinde.';
const GENERIC_HIGH_ACTION = 'Klinik bağlam, ilaçlar ve trend ile birlikte değerlendirin.';
const GENERIC_LOW_TEXT = 'Değer referans aralığının altında.';
const GENERIC_LOW_ACTION = 'Klinik bağlam, ilaçlar ve trend ile birlikte değerlendirin.';

function pick(val, sex) {
  if (val === null || val === undefined) return null;
  if (typeof val === 'object') return val[sex] ?? val.default ?? val.male ?? val.female ?? null;
  return val;
}

export function normalizeLabText(raw) {
  let t = String(raw ?? '')
    .replace(/\u00a0/g, ' ')
    .replace(/[−–]/g, '-')
    .toLocaleLowerCase('tr-TR');
  // Türkçe binlik ayracı: 14.200 veya 14.200,5
  t = t.replace(/\b\d{1,3}(?:\.\d{3})+(?:,\d+)?\b/g, (m) => m.replace(/\./g, '').replace(',', '.'));
  // Ondalık virgül: 11,8 -> 11.8
  t = t.replace(/(\d),(\d)/g, '$1.$2');
  return t;
}

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Türkçe diakritikleri eşleyerek "artmış/artmis", "yükselmiş/yukselmis" gibi yazımları da yakalar.
function foldLabTr(s) {
  return String(s)
    .replace(/ı/g, 'i').replace(/İ/g, 'i')
    .replace(/ş/g, 's').replace(/Ş/g, 'S')
    .replace(/ğ/g, 'g').replace(/Ğ/g, 'G')
    .replace(/ü/g, 'u').replace(/Ü/g, 'U')
    .replace(/ö/g, 'o').replace(/Ö/g, 'O')
    .replace(/ç/g, 'c').replace(/Ç/g, 'C');
}

function decimals(v, d) {
  const n = Number(v);
  if (!Number.isFinite(n)) return String(v);
  return n.toFixed(d).replace(/\.0+$/, '').replace(/(\.\d*?)0+$/, '$1');
}

export function formatLabNumber(v, test) {
  return decimals(v, test.decimals ?? 1);
}

export function referenceText(test, sex) {
  const low = pick(test.low, sex);
  const high = pick(test.high, sex);
  const unit = test.unit ? ` ${test.unit}` : '';
  if (low !== null && high !== null) return `${decimals(low, test.decimals ?? 1)}–${decimals(high, test.decimals ?? 1)}${unit}`;
  if (low !== null) return `≥${decimals(low, test.decimals ?? 1)}${unit}`;
  if (high !== null) return `≤${decimals(high, test.decimals ?? 1)}${unit}`;
  return test.refNote || '';
}

export function referenceRange(test, sex) {
  return { low: pick(test.low, sex), high: pick(test.high, sex) };
}

export function interpretValue(test, rawValue, sex) {
  let value = Number(rawValue);
  if (!Number.isFinite(value)) return null;
  if (test.scale) value = test.scale(value);
  if (test.sanity && !test.sanity(value)) return null;

  const low = pick(test.low, sex);
  const high = pick(test.high, sex);
  const critLow = pick(test.criticalLow, sex);
  const critHigh = pick(test.criticalHigh, sex);

  let status = 'normal';
  let critical = false;
  if (high !== null && value > high) status = 'high';
  if (low !== null && value < low) status = 'low';
  if (critHigh !== null && value >= critHigh) {
    status = 'high';
    critical = true;
  }
  if (critLow !== null && value <= critLow) {
    status = 'low';
    critical = true;
  }

  let yorum = '';
  let yonlendirme = '';
  if (status === 'high') {
    yorum = (critical && test.criticalHighText) || test.highText || GENERIC_HIGH_TEXT;
    yonlendirme = test.highAction || GENERIC_HIGH_ACTION;
  } else if (status === 'low') {
    yorum = (critical && test.criticalLowText) || test.lowText || GENERIC_LOW_TEXT;
    yonlendirme = test.lowAction || GENERIC_LOW_ACTION;
  } else {
    yorum = 'Referans aralığında.';
    yonlendirme = '';
  }

  return {
    key: test.key,
    name: test.name,
    short: test.short,
    group: test.group,
    value,
    displayValue: decimals(value, test.decimals ?? 1),
    unit: test.unit,
    status,
    critical,
    refLow: low,
    refHigh: high,
    refText: referenceText(test, sex),
    refNote: test.refNote || '',
    yorum,
    yonlendirme
  };
}

/**
 * Sayısal değer olmadan "sedim artmış", "CRP yüksek", "Hb düşmüş" gibi nitel ifadeleri yorumlar.
 * @param {object} test LAB_TESTS kaydı
 * @param {'high'|'low'|'normal'} kind
 * @param {string} displayValue Ekranda gösterilecek nitel ifade (ör. "artmış", "yüksek")
 */
function interpretDescriptor(test, kind, displayValue, sex) {
  const low = pick(test.low, sex);
  const high = pick(test.high, sex);
  let yorum = '';
  let yonlendirme = '';
  if (kind === 'high') {
    yorum = test.highText || GENERIC_HIGH_TEXT;
    yonlendirme = test.highAction || GENERIC_HIGH_ACTION;
  } else if (kind === 'low') {
    yorum = test.lowText || GENERIC_LOW_TEXT;
    yonlendirme = test.lowAction || GENERIC_LOW_ACTION;
  } else {
    yorum = 'Normal olarak belirtilmiş.';
    yonlendirme = '';
  }
  return {
    key: test.key,
    name: test.name,
    short: test.short,
    group: test.group,
    value: null,
    displayValue,
    unit: '',
    status: kind,
    critical: false,
    refLow: low,
    refHigh: high,
    refText: referenceText(test, sex),
    refNote: test.refNote || '',
    yorum,
    yonlendirme,
    qualitative: true
  };
}

function descriptorDisplay(kind, matched) {
  if (kind === 'normal') return 'normal';
  const m = foldLabTr(matched);
  if (kind === 'high') {
    if (m.includes('art')) return 'artmış';
    if (m.includes('yuksel')) return 'yükselmiş';
    return 'yüksek';
  }
  if (m.includes('azal')) return 'azalmış';
  if (m.includes('dusmus')) return 'düşmüş';
  return 'düşük';
}

const LAB_DESCRIPTORS = [
  {
    kind: 'high',
    pattern: '(?:yuksek(?:lik|ligi)?|yuksek cikmis|yukselmis|artmis|artis|↑)'
  },
  {
    kind: 'low',
    pattern: '(?:dusuk(?:luk|lugu)?|dusuk cikmis|dusmus|azalmis|azalma|↓)'
  },
  {
    kind: 'normal',
    pattern: '(?:normal(?:dir)?|normal cikmis|normal sinirlarda|normal sinirlarinda)'
  }
];

/**
 * Serbest metin laboratuvar sonuçlarını ayrıştırır.
 * @param {string} text
 * @param {{sex?: 'female'|'male'|string}} [opts]
 * @returns {{items: Array, counts: {total:number, abnormal:number, critical:number}}}
 */
export function interpretLabs(text, opts = {}) {
  const sex = opts.sex === 'male' ? 'male' : opts.sex === 'female' ? 'female' : undefined;
  const raw = String(text ?? '');
  if (!raw.trim()) return { items: [], counts: { total: 0, abnormal: 0, critical: 0 } };
  const norm = normalizeLabText(raw);
  const flat = foldLabTr(norm);
  const items = [];
  const numericKeys = new Set();

  for (const test of LAB_TESTS) {
    const aliases = [...test.aliases].sort((a, b) => b.length - a.length);
    const pattern = aliases.map((a) => escapeRe(a.toLocaleLowerCase('tr-TR'))).join('|');
    const re = new RegExp(
      `(?<![\\p{L}\\p{N}])(${pattern})(?![\\p{L}\\p{N}])[ \\t]*\\+{0,2}[ \\t]*(?:\\([^)]*\\))?[ \\t]*(?:[:=]|->|→)?[ \\t]*(-?\\d+(?:\\.\\d+)?)(?![\\d.])`,
      'gu'
    );
    let m;
    let found = null;
    while ((m = re.exec(norm))) {
      const idx = m.index;
      if (test.contextExclude) {
        const prefix = norm.slice(Math.max(0, idx - 24), idx);
        if (test.contextExclude.test(prefix)) continue;
      }
      const val = Number(m[2]);
      if (!Number.isFinite(val)) continue;
      const out = interpretValue(test, val, sex);
      if (out) {
        found = out;
        break;
      }
    }
    if (found) {
      items.push(found);
      numericKeys.add(test.key);
    }
  }

  // Sayısal değer bulunmayan testler için "artmış / azalmış / yükselmiş / düşmüş / yüksek / düşük / normal" ifadelerini yakala.
  for (const test of LAB_TESTS) {
    if (numericKeys.has(test.key)) continue;
    const aliases = [...test.aliases].map((a) => foldLabTr(String(a).toLocaleLowerCase('tr-TR'))).sort((a, b) => b.length - a.length);
    const aliasPattern = aliases.map((a) => escapeRe(a)).join('|');
    const sep = '(?:\\s*(?:[:=]|->|→)\\s*|\\s+)';
    const connector = '(?:(?:degeri|duzeyi|seviyesi|hizi|sonucu|orani)\\s+)?';
    const adverb = '(?:(?:cok|belirgin|hafif|orta|asiri|oldukca)\\s+)?';
    let best = null;
    for (const d of LAB_DESCRIPTORS) {
      const re = new RegExp(
        `(?<![\\p{L}\\p{N}])(${aliasPattern})(?![\\p{L}\\p{N}])${sep}${connector}${adverb}(${d.pattern})(?![\\p{L}\\p{N}])(?!\\s*(?:degil|yok|olmayan|bulunmuyor))`,
        'gu'
      );
      let m;
      while ((m = re.exec(flat))) {
        const idx = m.index;
        if (test.contextExclude) {
          const prefix = norm.slice(Math.max(0, idx - 24), idx);
          if (test.contextExclude.test(prefix)) continue;
        }
        if (!best || idx < best.idx) best = { idx, kind: d.kind, matched: m[2] };
        break;
      }
    }
    if (best) {
      items.push(interpretDescriptor(test, best.kind, descriptorDisplay(best.kind, best.matched), sex));
    }
  }

  for (const q of QUALITATIVE_TESTS) {
    let matched = false;
    for (const sourceRe of q.patterns) {
      const re = new RegExp(sourceRe.source, sourceRe.flags.includes('g') ? sourceRe.flags : `${sourceRe.flags}g`);
      let m;
      while ((m = re.exec(norm))) {
        if (q.exclude) {
          const prefix = norm.slice(Math.max(0, m.index - 24), m.index);
          if (q.exclude.test(prefix)) continue;
        }
        matched = true;
        break;
      }
      if (matched) break;
    }
    if (matched) {
      items.push({
        key: q.key,
        name: q.name,
        short: q.short,
        group: q.group,
        value: 'pozitif',
        displayValue: 'pozitif',
        unit: '',
        status: 'anormal',
        critical: false,
        refLow: null,
        refHigh: null,
        refText: 'negatif',
        refNote: '',
        yorum: q.yorum,
        yonlendirme: q.yonlendirme
      });
    }
  }

  items.sort((a, b) => {
    if (a.critical !== b.critical) return a.critical ? -1 : 1;
    const aa = a.status !== 'normal';
    const bb = b.status !== 'normal';
    if (aa !== bb) return aa ? -1 : 1;
    return 0;
  });

  return {
    items,
    counts: {
      total: items.length,
      abnormal: items.filter((x) => x.status !== 'normal').length,
      critical: items.filter((x) => x.critical).length
    }
  };
}

export const LAB_GROUPS = [...new Set(LAB_TESTS.map((t) => t.group))];
