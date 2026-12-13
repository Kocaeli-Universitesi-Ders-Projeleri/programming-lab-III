# Final — Aşama 6: Admin filtreleri ve raporlama

10 Aralık 2026. Yalnızca 6. aşama uygulandı. 7. aşama genel kabul/final sunum hazırlığına geçilmedi.

## Değiştirilen dosyalar

Önceki aşamaların değişiklikleri korunmuştur. Bu aşamanın 19 dosyası:

| Dosya | İşlem |
|---|---|
| apps/server/src/services/adminApplicationFilters.ts | Ortak admin sorgu şeması; ad/no/bölüm/yıl/tarih/durum filtreleri ve Google Forms durumu için salt okunur lookup. |
| apps/server/src/services/adminReportSummary.ts | Kayıtlı raporlardan uygulama başına eksik/hatalı sayımı, değerlendirilmemiş kayıtlar ve yıl/durum dağılımı. |
| apps/server/src/services/applicationListSummaries.ts | Sayfadaki başvurular için iki toplu sorguyla güvenli Google Forms/OCR özeti; eski kaynak sürümünü ayırma. |
| apps/server/src/routes/adminReports.ts | Yetkili, salt okunur ve kaynak sınırları olan rapor endpoint'i. |
| apps/server/src/routes/applications.ts | Genişletilmiş admin filtreleri; mevcut öğrenci sahipliği ve COMPLETED sabit filtresi korunur; admin özetleri eklenir. |
| apps/server/src/middleware/requestValidation.ts | Yeni filtrelere izin verme, gerçek tarih/yıl ve ters aralık kontrolü; öğrenci sorguları dar kalır. |
| apps/server/src/app.ts | Mevcut güvenlik zincirine rapor route bağlantısı. |
| apps/client/src/pages/AdminApplicationFilters.tsx | Mevcut panel stilinde ortak admin filtre formu ve doğru gönderim durumu etiketleri. |
| apps/client/src/pages/AdminReports.tsx | Filtrelenmiş sayımlar, rapor kalitesi ve öğretim yılı/durum dağılımı tablosu; yükleme/hata durumları. |
| apps/client/src/pages/ApplicationViews.tsx | Admin listesinde yeni filtreler, öğretim yılı ve Google Forms/OCR sütunları; Ek-17 seçim akışı korunur. |
| apps/client/src/pages/DashboardCards.tsx | Mevcut genel kart/grafikleri koruyarak ayrı filtreli rapor panelini ekleme. |
| apps/server/tests/admin-filters.test.ts | 10 test: sorgu biçimi, tarih aralıkları, kaçışlı arama ve gönderim kaydı yokluğu. |
| apps/server/tests/admin-report-summary.test.ts | 4 test: doğru sayım/örtüşme, manuel bekleme, eski rapor ve boş veri. |
| apps/server/tests/admin-reports-http.test.ts | 8 test: rol, filtre, salt okunur hesap, cursor kapanışı, hata ve büyük rapor reddi. |
| apps/server/tests/application-list-summaries.test.ts | 2 test: mevcut belge/sürüm, güvenli özet ve kayıtsız gönderim. |
| apps/server/tests/admin-application-list-http.test.ts | 3 test: öğrenci sahipliği, tamamlanan liste filtresi, boş ID kümesi ve Ek-17 ad/sürüm sözleşmesi. |
| apps/client/src/pages/AdminReports.test.tsx | 3 test: gerçek API değerlerinin gösterimi, filtre uygulama/temizleme ve hata halinde sahte sıfır göstermeme. |
| apps/client/src/pages/AdminApplicationList.test.tsx | 2 test: liste filtreleri/özetleri ve öğrenci görünümünün korunması. |
| docs/final-stage-6.md | Aşama teslim raporu, kullanım ve bilinen sınırlar. |

## Kullanım ve korunan davranış

Admin başvuru yönetimi ve Tamamlanan belgeler listelerinde mevcut genel arama, bölüm, başlangıç tarihi ve durum filtreleri korunur. Ayrı öğrenci adı, öğrenci numarası, öğretim yılı ve bitiş tarihi aralığı eklendi. Tarih sınırları dahildir; öğretim yılı ardışık YYYY-YYYY biçimindedir. Filtrele uygulanmadan taslak alanlar liste sorgusunu değiştirmez; sayfa 1'e dönülür.

Tamamlanan belgeler endpoint'i, istek status:INVALID gibi çelişen bir değer taşısa bile yalnız COMPLETED döndürür. Öğrenci listesi yalnız oturum sahibini getirir ve admin filtrelerini kabul etmez. Ek-17 için gereken ad/sürüm alanları, çoklu seçim ve Yenile ile seçim temizleme korunur.

