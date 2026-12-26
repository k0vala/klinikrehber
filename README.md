# KlinikRehber

**Hızlı hasta bakımı için sade klinik karar desteği.** Anamnezi yazın; kısa ön tanı (en fazla 3), gerekli tetkikler, kararı etkileyen skor (CURB-65, Glasgow-Blatchford…), net **yatış / taburcu / acil müdahale** kararı ve **tedavi / reçete** önerisi saniyeler içinde hazır olsun. Hasta başına 3–4 dakikalık acil/poliklinik akışına göre tasarlandı. **Herkese açık web (hesaplar + kullanıcı başına izole veri)**, **PWA** ve **iOS (iTunes/dosya ile kurulabilen IPA)** olarak çalışır. Fotoğrafla tetkik/görüntüleme yükleme, vaka başlığına hasta adı yazma, ileri tedavi/takip seçenekleri ve “Başka ne düşünebilirdik?” senaryoları vardır.

> **Önemli:** KlinikRehber bir karar destek aracıdır; tanı koymaz, hekimin değerlendirmesinin yerini almaz. Dozlar ve yatış/taburcu kararı hekim tarafından ve yerel protokolle doğrulanmalıdır. Vaka başlığına hasta adı yazabilirsiniz (AI’a gönderilmez); anamnez metnine T.C. kimlik numarası, telefon, adres gibi kimlik bilgilerini girmeyin.

- **Herkese açık web dağıtımı:** [`DEPLOY.md`](DEPLOY.md) (Render, Docker/VPS, ortam değişkenleri, KVKK/güvenlik).
- **iOS kurulumu (dosya/.ipa):** [`ios/README.md`](ios/README.md) (Xcode veya GitHub Actions + Sideloadly/AltStore).

---

## 1. Hızlı başlangıç

Gereksinim: **Node.js 20+** (DeepSeek High otomatik oturum algısı için Node 22+ önerilir; geliştirme Node 26 ile yapıldı). Ek paket/kurulum gerekmez.

1. `Baslat.bat` dosyasına çift tıklayın **veya** bu klasörde `node server.mjs` çalıştırın.
2. Tarayıcı `http://127.0.0.1:4173` adresinde açılır (port doluysa sıradaki boş port seçilir).
3. Sol üstteki yeşil nokta AI’nın hazır olduğunu gösterir. Varsayılan sağlayıcı **DeepSeek High (OpenCode Go)**’dur:
   - Bu bilgisayarda OpenCode oturumu açıksa **ek API anahtarı gerekmez**; uygulama OpenCode Go hesabınızdaki **DeepSeek V4.1 Flash** modelini **high reasoning** ile kullanır.
   - İsterseniz **Ayarlar**’dan başka sağlayıcı (Gemini, OpenAI, Anthropic, OpenRouter, Ollama, OpenAI uyumlu özel) seçebilir veya DeepSeek için anahtar girebilirsiniz.
   - AI yapılandırılmadıysa/erişilemezse **yerel güvenlik modu** devreye girer: kural tabanlı acil uyarılar, başlangıç tetkikleri ve laboratuvar yorumları; reçete/skor için AI gerekir.

Komutlar:

```bash
node server.mjs               # tarayıcıyı açar (yerel mod)
node server.mjs --no-open     # tarayıcıyı açmaz
set PORT=5000 && node server.mjs
Baslat-HerkeseAcik.bat        # Windows: çok kullanıcılı mod (yerel ağ testi)
node --test test/             # 54 otomatik test
```

Veri klasörü: `KLINIK_DATA_DIR` ortam değişkeniyle değiştirilebilir (varsayılan `./data`). Herkese açık modda her kullanıcının vakaları `data/auth/users/<id>/cases/` altında ayrı tutulur; API anahtarları kullanıcı klasöründe AES-256-GCM ile şifrelenir.

---

## 2. Kullanım: 3 adım

