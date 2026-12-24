# EasyPanel’e KlinikRehber Kurulumu (adım adım)

> Not: Bu dosya hazırlanmıştır ancak EasyPanel panelinize bağlanmak için **panel adresi + API anahtarı** (veya panel oturumu) gerekir. Panel bilgilerinizi verdiğinizde bu adımlar sizin adınıza uygulanabilir.

KlinikRehber’in güncel kodu public GitHub deposunda: **https://github.com/k0vala/klinikrehber**

## 1. Alan adı / DNS

İki seçenekten biri:

- **Kendi alan adınız:** `klinikrehberburak.com` (veya `.com.tr`) satın alın; DNS panelinde bir **A kaydı** oluşturun:
  - `@` → EasyPanel sunucunuzun IP adresi
  - `www` → EasyPanel sunucunuzun IP adresi (isteğe bağlı)
- **SeaShip Market alt alan adı:** `klinikrehber.seahipmarket.com`
  - DNS panelinde `klinikrehber` için **A kaydı** → EasyPanel sunucunuzun IP adresi
  - Ana siteye (`seahipmarket.com`) dokunmaya gerek yoktur; alt alan adı ayrı servis olarak çalışır.

## 2. EasyPanel’de servis oluştur

1. EasyPanel → **Create Service → App**
2. **Source:** GitHub → `k0vala/klinikrehber` (public depo, doğrudan görünür) → branch `main`
3. **Build:** Dockerfile · Build context: `.` (depo kökünde `Dockerfile` var)
4. **Port:** `4173`
5. **Deploy** et.

Alternatif olarak **Compose** servisi kullanacaksanız bu depodaki `docker-compose.yml` dosyasını kullanabilirsiniz.

## 3. Kalıcı veri (zorunlu)

- **Mounts / Volumes:** volume adı `klinik-data`, mount path **`/data`**
- Bu olmadan yeniden deploy’da vakalar kaybolur.

## 4. Environment Variables

| Değişken | Değer |
|---|---|
| `KLINIK_PUBLIC` | `1` |
| `KLINIK_DATA_DIR` | `/data` |
| `KLINIK_COOKIE_SECURE` | `1` |
| `KLINIK_TRUST_PROXY` | `1` |
| `KLINIK_SECRET` | Uzun rastgele değer (API anahtarı şifreleme) |
| `KLINIK_LINK_TOKEN` | Uzun rastgele gizli link değeri (aşağıda üretme komutu) |
| `KLINIK_INVITE_CODE` | İsteğe bağlı: kayıt için davet kodu |
| `KLINIK_ALLOW_REGISTRATION` | `1` (veya kayıt kapalıysa `0`) |
| `KLINIK_ANALYZE_PER_MIN` | `12` |
| `OPENCODE_GO_API_KEY` | DeepSeek High / OpenCode Go anahtarı (veya kullanıcılar kendi anahtarını girer) |
| `OPENCODE_GO_ORG_ID` | Varsa organizasyon kimliği |
| `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `OPENROUTER_API_KEY` | Kullanacaksanız ilgili sağlayıcı anahtarı |
| `OPENFDA_API_KEY`, `NCBI_API_KEY` | İsteğe bağlı hız limiti anahtarları |

Rastgele değer üretmek için kendi bilgisayarınızda:

```bash
node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"
```

Çıkan değeri `KLINIK_SECRET` ve ayrı bir değeri `KLINIK_LINK_TOKEN` için kullanın.

## 5. Domain + HTTPS

- EasyPanel → servis → **Domains** → `klinikrehberburak.com` (veya `klinikrehber.seahipmarket.com`) ekleyin.
- **HTTPS / Let’s Encrypt** açık olsun.
- Healthcheck: `/api/health`

## 6. Gizli erişim linki (yalnızca linki olanlar görsün)

`KLINIK_LINK_TOKEN` dolu olduğunda:

- Uygulamanın gizli adresi: **`https://klinikrehberburak.com/g/<KLINIK_LINK_TOKEN>`**
- Bu adrese ilk girişte tarayıcıya 30 günlük `HttpOnly` erişim çerezi verilir ve `/` adresine yönlendirilir.
- Linki bilmeyenler `/`, `/app.js`, `/api/...` gibi tüm adreslerde **404** görür; arama motorlarına `noindex` ve `robots.txt` ile kapatılır.
- Linki bilen kişi ayrıca **hesap açıp giriş yapmalıdır** (`KLINIK_PUBLIC=1`); her kullanıcının vakaları ayrı klasörde tutulur.
- iOS uygulamasında sunucu adresi olarak doğrudan bu gizli linki (`https://.../g/<token>`) girin.
- Güvenlik: `KLINIK_LINK_TOKEN` değerini en az 32 karakter rastgele yapın ve paylaştığınız kişiler dışında kimseye vermeyin. Gizli linki değiştirmek eski çerezleri geçersiz kılar.

## 7. Doğrulama

- `https://klinikrehberburak.com/g/<token>` → uygulama açılır.
- Gizli link olmadan `https://klinikrehberburak.com/` → 404.
- `https://klinikrehberburak.com/api/health` → `{"ok":true,"version":"1.2.0",...}` (healthcheck için açıktır).
- Kayıt ol → vaka oluştur → yeniden deploy sonrası vakanın durduğunu kontrol et (volume `/data`).

## 8. SeaShip Market ana sitesine bağlama

SeaShip Market sitenizin bir yerine doğrudan görünür link koymayın; “sadece linki olanlar görsün” için gizli linki yalnızca hedef kullanıcılara iletin. İsterseniz ana sitede yalnızca yetkili kullanıcıların göreceği bir bağlantı da eklenebilir; ancak bu, SeaShip Market yönetim panelinize erişim gerektirir.
