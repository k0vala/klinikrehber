# KlinikRehber — Herkese Açık Web Dağıtımı

KlinikRehber iki modda çalışır:

| Mod | Açılış | Veri | Kullanım |
|---|---|---|---|
| **Yerel** (varsayılan) | `node server.mjs` / `Baslat.bat` | Bu bilgisayar (`data/`) | Tek hekim, hızlı yerel kullanım; OpenCode Go oturumu otomatik algılanır |
| **Herkese açık** | `KLINIK_PUBLIC=1` + HTTPS | Kullanıcı başına ayrı klasör (`data/auth/users/<id>/cases`) | Ekip / internet üzerinden çok kullanıcı; e-posta + şifre hesapları |

Herkese açık modda:
- Her kullanıcı yalnızca kendi vakalarını, ayarlarını ve fotoğraflarını görür.
- Vaka başlığına hasta adı yazılabilir; başlık AI’a gönderilmez ve yalnızca hesap sahibine görünür.
- API anahtarları kullanıcı klasöründe **AES-256-GCM** ile şifrelenir, tarayıcıya dönmez.
- Taban URL ve sağlayıcı listesi kilitlidir (SSRF koruması); varsayılan izinli sağlayıcılar `deepseek_high, gemini, openai, anthropic, openrouter`.
- Giriş/analiz istekleri hız sınırına tabidir (`KLINIK_ANALYZE_PER_MIN`, varsayılan 12/dk/kullanıcı).
- `/legal.html` altında kullanım koşulları, KVKK/gizlilik metni ve hesap silme vardır. **Yayına almadan önce köşeli parantezli operatör/iletişim alanlarını doldurun ve hukukçuya inceletin.**

## Gizli erişim linki (yalnızca linki olanlar)

`KLINIK_LINK_TOKEN` ortam değişkenini doldurduğunuzda uygulamaya yalnızca gizli linkle girilir:

```
https://<alanadiniz>/g/<KLINIK_LINK_TOKEN>
```

- İlk ziyarette 30 günlük `HttpOnly` erişim çerezi verilir ve `/` adresine yönlendirilir.
- Linki olmayan ziyaretçiler ve arama motorları tüm adreslerde **404** görür (`X-Robots-Tag: noindex, nofollow`, `robots.txt` kapalı).
- `KLINIK_PUBLIC=1` ile birlikte kullanıldığında ayrıca hesap girişi gerekir; her kullanıcının vakaları ayrıdır.
- iOS uygulamasında sunucu adresi olarak gizli linkin tamamını girin.
- Değer değişirse eski erişim çerezleri geçersiz olur.

## Yol 1 — Render (en kolay, HTTPS dahil)

1. Bu projeyi GitHub’a push edin.
2. Render → **New → Blueprint** → repoyu seçin (`render.yaml` okunur).
3. `OPENCODE_GO_API_KEY` (ve varsa `OPENCODE_GO_ORG_ID`) değerini girin. Alternatif olarak kullanıcılar kendi API anahtarlarını Ayarlar’dan girebilir. Sunucu tarafında OpenAI/Anthropic/Gemini kullanacaksanız ilgili ortam değişkenini ekleyin.
4. `KLINIK_INVITE_CODE` girerseniz kayıt sadece davetle olur; `KLINIK_ALLOW_REGISTRATION=0` kaydı tamamen kapatır.
5. Deploy bitince `https://<servis>.onrender.com` adresini alın. iOS uygulamasında bu adresi sunucu olarak girin.
6. Disk (`/var/data`) kalıcıdır; Render’da disk için ücretli “starter” plan gerekir.

## Yol 2 — Docker + kendi sunucunuz (VPS) + HTTPS

```bash
docker build -t klinikrehber .
docker run -d --name klinikrehber --restart unless-stopped \
  -p 127.0.0.1:4173:4173 \
  -v klinikrehber-data:/data \
  -e KLINIK_SECRET="uzun-rastgele-bir-anahtar" \
  -e OPENCODE_GO_API_KEY="..." \
  -e KLINIK_INVITE_CODE="..." \
  klinikrehber
```

Önüne Caddy veya Nginx koyup HTTPS sonlandırın. Caddy örneği (`/etc/caddy/Caddyfile`):

```
klinikrehber.siteniz.com {
    reverse_proxy 127.0.0.1:4173
}
```