1. **Üst çubuktan profili seçin:** Uzmanlık/birim + bakım ortamı (Acil Tıp, Gastroenteroloji, Kardiyoloji… / Acil Servis, Poliklinik, Yatan Servis, Yoğun Bakım, Konsültasyon). Rol notunu Ayarlar’dan ekleyebilirsiniz. Değerlendirme bu role ve ortama göre özelleşir.
2. **Hızlı giriş:** İsteğe bağlı **Vaka / hasta adı** (ör. “Ayşe Yılmaz — boğaz ağrısı”; AI’a gönderilmez, yalnızca siz görürsünüz), yaş, cinsiyet, vital bulgular ve tek büyük kutuya anamnez/muayene/tetkik-görüntüleme bilgisini yazın; **Değerlendir** (veya `Ctrl+Enter`). **Tetkik / görüntüleme fotoğrafı ekle** ile en fazla 4 fotoğraf (kamera veya arşiv; otomatik sıkıştırılır, EXIF/konum silinir) ekleyebilirsiniz. Özgeçmiş/ilaç/alerji opsiyonel bölümdedir.
3. **Sonucu okuyun:** En üstte **Karar bandı** (ör. “Taburcu + reçete”, “Acil gözlem”, “Servis yatışı”, “Acil müdahale”) yer alır. Hemen altında renkli **ŞİMDİ / HAZIRDA BEKLET / SONRA** aksiyon blokları, ardından **Konsültasyonlar** (bölüm + zamanlama + neden), kritikse **Dikkat** şeridi, ekli fotoğraflar, laboratuvar yorumu (takip turunda) ve iki kolonda **sıralı ön tanılar + Tetkikler** ile **Skor/indeks + Tedavi/Reçete + İleri tedavi/takip seçenekleri** gelir. Ön tanılar olasılığa göre sıralanır; en olası olan “EN OLASI” rozetiyle vurgulanır ve her tanının nedeni yazılır. Ön tanıların altındaki **“Başka ne düşünebilirdik?”** başlığı tıklanınca açılır; “Şu olsaydı → şunu düşünürdük” senaryolarını gösterir. Her skorun yanında **“Ne için?”** kısa kullanım amacı yazar. **İleri tedavi / takip seçenekleri** bölümü sabit sınır olmadan koşullu antibiyotik düşüncesi, semptomatik alternatifler ve takip planı sunar; nihai karar hekimindir. Tedavide ilaçlar yeşil, girişimler turuncudur.

**Boş bırakılan alanlar normaldir:** Vital bulgu, yaş, cinsiyet, özgeçmiş, lab veya skor parametresi girmediğinizde uygulama bunları normal kabul eder; eksiklik uyarısı veya “eksik veri” listesi çıkarmaz. Tek zorunlu alan anamnez kutusudur.

### Takip (tetkik sonuçları geldiğinde)
Sonuç ekranının üstündeki tek satırlık **“Tetkik sonucu / görüntüleme / yeni bilgi…”** kutusuna değerleri yapıştırın (ör. `WBC 14.2, CRP 86, Hb 11.8, K 3.4, laktat 3.2, PA grafide sağ alt lob infiltratı`) ve **Güncelle** (`Ctrl+Enter`). Laboratuvar değerleri yazarken otomatik tanınır; **“sedim artmış”, “CRP yüksek”, “Hb düşmüş”, “trombosit azalmış”, “kreatinin yükselmiş”** gibi sayısal olmayan nitel ifadeler de laboratuvar yorumuna kaydedilir (sayısal değer varsa o esas alınır). **Fotoğraf ekle** ile laboratuvar/grafik/rapor fotoğrafı ekleyebilirsiniz; yeni turda yalnızca değişenler yorumlanır, skor ve **yatış/taburcu kararı** ile **tedavi** güncellenir. Önceki turlar sekmelerden açılır.

