# KlinikRehber — iOS (iTunes / dosya usulü kurulum)

Bu klasör, App Store’a yüklemeden **kendi iPhone/iPad’inize dosya (.ipa) ile kurulacak** iOS uygulamasını içerir. Uygulama; KlinikRehber web arayüzünü tam ekran `WKWebView` içinde açar, fotoğraf/kamera ile tetkik yüklemeyi destekler, yazdırmayı köprü üzerinden iOS yazıcısına aktarır, aşağı çekerek yenileme ve çevrimdışı hata ekranı sunar.

> Not: Bu proje Windows’ta üretildiği için derlenmiş `.ipa` burada yoktur. Aşağıdaki iki yoldan biriyle dakikalar içinde üretebilirsiniz. Mac’iniz yoksa **GitHub Actions** yolu (Yol B) hiç Mac gerektirmez.

## 1. Sunucu adresi

Uygulama ilk açılışta **sunucu adresi** sorar:

- İnternete açık sunucu: `https://klinikrehber.siteniz.com`
- Aynı Wi-Fi’deki bilgisayar: `http://192.168.1.10:4173` (bilgisayarda `Baslat-HerkeseAcik.bat` çalışsın)

Adres `UserDefaults` içinde saklanır. Sonradan değiştirmek için: uygulama içi **Ayarlar → Sunucu adresini değiştir (iOS)**, ya da bağlantı hatası ekranındaki **“Sunucu adresini değiştir”**.

## 2. Yol A — Xcode ile doğrudan kurulum (Mac gerekir)

1. `ios/KlinikRehber.xcodeproj` dosyasını Xcode 15+ ile açın.
2. **Signing & Capabilities** → Team olarak Apple ID’nizi seçin. Ücretsiz hesapta `PRODUCT_BUNDLE_IDENTIFIER` benzersiz olmalıdır (ör. `com.adsoyadiniz.klinikrehber`); `KlinikRehber.xcodeproj/project.pbxproj` içinde iki yerdeki `com.klinikrehber.app` değerini değiştirebilir veya Xcode’dan düzenleyebilirsiniz.
3. iPhone’u kabloyla bağlayın, hedef cihaz olarak seçin, **Run** (▶) basın.
4. İlk kurulumda iPhone’da **Ayarlar → Genel → VPN ve Cihaz Yönetimi → Geliştirici Uygulamaları** altından Apple ID’nize güvenin.
5. Ücretsiz Apple ID ile uygulama **7 günde bir** yeniden imzalanmalıdır; ücretli Apple Developer hesabıyla 1 yıl geçerlidir (Xcode üzerinden yeniden Run yeterlidir).

## 3. Yol B — İmzasız IPA + Sideloadly/AltStore (Mac yoksa)

### IPA’yı üretme

**Seçenek 1 — GitHub Actions (önerilir, Mac gerekmez):**
1. Projeyi GitHub’a push edin (depo kökünde `KlinikRehber/` klasörü olacak şekilde).
2. GitHub → **Actions → “iOS unsigned IPA”** (depo kökünde `KlinikRehber/` klasörü varsa “KlinikRehber iOS unsigned IPA”) → Run workflow.
3. Bitince çıkan **KlinikRehber-unsigned-ipa** artefaktını indirip zip’ten çıkarın: `KlinikRehber-unsigned.ipa`.

**Seçenek 2 — Mac’te betik:**
```bash
cd ios
chmod +x build-ipa.sh
./build-ipa.sh
# çıktı: ios/build/KlinikRehber-unsigned.ipa
```

### iPhone’a kurma (Windows veya Mac)

1. Windows’ta **iTunes** (Microsoft Store veya Apple sitesi) kurulu ve iPhone’a Apple ID ile giriş yapılmış olsun. Alternatif: **Apple Devices** uygulaması.
2. **Sideloadly** (veya AltStore / 3uTools / Apple Configurator) uygulamasını açın.
3. `KlinikRehber-unsigned.ipa` dosyasını seçin, Apple ID’nizi girin, iPhone’u bağlayın, **Start**.
4. Kurulum sonrası iPhone’da **Ayarlar → Genel → VPN ve Cihaz Yönetimi** altında geliştirici profiline güvenin.
5. Sideloadly ücretsiz Apple ID’de 7 günlük süre dolunca “Refresh” ile yeniden imzalar; ücretli geliştirici hesabında 1 yıl geçerlidir.

> `build-ipa.sh` imzasız paket üretir (`CODE_SIGNING_ALLOWED=NO`). Sideloadly/AltStore cihazda Apple ID’nizle imzalar. Kurumsal dağıtım için kendi imzalı `.ipa`’nızı kullanın.

## 4. Özellikler / izinler

- **Kamera + fotoğraf arşivi:** takip kutusundaki **“Fotoğraf ekle”** ve yeni hasta formundaki **“Tetkik / görüntüleme fotoğrafı ekle”** düğmeleri iOS dosya seçiciyi/kamerayı açar. İlgili izin açıklamaları `Info.plist` içindedir.
- **Yazdır:** web arayüzündeki **Yazdır** düğmesi `klinikNative` köprüsüyle `UIPrintInteractionController`’a gider.
- **Bağlantılar:** farklı alan adına giden kaynak bağlantıları Safari’de açılır.
- **Güvenlik:** Bu özel yükleme sürümünde `NSAllowsArbitraryLoads` açıktır (yerel HTTP sunucuları için). Yalnızca kendi/güvendiğiniz sunucuyu girin. App Store’a yüklemeyeceğiniz için ATS kısıtı gerekmez.
- **Sunucu gereksinimi:** iOS uygulaması web arayüzünü açar; sunucu tarafında `KLINIK_PUBLIC=1` (hesap sistemi) veya yerel mod çalışıyor olmalıdır. Varsayılan DeepSeek V4.1 Flash Fast görsel/fotoğraf okumayı destekler (OpenCode Go üzerinden test edildi); görüntü desteklemeyen bir model seçilirse değerlendirme yazılı bilgiyle devam eder ve bunu belirtir.

## 5. Dosyalar

```
ios/
├─ KlinikRehber.xcodeproj/       # Xcode projesi + paylaşılan scheme
├─ KlinikRehber/
│  ├─ KlinikRehberApp.swift      # @main SwiftUI uygulaması
│  ├─ ContentView.swift          # sunucu adresi kurulum ekranı
│  ├─ WebView.swift              # WKWebView, fotoğraf, yazdırma, hata/yenileme
│  ├─ AppConfig.swift            # URL normalizasyonu
│  ├─ Info.plist                 # izinler, ATS, yönler
│  └─ Assets.xcassets/           # uygulama ikonu, renkler
├─ build-ipa.sh                  # imzasız IPA üretimi
└─ README.md
.github/workflows/ios-ipa.yml    # GitHub Actions ile IPA üretimi
```
