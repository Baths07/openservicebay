# Servis Hafızası

Araçtaki belirtiyi mekanik nedenine bağlayan açık kaynak rehber. OBD cihazından canlı okur, telefonla titreşim ölçer, ikisini karşılaştırır. **Müşteri verisi tutmaz.**

*Links car symptoms to likely mechanical causes. Reads live OBD-II data, measures vibration with a phone, and compares the two. Stores no customer data. The interface is in Turkish and English.*

![Demo](gorsel/demo.gif)

> Görüntüdeki araç gerçek değil, içindeki simülatör. Bu proje henüz gerçek araçta ve gerçek OBD cihazıyla denenmedi. Rehberi bir teknisyen de henüz gözden geçirmedi.

## Neler yapar?

| Bölüm | Ne işe yarar? |
|---|---|
| **Rehber** | Belirti ya da arıza kodu seç, önce neye bakılacağını fiziksel nedeniyle gör |
| **Canlı** | Hız, devir, su sıcaklığı, gerilim ve arıza kodlarını oku. Titreşimi ölç, hangi dönen parçaya uyduğunu gör |
| **Hesap** | Teker frekansı, fren ısısı, balanssızlık, rulman ömrü, cıvata ön yükü, yay gerilmesi |
| **Özet** | Yalnızca yerel sürümde: en sık nedenler, bekleme ve süreler |

**Örnek:** araç 100 km/sa gidiyorsa teker saniyede 13,8 tur atar. Telefon da 13,8 Hz ölçerse önce teker, disk ve balansa bakılır.

## Çalıştırma

**Kayıt tutan yerel sürüm** (Python 3.9+, ek paket yok):

```
python sunucu.py
```

**Yalnızca web sürümü:** `docs` klasörünü bir HTTPS sunucusunda yayınla. GitHub Pages için Settings → Pages → `main` / `docs`. Kayıt tutmaz, hiçbir yere veri göndermez. Telefonda sensör ve Bluetooth için HTTPS gerekir.

## OBD cihazı

ELM327 uyumlu bir adaptör gerekir.

| Cihazın | Adaptör | Tarayıcı |
|---|---|---|
| Android | Bluetooth LE | Chrome |
| Bilgisayar | USB, klasik Bluetooth (COM) ya da Bluetooth LE | Chrome, Edge |
| iPhone | Desteklenmez | Titreşim ölçümü için hızı elle gir |

Yalnızca okuma komutları gönderilir. Kod silme, parça test etme ve şasi numarası okuma komutları kodda engellidir ve testle korunur. Ucuz ELM327 kopyaları farklı davranabilir.

**Güvenlik:** sürücü ekrana bakmamalı, ölçümü yolcu yapmalı. Sonuç teşhis değildir. Fren ve direksiyon şikayetinde aracı kullanmadan servise danışın.

## Sınırlar

- Telefon sensörleri genelde saniyede yaklaşık 60 ölçüm verir, bu yüzden 25 Hz üstü görülmez.
- Daha hızlı titreşimler yanlış frekansta görünebilir. Farklı bir hızda tekrar ölç.
- Aynı frekansa birden fazla parça uyabilir.
- Canlı uyarı eşikleri geneldir, aracın kendi değeri farklı olabilir.
- Rehberdeki sıra koşula göredir, olasılık hesabı değildir.

## Gizlilik tasarımı

- Kayıtta serbest yazı alanı yoktur. Listede olmayan değeri hem sunucu hem veritabanı reddeder.
- Ad, telefon, plaka, şasi, iş emri numarası, çalışan adı ve müşteri cümlesi sorulmaz.
- Tarih yerine ay, kilometre yerine aralık, model yerine araç tipi tutulur.
- 5'ten küçük gruplar gösterilmez, sayılar 5'e yuvarlanır. 24 aydan eski kayıtlar açılışta silinir.
- OBD ve titreşim verisi kaydedilmez.

Bu önlemler riski azaltır ama tek başına KVKK uygunluğu sağlamaz. Veritabanına doğrudan erişen biri, başka kayıtlarla birleştirerek bir aracı tahmin edebilir. Gerçek kullanımdan önce KVKK sorumlusunun onayı, erişim yetkisi ve disk şifrelemesi gerekir. Yerel sürümde kullanıcı girişi yoktur; internete açmayın.

## Test

```
python -m unittest
node --test test/cekirdek.test.mjs
```

Rulman, yay ve cıvata hesapları *Shigley's Mechanical Engineering Design* (9. baskı) içindeki çözümlü örneklerle doğrulanır.

## Katkı

Kod bilmen gerekmez: "Issues → New issue → Arıza öner" formunu doldur. Ayrıntı: [CONTRIBUTING.md](CONTRIBUTING.md)

## Lisans

MIT