### Kaynaklar, vakalar ve ayarlar
- **Kaynaklar** butonu veya metindeki `[n]` atıfına tıklama: sağ çekmecede numaralı kaynak kartları (tür, kurum, yıl, atıf sayısı, PMID/DOI, özet, bağlantılar), literatür arama sorguları ve alternatif başvuru bağlantıları.
- **Vakalar** butonu: sol çekmecede yalnızca size ait kayıtlı vakalar; arama kutusuyla başlık/hasta adı/yaş/şikayete göre süzün, tıklayınca açılır, çöp kutusuyla silinir. Her değerlendirme otomatik kaydedilir. Herkese açık modda her hesabın vakaları ayrı klasördedir; kimse başkasının vakasını göremez.
- **Hesap (herkese açık mod):** E-posta + şifre ile kayıt/giriş; **Ayarlar → Hesabımı sil** şifre doğrulamasıyla tüm vakaları, ayarları ve anahtarları kalıcı siler. Kayıtlar davet koduna kapatılabilir.
- **Gizli erişim linki:** `KLINIK_LINK_TOKEN` doluysa uygulamaya yalnızca `https://<alan>/g/<token>` linkiyle girilir; linki olmayanlar ve arama motorları 404 görür (`X-Robots-Tag: noindex`, `robots.txt` kapalı). iOS uygulamasında sunucu adresi olarak bu tam link girilir. Ayrıntı: [`DEPLOY.md`](DEPLOY.md) ve [`EASYPANEL.md`](EASYPANEL.md).
- **Sesli yönetim (eller serbest):** Üst çubuktaki mikrofon düğmesi veya `Alt+V` ile sesli mod açılır. Tek dokunuşla sürekli dinler; konuşulan yaş, cinsiyet, gebelik, ateş, tansiyon, nabız, solunum, SpO2, anamnez, öykü, bilinen tanı ve lab değerleri ilgili alanlara otomatik yazılır. Konuşma bitince otomatik değerlendirir; sonuç ekranında sesli mod açık kalırsa yeni söylenenler takip turu olarak eklenip otomatik güncellenir. “Oto” kutusu kapatılarak yalnızca doldurma modu seçilebilir. **Kararlı kayıt (iPhone dahil):** Sunucuda yerel Whisper (Python `faster-whisper` + `ffmpeg`) kuruluysa tarayıcının kırılgan Web Speech API’si yerine **MediaRecorder ile ses kaydı → sunucuda Whisper → otomatik alan doldurma** akışı kullanılır; sessizlik algılanınca kayıt kendiliğinden durur, konuşma yoksa sürekli parçalar hâlinde dinlemeye devam eder. Sunucu ses motorunu desteklemiyorsa Web Speech API’ye, o da yoksa iPhone klavye diktesiyle çalışan **“Sesli yazım”** penceresine düşer: kutuya dokunup klavyenin mikrofon tuşuyla konuşun, “Uygula ve Değerlendir/Güncelle” deyince alanlar otomatik dolar ve değerlendirme başlar. **Not:** Mikrofon ve kayıt için sitenin **HTTPS** (veya localhost) ile açılması gerekir; `http://192.168...` adreslerinde tarayıcılar mikrofonu engeller. Yerel ses motoru ayarları: `KLINIK_TRANSCRIBE=0` ile kapatma, `WHISPER_MODEL` (varsayılan `medium`), `WHISPER_LANGUAGE` (varsayılan `tr`), `WHISPER_PYTHON`.
- **Kaynak uygunluk puanı (1–10):** Her sonuç kartının sonunda kaynakların uzmanlık/ortama uygunluğunu 1–10 puanlayabilirsiniz. Yüksek puan alan sağlayıcı/kurum/dernek ve kaynak türleri sonraki literatür sıralamasında öne alınır, düşük puanlılar geri plana düşer; tercih özeti AI sentezine de iletilir. Yalnızca puan + kaynak üst verisi (hasta metni değil) `feedback.json` dosyasında saklanır.
- **Hızlı kullanım:** `Ctrl+Enter` değerlendir/güncelle · `Alt+N` yeni hasta · `Alt+H` ana sayfa · `Alt+K` vakalar · `Alt+T` tema · `Alt+S` ayarlar · `Alt+V` sesli mod · `Esc` kapat. Sol üstteki **KlinikRehber logosu**, sonuç araç çubuğundaki **Ana sayfa** düğmesi ve tarayıcı/telefon geri tuşu ana sayfa ile vakalar arasında gezinmeyi sağlar. Takip kutusuna veya forma **görsel yapıştırma (Ctrl+V)** ya da **sürükle-bırak** desteklenir.
- **Fotoğraf:** Yeni hasta formunda veya takip kutusunda **“Fotoğraf ekle”**; en fazla 4 görsel, 1800 px’e küçültülür ve JPEG’e çevrilir (konum/EXIF silinir). Fotoğraflar değerlendirme kaydıyla saklanır, büyütmek için küçük resme tıklanır. Görüntü desteklemeyen modelde değerlendirme yazılı bilgiyle devam eder ve bunu belirtir.
- **Tekrar dene:** Değerlendirme hata verir veya iptal edilirse hata şeridinde “Tekrar dene” düğmesi çıkar; aynı girişi (fotoğraflar dahil) yeniden gönderir.
- **Ayarlar**: sağlayıcı/model, API anahtarı, rol notu, literatür kaynak/yıl sayısı, NCBI anahtarı.
- **Tema**: üst çubuktaki güneş/ay düğmesi tam siyah ve tam beyaz arka plan arasında geçirir (seçim tarayıcıda saklanır; mavi arka plan kullanılmaz).
- **Kaynak ekle**: UpToDate gibi abonelikli kaynaktan aldığınız özeti ekleyin; sonraki değerlendirmede `[n]` kaynağı olur.
- Sonuç çubuğundan **Kopyala** (kısa özeti panoya al), **MD** (Markdown indir) ve **Yazdır/PDF**.
- Örnek vaka kartları: göğüs ağrısı, hematemez+melena, ateş+bilinç değişikliği, karın ağrısı+sarılık, **troponin+ST elevasyonu**.

---

## 3. Çıktı şeması (kısa ve sade)

Modelden istenen JSON alanları (hepsi kısa tutulur, toplam ~180–420 kelime):

