# Final — Aşama 5: OCR/HTR geliştirmeleri

10 Aralık 2026. Yalnızca 5. aşama geliştirildi; 6. aşama admin filtreleri/raporlama ve 7. aşama final sunuma geçilmedi.

## Değiştirilen dosyalar

Önceki aşamalar korunmuştur. Bu aşamanın 22 dosyası:

| Dosya | İşlem |
|---|---|
| apps/server/package.json | Yerel Tesseract.js ve Türkçe/İngilizce model paketleri; mevcut canvas sürümünü doğrudan bağımlılık yapma. |
| package-lock.json | OCR için gerekli bağımlılık kayıtları; mevcut uygulama kütüphanelerini topluca güncelleme yok. |
| packages/shared/src/extraction.ts | İsteğe bağlı güven/manuel inceleme metadata'sı, OCR_LINE ve LOW_CONFIDENCE; ortak aktarım güven kontrolü. |
| apps/server/src/models/DocumentExtraction.ts | Aynı isteğe bağlı alanların kalıcı saklanması; eski kayıtlar uyumlu. |
| apps/server/src/services/extraction/localOcr.ts | Gerçek yerel OCR, Sharp ön işleme, Türkçe/İngilizce yerel modeller, TSV kaynak/puan çıkarımı ve motor temizliği. |
| apps/server/src/services/extraction/quality.ts | Alan eşikleri ve dört görsel kontrol için kesin manuel inceleme durumu. |
| apps/server/src/services/extraction/extractors.ts | Görüntü okuyucusuna gerçek OCR; metinsiz PDF sayfalarına sınırlı yerel OCR; DOCX/DOC/native PDF akışını koruma. |
| apps/server/src/services/extraction/fieldMapping.ts | OCR kaynak/puanını koruma; kimlik, tarih, iletişim ve sayı biçimlerini denetleme; tahminle karakter düzeltmeme. |
| apps/server/src/services/inspection.ts | OCR işlemi için çıkarım süresini 60 saniyeye alma; diğer incelemeler 30 saniye, mevcut heap/admission sınırları korunur. |
| apps/server/src/services/DocumentComparisonService.ts | Düşük/eksik/geçersiz güvenli OCR alanı kesin eşleşme sayılamaz; manuel inceleme gerekir. |
| apps/server/src/services/comparisonReports.ts | Değişen kalite politikası için karşılaştırma motor sürümü 1.1.0; eski gerekçeler yeni fingerprint'e otomatik taşınmaz. |
| apps/server/src/routes/applications.ts | Önceki Ek-17 toplu seçim entegrasyonundaki eksik liste alanlarını giderme: version ve data.name yanıta eklenir. |
| apps/client/src/pages/ExtractionView.tsx | Okuma yöntemi, gerçek motor puanı, düşük güven ve açık manuel imza/kaşe/onay mesajları. |
| apps/client/src/pages/ApplicationForm.tsx | Güvenli alanları açık onayla aktarma; dosya değişiminde eski sonucun uygulanmasını engelleme; OCR isteği 90 saniye. |
| apps/client/src/pages/ExtractionView.test.tsx | OCR güven ve manuel inceleme arayüzü testi. |
| apps/client/src/pages/ApplicationForm.test.tsx | Düşük güvenli alanı aktarmama ve onay sırasında dosya değişimi testleri. |
| apps/server/tests/ocr-quality.test.ts | 12 test: eşikler, eksik/NaN güven, geçersiz alanlar, çelişki, karşılaştırma ve görsel kontroller. |
| apps/server/tests/ocr-engine.test.ts | 3 test: gerçek motorla sentetik PNG, karışık native/taranmış PDF, boş görüntü. |
| apps/server/tests/ocr-pdf-boundaries.test.ts | 2 test: üç sayfa OCR sınırı, hata bildirimi ve motor kapanışı. |
| docs/ek16-field-mapping.md | Güncel OCR davranışına referans; önceki aşama haritası tarihsel olarak korunur. |
| docs/ocr-guide.md | Çalışma/kalite politikası, yerel modeller, kaynak limitleri ve kalan kabul sınırları. |
| docs/final-stage-5.md | Aşama teslim raporu. |

## Sonuç ve korunan davranış

Görüntü ve metinsiz PDF artık gerçek OCR'den geçer. Modeller yerel bağımlılıklardan gelir; çalışma sırasında veri veya model için dış OCR servisine istek gönderilmez. Orijinal belge değiştirilmez. Native DOCX/DOC/PDF okuma korunur.

Düşük güvenli alanların ham değeri görülebilir, ancak otomatik forma yazılamaz ve kesin eşleşme kabul edilmez. İmza, kaşe ve onay alanlarının boşluğu OCR tarafından kesin doğrulanmaz; dört kontrol açıkça MANUAL_REVIEW_REQUIRED kalır. El yazısı için doğrulanmış HTR başarısı iddiası yoktur. Yüksek puan veya metin okunması başvuruyu otomatik onaylamaz; templateVerified:false ve mevcut gerekçeli komisyon akışı korunur.