HTTPS proxy kullanırken `KLINIK_TRUST_PROXY=1`, `KLINIK_COOKIE_SECURE=1` (Dockerfile varsayılanı) ve `X-Forwarded-Proto: https` başlıklarının iletildiğinden emin olun (Caddy/Nginx otomatik iletir). Aynı sunucuda tek Node süreci çalıştırın; veri klasörü tek örnek için tasarlanmıştır.

## Yerel ağda deneme (hesap sistemiyle)

Windows’ta `Baslat-HerkeseAcik.bat` dosyasını çalıştırın: `KLINIK_PUBLIC=1`, `HOST=0.0.0.0`, `KLINIK_COOKIE_SECURE=0` ile açılır. Aynı Wi-Fi’deki telefonlar `http://BILGISAYAR-IP:4173` adresine bağlanabilir. **Yalnızca güvenli/kurumsal ağda kullanın**; internete açmak için HTTPS’li sunucu şarttır.

## Ortam değişkenleri

| Değişken | Açıklama |
|---|---|
| `KLINIK_PUBLIC` | `1` → çok kullanıcılı herkese açık mod |
| `PORT`, `HOST` | Dinlenecek port/adres (Docker: `4173`, `0.0.0.0`) |
| `KLINIK_DATA_DIR` | Veri klasörü (Docker: `/data`) |
| `KLINIK_SECRET` | API anahtarı şifreleme sırrı (boşsa `/data/.secret` üretilir) |
| `KLINIK_COOKIE_SECURE` | `1` (HTTPS zorunlu çerez), `0` (yalnızca yerel HTTP test) |
| `KLINIK_TRUST_PROXY` | `1` → `X-Forwarded-For/Proto` başlıklarına güven |
| `KLINIK_ALLOW_REGISTRATION` | `0` → yeni kayıt kapalı |
| `KLINIK_INVITE_CODE` | Doluysa kayıt için davet kodu zorunlu |
| `KLINIK_MAX_USERS` | Kullanıcı sınırı (0 = sınırsız) |
| `KLINIK_ANALYZE_PER_MIN` | Kullanıcı başına dakikalık analiz isteği sınırı |
| `KLINIK_PUBLIC_PROVIDERS` | İzinli sağlayıcı listesi (virgülle) |
| `OPENCODE_GO_API_KEY`, `OPENCODE_GO_ORG_ID` | Sunucu tarafı DeepSeek High / OpenCode Go anahtarı |
| `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `OPENROUTER_API_KEY` | Sunucu tarafı diğer sağlayıcı anahtarları |
| `OPENFDA_API_KEY` | openFDA hız limitini yükseltmek için (opsiyonel) |
| `NCBI_API_KEY` | PubMed için (opsiyonel) |

## Yayın öncesi kontrol listesi

- [ ] Kendi alan adınız + HTTPS (Caddy/Render otomatik TLS).
- [ ] `KLINIK_SECRET` güçlü ve gizli; yedeklerde de korunuyor.
- [ ] `KLINIK_INVITE_CODE` veya kayıt kapalı — rastgele kişiler hesap açamasın.
- [ ] Sunucu tarafı AI anahtarı kota/harcama limitinizle tanımlı; kullanıcı başına hız sınırı ayarlı.
- [ ] `legal.html` operatör adı, adres, e-posta ve güncelleme tarihi doldurulmuş; KVKK/GDPR ve sağlık hukuku incelemesi yapılmış.
- [ ] Hasta kimlik bilgisi politikası ve hekim sorumluluğu uyarıları ekranda görünür.
- [ ] `/data` düzenli yedekleniyor; hesap silme ve yedekten silme süreci tanımlı.
- [ ] Yalnızca gerekli sağlayıcılar `KLINIK_PUBLIC_PROVIDERS` listesinde.
- [ ] iOS uygulamasında sunucu adresi `https://...` girilmiş.

## Sağlık verisi ve yasal uyarı

Bu yazılım klinik karar desteği sağlar; tıbbi cihaz tanı/tedavi aracı değildir. Hangi mevzuatın (MDR/IVDR, KVKK, GDPR, yerel sağlık mevzuatı) uygulanacağı ve nasıl sınıflandırılacağı operatörün hukuki değerlendirmesine bağlıdır. Yayına almadan önce bir sağlık hukuku uzmanına danışın.