| Alan | İçerik |
|---|---|
| `ozet` | 2–3 cümle: ön planda durum, kararı belirleyen bulgu, skor |
| `on_tani` | Olasılığa göre sıralı en fazla **3** ön tanı: `{tani, olasilik: yüksek\|orta\|düşük, neden}` — ilk sıradaki “EN OLASI” olarak vurgulanır, her tanının gerekçesi yazılır |
| `alternatif_senaryolar` | Açılır **“Başka ne düşünebilirdik?”** bölümü: `{durum, dusunce}` — “Şu olsaydı → şunu düşünürdük” koşullu ayırıcı senaryolar (en fazla 10) |
| `acil_mudahale` / `aciliyet` | Yalnızca gerçekten hayat kurtarıcı müdahale gerekiyorsa `true`; `acil` / `ivedi` / `planli` |
| `disposition` | `karar` (Taburcu + reçete, Acil gözlem, Servis yatışı, YBÜ, Sevk, Acil müdahale), 1–2 cümle gerekçe, en fazla 3 kriter |
| `simdi_yapilacaklar` | **ŞİMDİ** (kırmızı blok): hemen yapılacak 1–4 kısa madde |
| `hazirda_bekletilecekler` | **HAZIRDA BEKLET** (sarı blok): entübasyon seti, hava yolu ekibi, defibrilatör, kan ürünü, YBÜ yatağı gibi 0–3 hazırlık maddesi |
| `sonra_yapilacaklar` | **SONRA** (turkuaz blok): takipte yapılacak 0–3 kısa madde |
| `konsultasyonlar` | **Konsültasyonlar** (mor blok): en fazla 4 kayıt `{bolum, zamanlama: hemen\|24 saat içinde\|gerektiğinde, neden}` — ör. troponin/EKG değişikliği → Kardiyoloji hemen |
| `skorlar` | Kararı etkileyen en fazla 2 skor: ad, **amac (ne için kullanıldığı)**, puan, 1 cümle yorum, eksik veri. CURB-65, qSOFA ve şok indeksi sunucuda deterministik hesaplanır; AI puanı yerel puanla düzeltilir, “Yerel doğrulandı” rozeti gösterilir; amaç yoksa isim sözlüğünden kısa açıklama eklenir |
| `tetkikler` | En fazla **6–7** tetkik: ad, kısa amaç, `acil/hemen/opsiyonel` |
| `tedavi` | En fazla 4 blok: taburcuda **Reçete** (ilaç + doz + süre), yatışta ilk tedavi emirleri. İlaç adları `**kalın**` (ekranda yeşil), girişim/müdahaleler `*italik*` (ekranda turuncu) yazılır |
| `ileri_tedavi_takip` | **İleri tedavi / takip seçenekleri**: sabit madde sınırı yok; `{baslik, aciklama, tur: antibiyotik\|semptomatik\|takip\|alternatif\|tetkik\|uyari}`. Koşullu antibiyotik düşüncesi (ör. klinik görünüm/şüpheye göre Augmentin), semptomatik alternatifler (ör. Gargarex sprey/gargara, parasetamol) ve takip planı; hekimin kendi kararını destekler |
| `lab_yorumlari` | Takip turunda anormal/kritik değerler: parametre, değer, yorum, yönlendirme |
| `dikkat` | Yalnızca gerçekten kritik **0–3** uyarı (sıradan semptomlar kırmızı bayrak yapılmaz) |
| `eksik_bilgi` | Neredeyse her zaman `[]`; yalnızca kararı değiştirecek hayati eksik varsa en fazla 1 not |
| `kaynaklar` | Kullanılan kaynak numaraları; geçersiz `[n]` numaraları metinden otomatik temizlenir |

Bu sade şema sayesinde “onlarca ayırıcı tanı / kırmızı bayrak” üretilmez. Yerel güvenlik motoru yalnızca AI’nın atladığı kritik bir bulgu varsa `dikkat` alanına en fazla birkaç kısa uyarı ekler, gerekli konsültasyonu ve “ŞİMDİ” adımını ekler; taburcu kararı ile çelişen kritik bulguda kararı “Acil değerlendirme gerekli (yerel güvenlik uyarısı)” olarak düzeltir.

### Arayüz renk kodları
- **Arka plan:** tam siyah (`#000`) veya tam beyaz (`#fff`); üst çubuktaki güneş/ay düğmesi tema değiştirir. Mavi arka plan yoktur.
- **İlaç adları yeşil**, **girişim/müdahaleler turuncu**; tedavi kartı başlığındaki “● İlaç ● Müdahale” göstergesi bunu hatırlatır.
- **ŞİMDİ kırmızı**, **HAZIRDA BEKLET sarı**, **SONRA turkuaz**, **Konsültasyonlar mor** bloklardadır.
- Karar bandı: taburcu = yeşil, yatış/gözlem = sarı, acil müdahale = kırmızı, nötr = gri.
- Ön tanı listesinde 1. sıra “EN OLASI” rozeti ve vurgulu çerçeveyle gösterilir.

---

## 4. DeepSeek High (OpenCode Go) yapılandırması

