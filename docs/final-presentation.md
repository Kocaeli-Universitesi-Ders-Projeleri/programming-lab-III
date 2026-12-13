# Final sunumu — konuşmacı notları

10 Aralık 2026. Hedef süre 8–10 dakika. HTML çevrimdışı açılır; ok tuşlarıyla ilerleyin. Notlar düğmesi konuşmacı açıklamasını açar. PDF/Yazdır tüm slaytları basar.

## 1. STAJ EVRAK DOĞRULAMA VE YÖNETİM SİSTEMİ

Kontrollü final geliştirmeleri

Açılış: çalışma mevcut React/Express/MongoDB mimarisini koruyarak yedi aşamada ilerledi. Test başarısını üretim kabulü gibi sunmayın.

## 2. Problem ve yaklaşım

Tek beyana dayanarak onay yok

A/B/C ayrımını anlatın. CSV aktarımı hesap/parola üretmez. Eksik referans veya OCR kaynağı MATCH olarak kapatılamaz.

## 3. Mevcut mimari korunuyor

Ayrı sorumluluklar, ortak sözleşme

Yeni framework veya veritabanı taşınmadı. OCR ve gönderim işi ayrı görevlerdir. Referanslar uygulama ilişkisidir; MongoDB foreign-key constraint yoktur.

## 4. Ek-16 gerçek alan haritası

Tablo bağlamı ve kaynak bilgisi

docs/demo/ek16-synthetic.docx ayrı bir doldurulmuş kopyadır. Orijinal şablon hash ile korunmuştur. Gerçek kurum görsel kabulü henüz yapılmadı.

## 5. FINAL onay kapısı

Güncel kaynak + kural + insan kontrolü

Kimlik checksum, tarih/gün, adres/profil/mühendis koşulları aktiftir. academicPeriods bilinmediği için kurum dönemi tahmin edilmez.

## 6. Yerel OCR ve kalite

Okuma, kesin doğrulama değildir

Gerçek motor sentetik PNG ve taranmış PDF ile test edildi. Puan bir doğruluk yüzdesi garantisi değildir. Kaynak metin ve koordinatları korunur.

## 7. Google Forms

Belge ve gönderim durumu bağımsız

Gerçek gönderim yapılmadıysa gönderildi demeyin. Kurum servisi kurulu değilse BLOCKED doğru sonuçtur. Aynı requestId ile tekrar korumasını izole testlerle anlatarak gösterin.

## 8. Ek-17 Excel üretimi

Gerçek şablonun ayrı kopyaları

Ek-17 orijinaline yazılmaz. docs/demo/ek17-synthetic.xlsx bir pozitif şablon örneğidir; imzasız sentetik başvuruyu onaylanmış gibi sunmayın. Baskı kabulü ayrı gerekir.

## 9. Admin filtreleri ve raporlar

Kaynak veriden gerçek sayım

Bu slayttaki veriler ürün davranışıdır, gerçek Atlas öğrenci sayısı gösterilmez. Raporlar yeniden OCR/onay çalıştırmadan kayıtlı politika raporlarını sınıflandırır.

## 10. Doğrulama kanıtı

Tekrarlanabilir izole kontrol

Tek skip Windows symlink iznidir. Secret taraması anahtarları veya değerleri dışa aktarmaz; Git geçmişi taraması iddia edilmez. Smoke gerçek TLS sertifika kabulü değildir.

## 11. Demo planı

Uygun yerde engellenmeyi de göster

Canlı demo ayrı DB ve hesaplarla planlanmalıdır; bu teslim gerçek ortama veri yazmadı. Hazır JSON ile form uyumunu kontrol edin. İmzasız örneği gerçek imzalı saymayın.

## 12. Son kabul sınırları

Kod ve test hazır; kurum kabulü ayrı

Kapanış: yedi aşamalı geliştirme ve yerel kanıtlar tamamlandı. Açık kabul listesi şeffaftır. Sorular için final-demo.md ve aşama raporlarını kullanın.

Yerel test kanıtı: [JSON](audit-evidence/final-stage-7.json). Canlı kabul: [demo rehberi](final-demo.md).
