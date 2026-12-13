# Final — Aşama 2: FINAL doğrulama politikası

10 Aralık 2026. Yalnızca 2. aşama uygulanmıştır. Google Forms ve diğer sonraki aşamalara geçilmemiştir.

## Değişiklikler

| Dosya | İşlem |
|---|---|
| config/validation.json | FINAL ve validateTcChecksum:true etkinleştirildi. Kurum dönem tarihleri uydurulmadı. |
| apps/server/src/config/validation.ts | Politika yoksa çalışma zamanı varsayılanı FINAL. Politikayı belirtmeyen eski tip çağrıları uyumlu tutuldu. |
| apps/server/src/services/validationPolicy.ts | Politika/TC kontrolü/dönem ayarları için deterministik hash; rapor güncelliği ve VIZE'ye özel test onayı kontrolü. |
| apps/server/src/services/buildApplicationReport.ts | Yeni raporlara etkin ayar hash'i eklenir. |
| apps/server/src/models/application.ts | ValidationReport modeline isteğe bağlı validationConfigHash alanı eklenir. |
| packages/shared/src/validation.ts | Rapor sözleşmesine aynı isteğe bağlı alan eklendi. |
| apps/server/src/routes/applications.ts | Eski rapor onaya hazır gösterilmez; onay/tamamlama endpoint'i eski raporu reddeder. FINAL altında sunum/test bayrağı doğrulamayı atlayamaz. |
| apps/server/tests/final-policy.test.ts | 11 yeni politika, hash, eski rapor ve kural testi. |
| apps/server/tests/final-policy-http.test.ts | 3 yeni izole HTTP testi: eski rapor reddi, güncel rapor onayı ve raporun güvenli gösterimi. |

Frontend tasarımı veya kullanıcı akışı yeniden yazılmadı. Mevcut rapor ekranı politika ve eski rapor uyarısını zaten gösterir.

## Davranış

- VIZE'de yalnız uyarı olan tarih/gün hesabı, profil eşleştirme, adres ve mühendis gibi ileri hatalar FINAL'de onayı engeller.
- TC algoritmik kontrolü etkin. Dört manuel imza/kaşe/onay alanı kontrolü korunur; otomatik tespit iddiası yoktur.
- Politika, motor sürümü, engineComplete veya ayar hash'i uyuşmayan rapor bayattır. Hash alanı olmayan eski FINAL raporları da yeniden doğrulanmalıdır.
- Admin, tamamlanmamış başvuruda mevcut “Raporu yeniden doğrula” işlemini kullanır. Sonra güncel karşılaştırma, gerektiğinde gerekçeli inceleme ve manuel kontroller tamamlanır.
- Onay/tamamlama isteği verildiğinde güncel rapor zorunludur; ardından kaynak karşılaştırması ve gerçek iş kuralları yeniden denetlenir.
- ALLOW_TEST_APPROVALS değişkeni değiştirilmedi. Bayrak açık olsa dahi FINAL politikasında etkisizdir; eski VIZE davranışı korunur.
- Mevcut başvuruların durumları otomatik değiştirilmedi. Eski tamamlanmış başvurular tamamlanmış kalır. Raporları güncel değilse salt okunur görüntülemede bu belirtilir; yeniden inceleme gerekiyorsa mevcut gerekçeli admin düzenleme akışı kullanılır.
- Eski raporlar topluca güncellenmedi, migration veya seed çalıştırılmadı. Hash alanı yalnız yeni rapor yazımında oluşur.

## Kontroller

- Backend build (shared dahil): geçti.
- İzole genel backend: **114 PASS, 1 SKIP, 0 FAIL**; 22 test dosyası. Canlı Atlas dosyaları açıkça hariç tutuldu.
- İstemci: **30/30 PASS**, düşük paralellikte mevcut testler.
- İstemci tip kontrolünde ilk geçişte eski fixture'ın opsiyonel politika tipiyle uyumsuzluk bulundu; giriş tipi geriye uyumlu tutuldu ve yeniden kontrol edildi.
- Önceki 1. aşamanın gerçek Ek-16 testleri genel regresyona dahil edildi.
- Tek skip, Windows sembolik bağlantı iznine bağlı mevcut testtir.
- HTTP testleri izole model/session taklitleri kullanır; gerçek Atlas onay transaction'ı çalıştırılmadı.

## Sınırlar

academicPeriods hâlâ boş; gerçek kurum takvimi sağlanmadığı için dönem aralığı kontrolü açık uyarıdır. Gün sayısı yalnız desteklenen tatil takvimi yıllarında kesin hesaplanır. Gerçek belge çıkarımı için önceki aşamanın manuel kabul sınırları sürer.

.env, Atlas bağlantı bilgileri, gerçek DB kayıtları ve orijinal Ek-16/Ek-17 şablonları değiştirilmedi. Veritabanına bağlanma, silme, toplu güncelleme veya veri dönüşümü yapılmadı.

Sonraki aşama Google Forms entegrasyonudur; kullanıcı onayı beklenmektedir.