Algoritma sürümü değiştiği için eski karşılaştırmalar güncel gibi gösterilmez. Gerçek kayıtlara toplu işlem yapılmadı. Gerekiyorsa kullanıcı mevcut karşılaştırma/komisyon düzenleme akışını çalıştırır. Eski OCR kayıtları otomatik yenilenmez.

Kontrolde önceki Ek-17 toplu üretim panelinin ihtiyaç duyduğu data.name ve version alanlarının liste API seçiminde eksik olduğu bulundu. Geriye uyumlu iki yanıt alanı eklenerek bu regresyon giderildi; yeni filtre veya raporlama yapılmadı.

## Test sonuçları

- Backend build (shared dahil): geçti.
- İzole genel backend: **187 PASS, 1 SKIP, 0 FAIL; 34 dosya**, maxWorkers=2.
- İstemci genel regresyonu: **41/41 PASS; 19 dosya**, maxWorkers=1.
- İstemci TypeScript ve üretim derlemesi: geçti. Zod içindeki yorumlara ilişkin iki mevcut, engelleyici olmayan Rollup uyarısı sürüyor.
- Bu aşamada 17 backend ve 3 istemci testi eklendi.
- Gerçek motor testleri model taklidi kullanmaz: sentetik görüntü ve taranmış PDF sayfası yerel Tesseract ile inspection worker içinde okundu. Belge/kişi verisi kullanılmadı.
- PDF sayfa sınırı/hata testi motor taklidi kullanır; bu testler kota ve kapanış davranışını izole eder.
- İlk gerçek motor testinde Tesseract 7'nin object-form dil verisini başlatma uyumsuzluğu bulundu; dil kodları + yerel model yollarına geçilerek 15/15 OCR motor/kalite testi geçti.
- İlk dosya değişimi testi okuma sırasında zaten kilitli olan dosya seçimini değiştirmeye çalışıyordu. Test gerçek mümkün sınır olan aktarım onayı beklerken dosya değişimini kapsayacak şekilde düzeltildi; eski OCR değeri uygulanmıyor.
- İstemci tip kontrolünün saptadığı nullable aktarım değeri açık null kontrolüyle düzeltildi.
- Skip mevcut Windows sembolik bağlantı izni testidir.

Komutlar:
- npm run build -w @kou/server
- LIVE_AUTH_TEST=0 ortamında npm run test -w @kou/server -- --exclude '**/*.live.test.ts' --maxWorkers=2
- npm run test -w @kou/client -- --maxWorkers=1
- node node_modules/typescript/bin/tsc --noEmit -p apps/client/tsconfig.json
- npm run build -w @kou/client

## Bilinen sınırlar

Gerçek doldurulmuş kurum taramaları ve el yazılı örnekler üzerinde görsel kabul yapılmadı. Türkçe alan eşlemesi, tarama kalitesi, silik yazı, eğik fotoğraf ve tablo satırlarının OCR'de birleştirilmesi manuel kontrol gerektirir. DOCX için doğrulanmış yapısal alan haritası OCR görüntüsünde varmış gibi kullanılmaz. OCR alanları güvenilir açık etiket/değer ilişkisi yoksa boş veya belirsiz kalır.

85/95 eşikleri istatistiksel doğruluk garantisi değildir. İmza/kaşe tespiti veya gerçeklik doğrulaması yapılmaz; özel HTR modeli kurulmadı. Kısmen metin katmanı olan tek sayfanın görüntü bölgelerine ek OCR uygulanmaz.

Bir belgede en fazla 3 metinsiz PDF sayfası OCR'ye alınır. Süre, piksel veya kaynak sınırı aşılırsa sonuç manuel inceleme bildirir; başarı uydurulmaz. JS heap sınırı WASM/native belleğin toplamı değildir. Serverless ortamda native modüller, model/WASM paketleri, worker ve süre/memory koşulları ayrıca kabul testi gerektirir.

Mevcut karşılaştırma sürümü değiştiği için eski tamamlanmış başvuruda Ek-17 üretimi yeniden inceleme gerektirebilir. Başvuru durumu sessizce değiştirilmez; mevcut gerekçeli komisyon düzenleme yolu kullanılır. Yeni bağımlılıklar için deployment npm kurulumunu yeniden yapmalıdır.

Gerçek Atlas işlemi, canlı kullanıcı başvurusu veya dış OCR gönderimi çalıştırılmadı. Gerçek .env ve bağlantı bilgileri değiştirilmedi. Migration, seed, silme veya toplu güncelleme yapılmadı. Orijinal şablon hash'leri korundu:
- Ek-16: 0B74FB0940586A564418C76805E58B09CD8574E1774D775A1BE527A0202004D6
- Ek-17: 9644E5F9FE58C7E59927B5A47AC155EE71423500FA05DAFE365297EB6AAE1ED1

6. aşama admin filtreleri ve raporlamaya geçmek için kullanıcı onayı beklenir.
