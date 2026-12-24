// KlinikRehber — hızlı başlangıç örnek vakaları

export const SAMPLES = [
  {
    id: 'chest-pain',
    label: 'Göğüs ağrısı',
    badge: 'Acil Tıp · Acil Servis',
    description: '58 yaş erkek, göğüs ağrısı + terleme + dispne',
    icon: 'heart',
    profile: { specialty: 'acil', setting: 'acil_servis', roleNote: '' },
    patient: {
      age: '58',
      sex: 'male',
      pregnancy: '',
      pregnancyWeek: '',
      vitals: { temp: '36.8', sbp: '105', dbp: '65', hr: '118', rr: '24', spo2: '93' },
      complaints:
        '2 saattir göğüs ağrısı, terleme ve nefes darlığı var. Ağrı sol kola ve çeneye yayılıyor. Bulantı eşlik ediyor.',
      history:
        'Hipertansiyon, tip 2 DM, 30 paket-yıl sigara öyküsü. Düzenli aspirin 100 mg, metformin 1000 mg, ramipril 5 mg kullanıyor. İlaç alerjisi yok.',
      knownDiagnosis: ''
    }
  },
  {
    id: 'hematemesis',
    label: 'Hematemez + melena',
    badge: 'Gastroenteroloji · Yatan Servis',
    description: '62 yaş erkek, siroz zemininde üst GIS kanaması',
    icon: 'flask',
    profile: { specialty: 'gastroenteroloji', setting: 'yatan_servis', roleNote: '' },
    patient: {
      age: '62',
      sex: 'male',
      pregnancy: '',
      pregnancyWeek: '',
      vitals: { temp: '36.5', sbp: '96', dbp: '58', hr: '112', rr: '22', spo2: '96' },
      complaints:
        'Sabah 2 kez kan kusma (hematemez) ve siyah renkli dışkılama (melena) oldu. Baş dönmesi ve halsizlik var.',
      history:
        'Alkol ilişkili karaciğer sirozu ve özofagus varisi öyküsü. Son 3 gündür NSAID kullanmış. 20 yıl alkol kullanımı. İlaç alerjisi yok.',
      knownDiagnosis: 'Siroz — varis taraması planlanmış'
    }
  },
  {
    id: 'sepsis',
    label: 'Ateş + bilinç değişikliği',
    badge: 'Acil Tıp · Acil Servis',
    description: '72 yaş erkek, hipotansiyon ve konfüzyon',
    icon: 'pulse',
    profile: { specialty: 'acil', setting: 'acil_servis', roleNote: '' },
    patient: {
      age: '72',
      sex: 'male',
      pregnancy: '',
      pregnancyWeek: '',
      vitals: { temp: '38.9', sbp: '88', dbp: '52', hr: '126', rr: '28', spo2: '91' },
      complaints:
        'Ateş, titreme, bilinç bulanıklığı ve idrar yaparken yanma; son 1 gündür giderek kötüleşiyor.',
      history:
        'Tip 2 DM, KBH evre 3, benign prostat hiperplazisi. Son 3 hafta önce hastanede yatış ve geniş spektrumlu antibiyotik kullanımı öyküsü. İlaç alerjisi yok.',
      knownDiagnosis: 'Üriner sistem enfeksiyonu şüphesi'
    }
  },
  {
    id: 'cholangitis',
    label: 'Karın ağrısı + sarılık',
    badge: 'Gastroenteroloji · Yatan Servis',
    description: '48 yaş kadın, sağ üst kadran ağrısı, ateş, sarılık',
    icon: 'clipboard',
    profile: { specialty: 'gastroenteroloji', setting: 'yatan_servis', roleNote: '' },
    patient: {
      age: '48',
      sex: 'female',
      pregnancy: 'yok',
      pregnancyWeek: '',
      vitals: { temp: '37.9', sbp: '118', dbp: '74', hr: '96', rr: '18', spo2: '97' },
      complaints:
        '3 gündür sağ üst kadranda şiddetli karın ağrısı, ateş, bulantı-kusma ve sarılık var. İdrar rengi koyulaşmış, dışkı rengi açılmış.',
      history:
        'Obezite, safra taşı öyküsü. 2 yıl önce safra kesesi taşı tespit edilmiş, ameliyat olmamış. İlaç alerjisi yok.',
      knownDiagnosis: 'Akut kolanjit ön tanısı'
    }
  },
  {
    id: 'troponin-st-elevation',
    label: 'Troponin + ST elevasyonu',
    badge: 'Acil Tıp · Acil Servis',
    description: '64 yaş erkek, göğüs ağrısı; troponin 200, V1-V2 ST elevasyonu',
    icon: 'heart',
    profile: { specialty: 'acil', setting: 'acil_servis', roleNote: '' },
    patient: {
      age: '64',
      sex: 'male',
      pregnancy: '',
      pregnancyWeek: '',
      vitals: { temp: '36.6', sbp: '92', dbp: '58', hr: '118', rr: '26', spo2: '90' },
      complaints:
        '1 saattir göğüs ağrısı, terleme ve nefes darlığı var. Troponin 200 ng/L (önceki 13). EKG: V1-V2 ST elevasyonu. Bilinen hipertansiyon ve hiperlipidemi; düzenli aspirin kullanıyor.',
      history: 'Hipertansiyon, hiperlipidemi, 40 paket-yıl sigara. Aspirin 100 mg kullanıyor; ilaç alerjisi yok.',
      knownDiagnosis: 'Akut koroner sendrom ön tanısı'
    }
  }
];