- Varsayılan: sağlayıcı `DeepSeek High (OpenCode Go)`, model `deepseek-v4.1-flash-fast` (DeepSeek V4.1 Flash 1214 Fast), taban URL `https://opencode.ai/inference/go/openai/v1`, `reasoning_effort: high`. Hızlı varyant tam değerlendirmeyi ~16–35 sn’ye indirir; daha yavaş tam model için `deepseek-v4.1-flash` seçilebilir.
- Kimlik doğrulama: Bu bilgisayarda OpenCode oturumu açıksa (`~/.local/share/opencode/opencode.db` içindeki aktif `opencode` hesabı) erişim jetonu istek anında bellekte kullanılır; **uygulama verisine yazılmaz, tarayıcıya gönderilmez**. Jeton her istekte taze okunur.
- Alternatifler: Ayarlar’da DeepSeek için kendi anahtarınızı girin, `OPENCODE_GO_API_KEY` (ve gerekirse `OPENCODE_GO_ORG_ID`) ortam değişkenini kullanın veya başka sağlayıcı seçin.
- **Model seçenekleri (örnek):** `deepseek-v4.1-flash-fast` (önerilen/hızlı; **görsel/fotoğraf okuma destekli**), `deepseek-v4.1-flash` (tam), `deepseek-v4-pro`. Model adı düzenlenebilir.
- OpenCode oturumu yoksa/erişilemiyorsa uygulama yerel güvenlik moduna düşer ve bunu ekranda belirtir.
- Diğer sağlayıcılar: Google Gemini, OpenAI, Anthropic Claude, OpenRouter, Ollama (yerel, `http://127.0.0.1:11434/v1`), OpenAI uyumlu özel sunucu.

---

## 5. Kaynak politikası

Her değerlendirmede literatür **canlı taranır** (tüm literatür kopyalanmaz):

| Kaynak | Ne alınır? |
|---|---|
| **PubMed (NCBI E-utilities)** | Kılavuzlar, sistematik derleme/meta-analizler, RKÇ’ler; son 10 yıl |
| **Europe PMC** | Özetler, atıf sayıları, açık erişim; hem atıf sıralı hem **tarihe göre sıralı en güncel kılavuz** araması |
| **WHO IRIS** | WHO resmi yayın/kılavuzları |
| **NICE** | İngiltere ulusal klinik kılavuzları (yayın/son güncelleme tarihi ile) |
| **CDC** | Resmi klinik içerik, MMWR önerileri, ACIP/STI/tedavi rehberleri |
| **FDA (openFDA / DailyMed)** | Güncel FDA onaylı ilaç etiketleri: endikasyon, doz, kontrendikasyon, uyarılar (son 3–10 yıl etiket güncellemeleri) |
| **NHS UK** | Resmi hasta bilgisi sayfaları: takip, hasta eğitimi ve pratik yönetim desteği (düşük ağırlıklı) |
| **Uzmanlık dernekleri** | ESC, ACC/AHA, ACG, AGA, AASLD, ASGE, IDSA, ATS/ERS, GOLD, GINA, KDIGO, ADA, ACOG, AAP, NCCN, ASCO, EULAR, ACR… (PubMed/Europe PMC üzerinden; kullanıcının branşına ek puan) |
| **Alternatif başvuru** | Merck Manual Professional, BMJ Best Practice, NCBI Bookshelf/StatPearls, Cochrane, USPSTF, UpToDate arama bağlantıları (otomatik taranmaz; DailyMed bağlantıları FDA etiketlerinden açılır) |
| **Klinisyen kaynağı** | “Kaynak ekle” ile eklenen özet (ör. UpToDate); `[n]` ile sentezde kullanılır |
| **Temel tıp kitapları** | Harrison’s, Braunwald, Sleisenger, Mandell, Nelson, Williams, Sabiston, Robbins… yalnızca model bilgi tabanında arka plan; doğrudan alıntı/sayfa atfı yapılmaz |

- **Sıralama:** Resmi kurum kılavuzu > uzmanlık derneği kılavuzu > sistematik derleme/meta-analiz > RKÇ > yüksek atıflı derleme > FDA ürün etiketi > NHS resmi hasta bilgisi. Atıf sayısı (`log10`), güncellik (son 3 yılın kılavuzlarına ek puan), konu uygunluğu (başlık eşleşmesi) ve kullanıcının branşına ait dernekler dikkate alınır. Varsayılan en fazla **9** kaynak (6–24 ayarlanabilir).
- **Hız:** En fazla 3 arama sorgusu; literatür taraması ~5 saniyeyle (PubMed zenginleştirme en fazla ~0,95 sn) sınırlanır; 6 saatlik yerel önbellek. Kaynaklar paralel taranır, yavaş kaynaklar değerlendirmeyi bekletmez.
- **Güncel tedavi ve hasta yönetimi sentezi:** Her taramada tarihe göre sıralı Europe PMC kılavuz araması çalışır; model tedaviyi en yeni kılavuza dayandırmak, yıl/kurum belirtmek ve eski–yeni farkı varsa yazmakla yükümlüdür. FDA etiketi doz/kontrendikasyon, NHS hasta eğitimi/takip için harmanlanır; çelişkide güncel kılavuz esas alınır. `tedavi` alanı boş bırakılamaz; taburcuysa reçete, yatışsa tedavi emirleri istenir; `ileri_tedavi_takip` esnek seçenekleri tamamlar.
- **Atıf zorunluluğu:** Kaynak iddiaları `[n]` ile desteklenir; kaynak dışı genel bilgi “(temel tıp bilgisi)” olarak işaretlenir; kılavuz adı/yılı uydurulmaz. Her sonuç, kaynağı ve türüyle (`ACG kılavuzu`, `NICE guideline`, `WHO yayını`, `Sistematik derleme`…) listelenir.