Google Forms filtresi gerçek gönderim kaydının durumunu kullanır. NOT_CREATED, PENDING, SENDING, SUCCESS, FAILED ve BLOCKED ayrıdır. Kayıtsız eski başvuru bekleyen veya başarılı gönderim sayılmaz. Kaynak sürümü değişmişse listede ayrıca belirtilir; eski SUCCESS tarihsel gönderim durumudur ve yeni kaynak gönderilmiş anlamına gelmez. Görüntüleme/filtreleme gerçek gönderim veya retry tetiklemez.

OCR sütunu mevcut Document ID ve sürümüne bağlı kaydın durumunu ve düşük güvenli alan sayısını gösterir. Ham belge metni, çıkarım kaynakları, kimlik verisi, gönderim payload'ı veya token liste özetine eklenmez. İmza/kaşe veya OCR'nin kesin onayı iddia edilmez; ayrıntılar mevcut detay ekranındadır.

Dashboard'daki önceki genel istatistikler/grafik korunur. Yeni Başvuru raporları bölümü kendi filtrelerine sahiptir; üst genel kartları değiştirmez. Raporu yenile uygulanan filtreyi yeniden okur. Öğretim yılı/durum tablosu gerçek kayıtlardan oluşur; yılı olmayan kayıt Belirtilmemiş, bilinmeyen durum UNKNOWN olarak ayrılır.

## API ve sayım tanımları

Mevcut oturum/rol/rate limit/CSRF altyapısı korunur. GET /api/v1/admin/reports/applications yalnız admin erişimlidir; sayfa parametresi almaz. Admin liste ve rapor filtreleri:

| Parametre | Anlam |
|---|---|
| q | Mevcut genel ad, öğrenci no, e-posta ve başvuru no araması |
| name / studentNumber | Başvuruda kayıtlı ad veya öğrenci numarası için ayrı arama |
| department / academicYear | Bölüm ve gerçek öğretim yılı |
| startFrom / startTo | Staj başlangıç tarihi alt/üst sınırı |
| endFrom / endTo | Staj bitiş tarihi alt/üst sınırı |
| status | Mevcut başvuru durumu |
| googleFormStatus | Gerçek gönderim kaydı durumu; NOT_CREATED kayıtsız başvurudur |
| page | Yalnız liste için mevcut sayfalama |

