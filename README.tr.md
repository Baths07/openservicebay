<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/banner-dark.png">
  <img src="images/banner-light.png" alt="OpenServiceBay. Her parça kendi hızında titrer. Minik harflerle çizilmiş bir fren diski.">
</picture>

[English](README.md) · [Tarayıcıda dene](https://baths07.github.io/openservicebay/)

Takırtı bir ipucudur. OpenServiceBay onu, sebep olabilecek parçaya kadar izler; önce neye ve neden bakılacağını söyler. Servisin müşteri defterini de şifreyle kilitli tutar.

Ücretsizdir, kendi bilgisayarında çalışır ve internete hiçbir şey göndermez. Ekran Türkçe ya da İngilizce, açık ya da koyu renk olabilir.

> **Yeni ve henüz bir serviste denenmedi.** Buradaki araç ve müşteriler uydurma. Gerçek bir araçta ya da gerçek bir OBD cihazıyla denenmedi. Hiçbir teknisyen ya da güvenlik uzmanı incelemedi.

![Kısa bir tur: müşteriler, canlı veri, rehber ve güvenlik](images/demo.gif)

## Başlat

**Yalnızca rehber ve ölçüm mü lazım?** [Web sürümünü](https://baths07.github.io/openservicebay/) aç. Kurulum yok, telefonda da çalışır. Müşteri defteri yoktur ve hiçbir şey saklamaz.

**Tam sürüm, kendi bilgisayarında:**

1. [Python](https://www.python.org/downloads/) 3.9 ya da daha yenisini kur. Windows'ta "Add python.exe to PATH" kutusunu işaretle.
2. Bu sayfada **Code**, sonra **Download ZIP** düğmesine bas ve dosyayı Belgeler gibi bir klasöre çıkar.
3. Windows: **start.bat** dosyasını aç. macOS ya da Linux: klasörde terminal aç ve `sh start.sh` yaz.

İlk açılışta bir kez internet gerekir; bir paket, klasörün içindeki `.venv` klasörüne kurulur. Sonra bağlantı olmadan çalışır. Tarayıcın kendiliğinden açılır. Durdurmak için siyah pencereyi kapat.

Elle yapmak istersen: `pip install -r requirements.txt`, ardından `python server.py`.

Güvenle denemek için:

1. **Müşteriler** sayfasını aç. Bir ad ve şifre belirle.
2. **Denemek için 3 uydurma müşteri ekle** düğmesine bas.
3. **Güvenlik** sayfasını aç, bir hırsızın dosyada ne göreceğine bak.
4. Kendi arıza kayıtlarını eklemeden önce **Kayıtlar** sayfasında **Uydurma kayıtları sil** düğmesine bas.

## Nedeni bul

**Belirtiden başla.** Aracın ne yaptığını seç. Olası nedenleri, her birinin fiziksel sebebini ve ilk kontrolü görürsün.

**Aracı oku.** Küçük bir OBD cihazı hızı, motor devrini, sıcaklığı ve arıza kodlarını verir.

**Titremeyi ölç.** 100 km/sa hızda teker saniyede yaklaşık 14 kez döner. Kabindeki telefon da saniyede 14 titreme hissediyorsa önce tekere bak.

**Hesabı yap.** Teker hızı, fren ısısı, balanssızlık, rulman ömrü, cıvata ön yükü ve yay gerilmesi.

## Müşteri defterini tut

![Uydurma bir müşteri: solda iletişim bilgileri, sağda servis gelişleri](images/customers.png)

**Müşteri bilgisi istemesinin nedeni, servisin bunlar olmadan iş açamamasıdır.** Ad, telefon, plaka, kilometre ve talep zorunludur. E-posta isteğe bağlıdır. Kimlik numarası, banka ya da sağlık bilgisi hiç istenmez.

- Herkesi ad, telefon ya da plaka ile bul.
- Her aracı bekliyor, işlemde, hazır ya da teslim edildi diye işaretle.
- Her çalışana kendi şifresini ver. Danışman ekler ve düzeltir. Silme, indirme ve kullanıcı işlemlerini yalnızca yönetici yapar.

**Kayıtlar** sayfası ayrıdır. Hangi arızaların sık görüldüğünü ve araçların neden beklediğini gösterir; ad, telefon ya da plaka içermez.

## Bilgiler nasıl korunuyor?

| Bu olursa | Ne yapıyoruz? | Dayanak |
|---|---|---|
| Biri dosyayı çalarsa | Adlar, telefonlar, e-postalar, plakalar ve talepler kilitlidir. Şifre olmadan okunamaz | AES-256-GCM, NIST SP 800-38D |
| Biri şifreyi tahmin etmeye çalışırsa | Her deneme bilerek yavaşlatılır. Beş yanlış denemeden sonra beş dakika beklenir | scrypt, OWASP |
| Biri ekranı açık bırakırsa | 15 dakika kullanılmazsa oturum kapanır | KVKK 12, GDPR 32 |
| Bir çalışan gereğinden fazlasına bakarsa | Kimin hangi kaydı açtığı yazılır | KVKK 12, GDPR 32 |
| Bilgi sonsuza kadar saklanırsa | 24 aydır gelmeyen müşteriler silinmek üzere işaretlenir | KVKK 7, GDPR 5 |
| Müşteri kendi bilgisini isterse | Yönetici tek düğmeyle indirir ya da siler. İndirilen dosya kilitli değildir | KVKK 11, GDPR 15 ve 17 |
| Müşterinin haberi yoksa | Aydınlatma metni verilmeden hiçbir şey kaydedilmez | KVKK 10, GDPR 13 |

KVKK Türkiye'nin, GDPR Avrupa'nın veri koruma kanunudur. Sayılar madde numaralarıdır.

Kilitli olmayanlar: tarihler, kilometre, araç tipi, geliş durumu ve giriş yapan çalışanların adları.

### Gerçek müşterilerle kullanmadan önce

Yukarıdaki kurallara uyar, ama bu **bir belge ya da onay değildir**.

1. Şirketinden ve veri koruma sorumlusundan onay al. Kayıtların ne kadar saklanacağına onlarla karar ver.
2. Şifreyi güvenli bir yere yaz. **Bütün şifreler kaybolursa kayıtları kimse açamaz.**
3. Disk şifrelemesini aç (Windows'ta BitLocker).
4. `customers.db` dosyasının bir kopyasını güvenli bir yerde sakla. Kopya da kilitlidir, ama sildiğin müşteri eski kopyalarda kalır.
5. Yalnızca tek bilgisayarda kullan. Ağa ya da internete açma.
6. Klasörü yalnızca senin okuyabildiğin bir yerde tut. Ortak bilgisayarda kendi Windows, macOS ya da Linux hesabını kullan.
7. Şifreyi yalnızca güvendiğin kişilere ver. Şifresi olan herkes dosyanın tamamını başka araçlarla açabilir; "Danışman" sınırı yalnızca uygulamanın içinde geçerlidir. Çıkarılan bir kullanıcının eski şifresi, dosyanın eski kopyalarını hâlâ açar.

Devamı [SECURITY.md](SECURITY.md) dosyasında (İngilizce).

## İçinde ne var?

Müşteri defteri bir SQL veritabanıdır (SQLite). Tabloları [customers.sql](customers.sql) dosyasında:

```
CUSTOMER ──< VEHICLE ──< VISIT        USER        LOG
kim          hangi araç  ne, ne       kim giriş   kim ne
                         zaman        yapabilir   yaptı
```

Bir müşterinin birden fazla aracı, her aracın birden fazla gelişi olabilir. Arıza kayıtları ayrı bir dosyada, `records.db` içinde durur.

**Web sürümü:** `docs` klasörünü herhangi bir HTTPS sunucusuna koy. GitHub'da: projeyi fork'la, sonra Settings, Pages, `main` dalı, `/docs` klasörü. Rehber, canlı ve hesap sayfaları vardır. Müşteri defteri yoktur ve hiçbir şey saklamaz.

## Kendine göre değiştir

- **Arızalar ve nedenler:** `docs/guide.json` dosyasını düzenle. Türkçe metinler `docs/tr.json` içinde. Alanları [CONTRIBUTING.md](CONTRIBUTING.md) açıklıyor (İngilizce).
- **Arıza kodları:** `docs/codes.json` dosyasını düzenle.
- **Oturum süresi, bekleme süresi, kayıtların saklanma süresi:** `customers.py` ve `server.py` dosyalarının ilk satırları. `KEEP_MONTHS` ikisinde de var. Güvenlik sayfasında 5 deneme, 15 dakika ve 24 ay yazar, o metni de değiştir.
- **Renkler:** `docs/style.css` içindeki `:root` satırı.
- **Alttaki iletişim adresi:** `docs/index.html` dosyasının son satırları. Kendi kopyanı yayımlarsan değiştir.

## Bir şey ters giderse

| Gördüğün | Ne yapmalı? |
|---|---|
| OpenServiceBay needs Python 3.9 or newer | Python'u kur, "Add python.exe to PATH" kutusunu işaretle, start.bat dosyasını yeniden aç |
| Unzip the whole folder first | start.bat dosyasını ZIP'in içinden açtın. Önce ZIP'i çıkar, sonra yeni klasörden aç |
| Port 8765 cannot be used | Büyük olasılıkla zaten açık: http://127.0.0.1:8765 adresine git. Değilse `start.bat 8770` ya da `sh start.sh 8770` çalıştır |
| Could not install the package | İnternet bağlantısını kontrol et ve yeniden başlat. Şirket ağı engelliyor olabilir |
| Müşteri bilgilerini kilitlemek için bir ek paket gerekiyor | `pip install -r requirements.txt` çalıştır ya da start.bat kullan |
| OpenServiceBay cevap vermiyor | Siyah pencere kapanmış. Yeniden başlat |
| Çok fazla yanlış deneme | 5 dakika bekle |
| Kayıtlardan biri bozulmuş | OpenServiceBay'i durdur ve sakladığın `customers.db` kopyasını geri koy |
| An option removed from the guide is still used by old records | Seçeneği `docs/guide.json` dosyasına geri ekle ya da `records.db` dosyasını başka yere taşı |
| Hareket sensörü yok | Web sürümünü telefonda aç |
| Araç cevap vermedi | Kontağı aç. Sonra 115200 gibi başka bir hız dene |
| Şifre unutuldu | Başka bir yönetici seni çıkarıp yeniden ekleyebilir. Bütün şifreler kaybolduysa kayıtlar kilitli kalır |

## Maliyet

OpenServiceBay ücretsizdir; hesap ya da abonelik istemez. Satın alman gerekebilecek tek şey bir OBD cihazıdır.

## OBD cihazı

ELM327 uyumlu bir cihaz gerekir.

| Kullandığın | OBD cihazı | Tarayıcı |
|---|---|---|
| Android | Bluetooth LE | Chrome |
| Bilgisayar | USB, klasik Bluetooth (COM) ya da Bluetooth LE | Chrome, Edge |
| iPhone | Desteklenmiyor | Titreşim ölçmek için hızı elle gir |

Yalnızca okuma komutları gönderilir. Kod silemez, ayar değiştiremez, şasi numarasını okuyamaz. Ucuz ELM327 kopyaları farklı davranabilir.

**Güvenlik:** Sürücü ekrana bakmamalı, ölçümü yolcu yapmalı. Sonuçlar teşhis değildir. Fren ya da direksiyon sorununda, yola çıkmadan önce bir servise danış.

## Sınırlar

- Telefon sensörleri genelde saniyede yaklaşık 60 örnek verir, bu yüzden 25 Hz üstündeki titreşim görünmez.
- Daha hızlı titreşim yanlış bir frekansta görünebilir. Farklı bir hızda tekrar ölç.
- Aynı frekansa birden fazla parça uyabilir.
- Canlı uyarı eşikleri geneldir, her araca uymayabilir.
- Rehber koşula göre sıralanır. Olasılık tahmini değildir.
- Arama her kaydı açar, bu yüzden çok büyük bir müşteri defteri yavaşlar. Yalnızca birkaç uydurma müşteriyle denendi.
- `start.sh`, gerçek bir Mac ya da Linux bilgisayarda değil, Python yerine geçen bir deneme dosyasıyla sınandı.

## Testler

```
python -m unittest
node --test test/core.test.mjs
```

Müşteri testleri, kaydedilen dosyada okunabilir ad, telefon ya da plaka olmadığını kontrol eder. Rulman, yay ve cıvata hesapları *Shigley's Mechanical Engineering Design* (9. baskı) içindeki çözümlü örneklerle karşılaştırılır.

## Katkı

Kod bilmen gerekmez: Issues altındaki "Suggest a fault" formunu kullan. Türkçe yazabilirsin. Bkz. [CONTRIBUTING.md](CONTRIBUTING.md).

## İletişim

- E-posta: [batuhanodabasoglu@gmail.com](mailto:batuhanodabasoglu@gmail.com)
- Web: [batuhanodabasoglu.com](https://batuhanodabasoglu.com)

## Lisans

MIT. Fraunces ve Josefin Sans yazı tiplerinin kendi [açık lisansları](docs/fonts) var.