### Erişilemeyen kaynaklar ve alternatifler
- **UpToDate:** Abonelikli, kamu API’si yok. Konuya özel arama bağlantısı + “Kaynak ekle” ile kendi erişiminizden özet ekleme. Alternatif ücretsiz/resmi kaynak bağlantıları çekmecede listelenir.
- **NICE resmi API’si:** Kurumsal lisans/API anahtarı gerektiriyor; şu an kamuya açık NICE arama sonuçlarının başlık/özet/tarih/bağlantıları kullanılıyor.
- **Telifli tıp kitapları ve BMJ Best Practice/DynaMed:** Tam metin otomatik çekilmez; kitap bilgisi yalnızca arka plan.
- **Türkiye’deki dernek kılavuzları (TKD, TTD, TGH vb.):** Çoğu PubMed/Europe PMC’de indeksli değil; PDF/arşiv sağlanırsa “Kaynak ekle” ile veya yerel kütüphane olarak eklenebilir.

**Sağlayabileceğiniz eksik kaynaklar:** NICE syndication API erişimi, kurumsal UpToDate/BMJ/DynaMed API veya dışa aktarımı, lisanslı kitap/PDF’ler. `server/sources.mjs` içindeki bağlayıcılara eklenebilir.

---

## 6. Gizlilik ve güvenlik

- **Yerel modda** sunucu yalnızca **127.0.0.1**’i dinler; yabancı Origin’li yazma istekleri reddedilir, CSP/HSTS (HTTPS’te) uygulanır, AI çıktısı XSS’e karşı kaçırılarak işlenir. **Herkese açık modda** aynı kontroller + e-posta/şifre hesapları, HttpOnly/SameSite oturum çerezi, kullanıcı başına izole vaka/ayar/anahtar klasörü, hız sınırı ve kilitli sağlayıcı/taban URL (SSRF koruması) devreye girer.
- **API anahtarları** tarayıcıya geri gönderilmez; yerel modda `data/config.json`, herkese açık modda kullanıcı klasöründe **AES-256-GCM** ile şifrelenerek saklanır. DeepSeek High oturum jetonu OpenCode veritabanından yalnızca istek anında okunur, uygulama verisine yazılmaz.
- **Hasta verisi akışı:** Anamnez + tetkik metni + ekli fotoğraflar + kaynak özetleri seçili AI sağlayıcısına gider (Ollama seçiliyse cihazdan çıkmaz). Vaka başlığı AI’a gönderilmez. Literatür sorguları PubMed, Europe PMC, WHO IRIS, NICE, CDC, NHS ve FDA/openFDA’ya gider.
- Vakalar yerel modda `data/cases/*.json`, herkese açık modda `data/auth/users/<id>/cases/*.json` altında tutulur; arama önbelleği `data/cache/` altındadır. `data/` klasörünü silmek tüm kayıtları temizler. Herkese açık modda kullanıcı hesabını uygulama içinden silebilir.
- Anamnez metnine kimlik bilgisi girmeyin; vaka başlığındaki hasta adı yalnızca hesabınızda kalır. Ayrıntılı politika: `/legal.html` (yayına almadan önce operatör bilgilerini doldurun).

---

## 7. Mimari