Kullanıcı aramaları regex operatörleri olarak çalıştırılmaz; özel karakterler kaçırılır. Veri silinmiş kayıtlar tüm rapor/listelerden dışlanır. Liste sayfası 10 kayıt kalır; OCR/gönderim özeti iki toplu sorguyla gelir. Google Forms durum filtresinde $lookup ve sayfalama/sayım için $facet kullanılır; boş eşleşme boş ID kümesi olarak kalır, bütün başvurulara genişlemez. Kaynaklar: [MongoDB lookup](https://www.mongodb.com/docs/manual/reference/operator/aggregation/lookup/), [MongoDB facet](https://www.mongodb.com/docs/manual/reference/operator/aggregation/facet/).

Rapor ölçümleri:
- total: filtreye uyan, silinmemiş başvuru sayısı.
- completed: bu kümede COMPLETED olanlar.
- awaitingReview: UPLOADED veya UNDER_REVIEW olanlar.
- assessed: aktif politika, motor sürümü, engineComplete ve ayar hash'i güncel, sonuçları bulunan kayıtlı raporlar.
- unassessed: raporu eksik/eski/sonuçsuz kayıtlar; temiz veya hatasız kabul edilmez.
- missing: assessed içinde en az bir geçersiz, blocking:true, severity:error ve kind:missing sonucu bulunan başvurular.
- invalid: aynı koşullarla kind:invalid veya mismatch sonucu bulunan başvurular.
- byAcademicYearAndStatus: tüm eşleşen başvuruların kendi öğretim yılı ve durumu ile gerçek dağılımı.

Bir başvuru bir kategoride bir kez sayılır; birden çok eksik kural sayıyı şişirmez. Eksik ve hatalı kategorileri örtüşebilir, toplamları total olmak zorunda değildir. İmza/kaşe gibi kind:pending koşulları eksik belge sayılmaz; uyarılar ve blocking:false sonuçlar bu iki sayıya katılmaz.

Bu sayılar kayıtlı iş kuralı raporunun alan sorunlarını gösterir; fiziksel dosyanın bulunmadığını, OCR doğruluğunu veya yeni bir onayı kanıtlamaz. Rapor endpoint'i yeniden OCR, karşılaştırma veya doğrulama çalıştırmaz.

Rapor 100 kayıtlık cursor gruplarıyla ve grup başına toplu ValidationReport sorgusuyla okunur. 50.000 başvuru ve süre sınırında istek açıkça reddedilir; sessiz kesme veya kısmi sayım dönmez. Cursor başarıda ve hatada kapatılır. Cevaplar Cache-Control:no-store taşır. Kaynak kayıtlarına, raporlara, duruma veya audit'e yazılmaz.

## Test sonuçları

- Backend build (shared dahil): geçti.
- Genel izole backend: **214 PASS, 1 SKIP, 0 FAIL; 39 dosya**, maxWorkers=2.
- İstemci genel regresyonu: **46/46 PASS; 21 dosya**, maxWorkers=1.
- İstemci TypeScript ve Vite üretim derlemesi: geçti.
- Bu aşamada 27 backend ve 5 istemci testi eklendi.
- Ek-16 gerçek harita, FINAL politika, Google Forms, Ek-17 ve gerçek yerel OCR testleri genel regresyona dahil edildi.
- İlk derlemede Mongoose'un nullable sonuç alanları rapor tipine uyarlanarak düzeltildi.
- Tek skip mevcut Windows sembolik bağlantı izni testidir.
- Vite, Zod içindeki yorumlar için önceki iki engelleyici olmayan Rollup uyarısını vermeye devam ediyor.
- git diff --check geçti; yalnız mevcut satır sonu dönüşümü uyarıları var.

Komutlar:
- npm run build -w @kou/server
- LIVE_AUTH_TEST=0 ortamında npm run test -w @kou/server -- --exclude '**/*.live.test.ts' --maxWorkers=2
- npm run test -w @kou/client -- --maxWorkers=1
- node node_modules/typescript/bin/tsc --noEmit -p apps/client/tsconfig.json
- npm run build -w @kou/client

HTTP/model/cursor verileri izole taklitlerle test edildi. Gerçek Atlas üzerinde lookup/facet/cursor kabul veya yük testi çalıştırılmadı. Gerçek-motor OCR testleri yalnız sentetik veriler kullandı.

## Bilinen sınırlar

- Rapor kayıtlı politika raporunu sınıflandırır; öğrenci profili veya belge değişimini yeniden iş kurallarıyla hesaplayan bir onay kontrolü değildir. Onay ve Ek-17'nin mevcut sıkı kontrolleri korunur.
- Eski/raporsuz kayıtlar ayrı unassessed sayılır; gerçek veriye backfill veya toplu doğrulama yapılmaz.
- Liste ve raporlar salt okunur canlı sorgulardır; tüm sorgular tek transaction snapshot'ı değildir. Eşzamanlı işlemlerde ekranlar arasında geçici toplam farkı olabilir; Yenile ile tekrar okunur.
- Mevcut genel aramada hesap/profil takma eşleşmeleri 500'er kayıtla sınırlıdır; başvurunun kendi ad/no alanları ayrıca doğrudan aranır.
- Mevcut regex arama davranışı korunur; yeni arama indeksi veya Atlas migration oluşturulmadı. Büyük veride gerçek sorgu planı ve performans kabulü ayrıca gerekir.
- 50.000 kayıt, sorgu süreleri veya dağıtım sınırı aşılırsa filtreler daraltılmalıdır. Hatalı istek başarılı/boş rapor gibi gösterilmez.
- Google Forms SUCCESS geçmiş makbuzlu iş durumudur; sonradan kaynak değişmişse ayrıca uyarılır. Eksik servis kurulumu bu aşamada tamamlandı diye gösterilmez.
- OCR listesi yalnız özet durumdur; gerçek tarama/el yazısı kabulü ve manuel imza/kaşe incelemesi önceki aşamadaki sınırlarla devam eder.

Yeni bağımlılık, model veya veritabanı ilişkisi eklenmedi. .env ve Atlas verileri değiştirilmedi; gerçek başvuru/sorgu/gönderim çalıştırılmadı. Seed, migration, silme veya toplu güncelleme yapılmadı. Şablonlar aynı hash'lerle korundu:
- Ek-16: 0B74FB0940586A564418C76805E58B09CD8574E1774D775A1BE527A0202004D6
- Ek-17: 9644E5F9FE58C7E59927B5A47AC155EE71423500FA05DAFE365297EB6AAE1ED1

7. aşama genel test, regresyon kontrolü ve final sunum hazırlığı için kullanıcı onayı beklenir.
