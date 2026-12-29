# Katkı

## Kod bilmeden

"Arıza öner" formunu doldur. **Plaka, şasi, müşteri adı, müşteri cümlesi, fotoğraf ya da şirket belgesi paylaşma.**

## Rehbere doğrudan eklemek

1. `docs/mekanik.json` içinde doğru sistemi ve belirtiyi bul.
2. Şu alanları doldur: `ad`, `neden` (fizik, 1-2 kısa cümle), `kontrol` (ölçülebilir), `formul` (yoksa boş), `kaynak`, `kosul`.
3. İngilizcesini `docs/en.json` dosyasına ekle.
4. Testleri çalıştır: `python -m unittest` ve `node --test test/cekirdek.test.mjs`

## Kurallar

- OBD tarafı yalnızca okur. Araca yazan, kod silen ya da şasi okuyan katkı kabul edilmez.
- Kayıtlara serbest yazı alanı eklenmez.
- Üreticiye ait kapalı belgelerden kopya yapılmaz.