```
KlinikRehber/
├─ server.mjs                 # HTTP/HTTPS arkası sunucu, SSE, statik, kimlik doğrulama, hız sınırı
├─ server/
│  ├─ config.mjs / providers.mjs / paths.mjs / secrets.mjs
│  ├─ opencode-auth.mjs       # OpenCode Go oturumunu (DeepSeek High) yerel DB'den okur
│  ├─ llm.mjs                 # DeepSeek High + Gemini/OpenAI/Anthropic/OpenRouter/Ollama/özel; görsel (vision) desteği
│  ├─ prompts.mjs             # kısa planlayıcı + sade sentez istemleri (fotoğraf, ileri tedavi, senaryolar)
│  ├─ assessment.mjs          # JSON çıkarımı, sade şema normalizasyonu (sınırsız ileri öneriler dahil)
│  ├─ pipeline.mjs            # plan → literatür → sentez → yerel güvenlik birleştirmesi; fotoğraf doğrulama
│  ├─ images.mjs              # yüklenen tetkik/görüntüleme fotoğraflarının doğrulanması
│  ├─ auth.mjs                # hesaplar (scrypt), oturumlar, çerezler, hesap silme
│  ├─ user-config.mjs         # kullanıcı başına AI ayarı, sağlayıcı/URL kilidi, şifreli anahtar
│  ├─ local-engine.mjs        # kural tabanlı acil uyarılar, tetkik panelleri, TR→EN terimler
│  ├─ fallback.mjs            # AI yokken/hata verince sade yerel değerlendirme + güvenlik birleştirme
│  ├─ scores.mjs              # Yerel doğrulanmış skorlar (CURB-65, qSOFA, şok indeksi) + amaç + AI birleştirme
│  ├─ feedback.mjs            # 1–10 kaynak puanı, uzmanlık bağlamına göre öğrenilen kaynak tercihleri
│  ├─ sources.mjs             # PubMed, Europe PMC, WHO IRIS, NICE, CDC, FDA/openFDA, NHS UK
│  ├─ literature.mjs          # sorgu, birleştirme, atıf/güncellik/uygunluk sıralaması, ~6 sn sınırı
│  └─ cache.mjs / store.mjs   # 6 saatlik önbellek; kullanıcıya özel vaka CRUD
├─ shared/specialties.mjs, shared/labs.mjs, shared/voice.mjs  # nitel lab ifadeleri; Türkçe sesli dikte ayrıştırma
├─ public/                    # index.html, styles.css, app.js, manifest, sw.js, legal.html, icons/, js/
├─ ios/                       # Xcode projesi (SwiftUI + WKWebView), build-ipa.sh, README
├─ Dockerfile / docker-compose.yml / render.yaml / .env.example / DEPLOY.md / EASYPANEL.md / Baslat-HerkeseAcik.bat / Baslat-LAN.bat
├─ test/                      # 54 test + mock LLM
├─ data/                      # çalışma zamanı verileri (git dışı)
└─ Baslat.bat / package.json / README.md
```

**API uç noktaları:** `GET /api/health|meta`, `GET/POST /api/auth/me|register|login|logout`, `DELETE /api/account`, `GET/PUT /api/config`, `POST /api/test`, `POST /api/analyze` (SSE: `status`, `plan`, `sources`, `result`, `done/error`), `POST /api/feedback`, `GET/PUT/DELETE /api/cases[/:id]`.

---

## 8. Testler

```bash
node --test test/
```

- `local-engine.test.mjs`: Türkçe karaktersiz yazım, olumsuz ifadeler (“nefes darlığı yok”), acil uyarılar, fallback sorguları, sade pnömoni vakasında aşırı uyarı üretmeme.
- `labs.test.mjs`: Türkçe sayı biçimleri, cinsiyete özgü referanslar, kritik eşikler, nitel idrar/gaita testleri, **artmış/azalmış/yükselmiş/düşmüş gibi sayısal olmayan lab ifadeleri**, olumsuzlama, diakritiksiz yazım, yanlış eşleşme önlemleri.
- `assessment.test.mjs`: JSON çıkarımı, sade şema normalizasyonu (sıralı ön tanılar, alternatif senaryolar, sınırsız ileri tedavi/takip seçenekleri, skor amacı), kullanılabilirlik doğrulaması (`isUsableAssessment`), geçersiz atıf temizleme, yerel güvenlik birleştirmesi, sorgu temizleme, klinisyen kaynağı.
- `scores.test.mjs`: CURB-65, qSOFA ve şok indeksi hesabı; boş alanların normal kabul edilmesi; olumsuz ifadelerin (“konfüzyon yok”) puana katılmaması; AI’ın hatalı puanının yerel doğrulanmış puanla düzeltilmesi.
- `images.test.mjs`: fotoğraf doğrulama (JPEG/PNG/WebP, boyut, en fazla 4), yalnızca fotoğrafla takip isteği, geçersiz fotoğrafın reddi.
- `auth.test.mjs`: herkese açık modda kayıt/giriş/çıkış, kullanıcı başına vaka izolasyonu, ayar ve API anahtarının şifreli saklanması, SSRF/taban URL engeli, yabancı Origin reddi, hesap silme.
- `gate.test.mjs`: gizli erişim linki — token’sız her istek 404, yanlış token 404, doğru `/g/<token>` çerez verip yönlendiriyor, çerezle uygulama/API açılıyor, `X-Robots-Tag` ve `robots.txt` kapalı.
- `voice.test.mjs`: Türkçe sayı sözcüklerinin normalize edilmesi (kırk beş → 45, yüz yirmi seksen → 120 80, otuz sekiz buçuk → 38.5) ve sesli dikteden yaş/cinsiyet/gebelik/vital/öykü/lab alanlarının çıkarılması.
- `feedback.test.mjs`: 1–10 kaynak puanının kaydedilmesi, aynı vakanın yeniden puanlanması, yüksek/düşük puanın kaynak bonusuna dönüşmesi, uzmanlık bağlamına göre ayrışma, hasta metninin saklanmaması.
- `sources.test.mjs`: NHS UK arama sonuçlarının resmi sayfaya çözümlenmesi; FDA/openFDA etiketlerinden endikasyon, doz, kontrendikasyon ve bağlantı çıkarımı.
- `pipeline.test.mjs`: sahte (mock) LLM ile ilk değerlendirme, takip turu, yeni alanlar, AI yokken yerel mod, hatalı istek doğrulaması.

Gerçek DeepSeek High testi: OpenCode oturumu açıkken `node server.mjs` → Ayarlar’da “Bağlantıyı test et”; veya `node test/mock-llm.mjs` ile sahte sağlayıcıyı başlatıp “OpenAI uyumlu (özel)” + `http://127.0.0.1:4399/v1` seçilebilir.

---

## 9. Sorun giderme

- **DeepSeek High “oturum bulunamadı” diyor:** OpenCode uygulamasına giriş yapın; OpenCode Go etkin olsun. Ya da Ayarlar’da DeepSeek API anahtarı girin / başka sağlayıcı seçin.
- **Bağlantı testi 401/403/429:** Anahtarı/kotayı kontrol edin; 429’da bekleyin veya başka model seçin.
- **Ollama bağlantı hatası:** `ollama serve` çalışsın, model kurulu olsun; taban URL `http://127.0.0.1:11434/v1`.
- **Yanıt yavaş:** DeepSeek High “high reasoning” kullanır; varsayılan hızlı model (`deepseek-v4.1-flash-fast`) ile tam değerlendirme ~16–35 sn sürer; literatür taraması en fazla ~6 sn (5 sn tarama + ~0,95 sn PubMed zenginleştirme) ile sınırlıdır. Daha yavaş tam model için Ayarlar’da `deepseek-v4.1-flash` seçilebilir.
- **Geçici 429/5xx:** Sağlayıcı isteği bir kez kısa bekleyip otomatik yeniden dener; yine olmazsa hata şeridindeki “Tekrar dene” ile aynı giriş tekrar gönderilebilir. Planlayıcı 401/403/404/429 alırsa değerlendirme yerel güvenlik moduna düşer.
- **Kaynak bulunamadı:** Konuyu daha genel tıbbi terimlerle yazın veya “Kaynak ekle” kullanın; kaynak çekmecesindeki “Tarama notları” ve arama sorgularına bakın.
- **Verileri sıfırlama / port değiştirme:** `data/` klasörünü silin; `set PORT=5000 && node server.mjs`.

---

## 10. Sınırlamalar

- Öneriler hekim değerlendirmesi olmadan kullanılmamalıdır; kaynak özetleri kısaltılmıştır, kılavuzların tam metni taranmamış olabilir.
- Skor puanı doğrulaması: CURB-65, qSOFA ve şok indeksi sunucuda deterministik olarak ayrıca hesaplanır; AI farklı puan verirse yerel puan kullanılır ve “Yerel doğrulandı” rozeti gösterilir. Boş bırakılan kriterler normal kabul edilir; puan uydurulmaz.
- NICE/CDC/WHO sonuçları başlık/özet düzeyindedir; UpToDate ve telifli kitaplar otomatik taranmaz.
- AI sağlayıcısına bağlı olarak yanıt süresi değişir; çok yoğun anlarda literatür taraması ~6 sn sınırında bazı kaynakları atlayabilir. Fotoğrafların okunması seçili modelin görüntü desteğine bağlıdır; desteklenmiyorsa değerlendirme yazılı bilgiyle sürer. Vaka kayıtları ve fotoğraflar için disk alanı yeterli olmalıdır (fotoğraf başına ~1–2 MB, en fazla 4).
- **Sesli mod sınırı:** Öncelikle MediaRecorder + yerel Whisper (`server/whisper.mjs`, `server/whisper_worker.py`) kullanılır: kayıt `/api/transcribe` uç noktasına gönderilir, geçici ses dosyası işlem bitince silinir, hasta sesi kalıcı saklanmaz. Python/ffmpeg kurulu değilse (ör. sade Docker imajı) Web Speech API’ye düşer (Chrome/Edge/Android ve güncel Safari’de desteklenir; bazı tarayıcı/cihazlarda mikrofon izni veya internet gerekir). Hiçbiri yoksa klavye mikrofonlu “Sesli yazım” penceresi açılır. Hiçbir tarayıcı yöntemi **konuşmacı kimliğini biyometrik olarak doğrulayamaz**; ortam sesleri karışabilir. Canlı metin ve “Durdur” düğmesiyle kontrol edin; gürültülü ortamda yakın mikrofon/kulaklık önerilir. “Sadece benim sesim” özelliği için iOS native sürümde cihaz üstü ses profili/konuşmacı ayrıştırma gerekir.
- **Kaynak puanı:** 1–10 puanlar `feedback.json` içinde yalnızca puan + uzmanlık/ortam + kaynak üst verisi olarak saklanır; hasta metni kaydedilmez. Puanlar sıralamayı ve AI tercih özetini etkiler; tıbbi kılavuz hiyerarşisini tamamen geçersiz kılmaz.
- Yerel güvenlik modu reçete, skor veya kesin ön tanı üretmez; bunlar için AI sağlayıcısı gerekir.
