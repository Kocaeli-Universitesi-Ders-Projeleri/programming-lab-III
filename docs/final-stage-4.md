# Final — Aşama 4: Ek-17 tekli ve toplu Excel üretimi

10 Aralık 2026. Yalnızca 4. aşama uygulandı; OCR/HTR geliştirmelerine ve sonraki aşamalara geçilmedi.

## Değiştirilen dosyalar

Önceki aşamaların değişiklikleri korunmuştur. Bu aşama 17 dosya içerir.

| Dosya | İşlem |
|---|---|
| apps/server/src/services/ek17Workbook.ts | Gerçek şablon hash'i, hücre haritası, tarih/metin güvenliği, 17 satır kapasitesi, bölüm/yıl gruplama ve ZIP paketleme. |
| apps/server/src/services/ek17Eligibility.ts | Salt okunur snapshot transaction içinde tamamlanma, sürüm, güncel FINAL raporu, kaynak karşılaştırması ve yeniden iş kuralı kontrolü. |
| apps/server/src/services/ek17Storage.ts | Ayrı ve özel çıktı dizininde rastgele isimle, mevcut dosyaya yazmadan XLSX/ZIP saklama. |
| apps/server/src/routes/ek17.ts | Mevcut oturum/rol/CSRF/rate limit zincirinde admin üretim ve indirme endpoint'i. |
| apps/server/src/app.ts | Ek-17 route bağlantısı. |
| apps/server/package.json | Zaten kurulu JSZip 3.10.2 doğrudan bağımlılık olarak kaydedildi; paket sürümleri yükseltilmedi. |
| package-lock.json | Yalnız backend doğrudan bağımlılık kaydı; yeni paket/sürüm çözümü eklenmedi. |
| apps/client/src/pages/Ek17Export.tsx | Seçilen başvurular için doğrulanmış ad/soyad ayrımı, toplu üretim ve gerçek dosya indirme paneli. |
| apps/client/src/pages/ApplicationViews.tsx | Tamamlanan admin listesinde checkbox seçimi; detayda tekli üretim; Yenile ile eski seçimleri temizleme. |
| apps/server/tests/ek17-workbook.test.ts | 6 test: gerçek şablon, hücreler/tarihler, korunmuş OOXML, toplu kapasite, ret koşulları ve formül benzeri metin güvenliği. |
| apps/server/tests/ek17-eligibility.test.ts | 8 test: salt okunur uygunluk, durum/sürüm, eski rapor, eksik veri, karşılaştırma ve FINAL zorunluluğu. |
| apps/server/tests/ek17-http.test.ts | 8 test: oturum/rol, geçersiz/tekrarlanan seçim, snapshot ve indirme, uygunsuz kayıt ve saklama hatası. |
| apps/server/tests/ek17-storage.test.ts | 2 test: bağımsız geçici dizinde ayrı dosyalar, eski dosyayı koruma ve geçersiz çıktı reddi. |
| apps/client/src/pages/Ek17Export.test.tsx | 3 test: tahminsiz ad ayrımı, sürüm taşıma, hata ve başarılı dosya indirme. |
| apps/client/src/pages/Ek17Selection.test.tsx | 1 test: tamamlanan listeye gerçek seçim bağlantısı ve Yenile ile temizleme. |
| docs/ek17-field-mapping.md | Gerçek iki sayfanın alan haritası ve bilinmeyen alanların davranışı. |
| docs/final-stage-4.md | Aşama teslim raporu. |

## Üretim ve güvenlik

Tekli üretim tamamlanmış başvuru detayından, toplu üretim adminin Tamamlanan belgeler listesinden yapılır. Seçim sayfalar arasında korunur; Yenile seçimi temizler. En fazla 100 başvuru seçilir. Her öğrenci için adminin girdiği ad ve soyadın birleşimi doğrulanmış tam adla aynı olmalıdır; otomatik ad/soyad tahmini yapılmaz.

POST /api/v1/admin/ek17 gövdesi applications dizisi içerir. Her öğe id, version, givenName, familyName alanlarına sahiptir. Yalnız admin erişebilir; kullanıcı tarafından Excel alan değerleri, durum veya dosya yolu seçilemez.

Üretim için tüm seçilen kayıtlar silinmemiş ve COMPLETED olmalı; seçilen sürüm güncel olmalı, kayıtlı rapor güncel FINAL politikasında onaya hazır olmalı, kaynak karşılaştırması güncel ve otomatik eşleşmiş veya gerekçeli komisyon incelemesiyle kabul edilmiş olmalı, mevcut doğrulama motoru tekrar çalıştığında manuel kontroller dahil geçmelidir. Sunum/test onayı Ek-17 kontrolünü atlayamaz.

Bir başvuru uygun değilse tüm istek reddedilir; sessizce atlama veya kısmi çıktı yoktur. Kaynak veriler salt okunur MongoDB snapshot transaction içinde okunur. Başvuru durumları, profiller, karşılaştırmalar veya raporlar değiştirilmez. Üretim tamamlandığında dosya sayısı ve başvuru kimlikleriyle audit olayı yazılır; öğrenci verileri hata/audit metinlerine eklenmez.

Tek dosyada bölüm ve öğretim yılı aynı olur; en fazla 17 öğrenci yazılır. Daha fazla öğrenci veya farklı bölüm/yıllar varsa ayrı Excel dosyaları ZIP içinde indirilir. Kaynak şablonun 17 satır sınırı ve boş ikinci sayfası korunur.

Çıktı varsayılan olarak storage/documents/ek17-exports altında benzersiz bir dosyaya kaydedilir. PRIVATE_STORAGE_DIR tanımlıysa onun altındaki ek17-exports kullanılır. Dosya adları rastgele oluşturulur, wx ile mevcut dosyaya yazılmaz; dizinin sembolik bağ ve gerçek yol kontrolleri yapılır. Çıktı web public klasörüne konmaz; HTTP cevabı Cache-Control:no-store ile yetkili üretim isteğinde dosyayı verir.

Alanların tam kaynağı ve boş bırakılan bilgiler: [Ek-17 alan haritası](ek17-field-mapping.md).

## Test sonuçları

- Backend build (shared dahil): geçti.
- İstemci TypeScript noEmit: geçti.
- İstemci üretim derlemesi (Vite dahil): geçti. Bağımlılık içindeki Zod yorumlarına ilişkin iki engelleyici olmayan Rollup uyarısı var; uygulama kodunda hata yok.
- İzole genel backend regresyonu: **170 PASS, 1 SKIP, 0 FAIL; 31 test dosyası.**
- İstemci genel regresyonu, tek worker: **38/38 PASS; 19 test dosyası.**
- Bu aşama 24 backend ve 4 istemci testi ekledi.
- İlk çalışma kitabı testinde ExcelJS'te bulunmayan actualCellCount kullanımı düzeltildi. İstemcide ad/soyad varsayılan nesnesinin tekrarlanan anahtar TypeScript hatası düzeltildi.
- Paralel backend/build ile çalışan ilk istemci regresyonunda mevcut App.test.tsx admin lazy yükleme testi bekleme süresini aştı; diğer 36 test geçti. Ürün akışı veya test zaman aşımı değiştirilmeden tek worker ile tüm istemci tekrar çalıştırıldı ve 38 test geçti.
- Dosya saklama testleri yalnız kendilerine ait geçici dizinde çalıştı; son test bağımsızlığı düzeltmesi sonrasında 2/2 yeniden geçti.
- Skip, Windows sembolik bağlantı iznine bağlı mevcut testtir.

Çalıştırılan komutlar:
- npm run build -w @kou/server
- npm run build -w @kou/client
- node node_modules/typescript/bin/tsc --noEmit -p apps/client/tsconfig.json
- LIVE_AUTH_TEST=0 ortamında npm run test -w @kou/server -- --exclude '**/*.live.test.ts'
- npm run test -w @kou/client -- --maxWorkers=1

Gerçek şablondan üretilen dosyalar ExcelJS ile yeniden okundu. Başlıklar, Türkçe ad/adres, kimlik, sağlık statüsü, gerçek tarih değerleri, gün sayısı, 17 satır sınırı ve ZIP içeriği doğrulandı. Değişmeyen bütün OOXML parçaları byte içerikleriyle karşılaştırıldı; Sayfa2, çizim ve printerSettings aynıdır. İlk sayfada eşlenmeyen hücre ve yapıların aynı kaldığı denetlendi.

## Bilinen sınırlar ve kalan kabul kontrolleri

- Sayfa2 boştur; doldurulacak alan yoktur. Öğrenci numarası sütunu yoktur; uydurulmadı.
- Devam etmediği günler/puantaj ve düzenleyen/imza bilgileri için doğrulanmış kaynak yoktur; boş korunur. Bu alanlar dolu veya imzalıymış gibi gösterilmez.
- Ad/soyad ayrımı admin tarafından doğrulanmalıdır. Mevcut modelde yeni ilişki veya isim alanları açılmadı.
- Özgün dar sütun/sabit satır yüksekliği korunur. Uzun isim/adres ve uyruk bilgisinin Excel baskı önizlemesinde okunurluğu manuel kontrol gerektirir; görsel baskı kabulü yapılmadı.
- Eski tamamlanmış kayıtların güncel FINAL raporu yoksa üretim engellenir. Otomatik toplu güncelleme yapılmaz; mevcut gerekçeli komisyon düzenleme/yeniden doğrulama akışı kullanılmalıdır.
- Snapshot/session/model HTTP testleri taklittir; gerçek Atlas üzerinde üretim transaction'ı çalıştırılmadı. Canlı kabul ayrıca yapılmalıdır.
- Gerçek endpoint isteği audit kaydı oluşturur; bu geliştirmede canlı endpoint çağrılmadı.
- Çıktılar için özel depolamada yazma izni ve kalıcı disk gerekir. Vercel/serverless dosya sistemi ve uzun toplu işlem süreleri için dağıtımın kalıcı depolama ihtiyacı sürer; dağıtım değiştirilmedi. Başarısız saklama sahte indirme başarısı üretmez.
- Çıktılarda kişisel veri vardır; otomatik silme veya saklama süresi uygulanmadı. Yedekleme/erişim/saklama kurumun özel depolama politikasıyla yönetilmelidir.
- Geçerli çıktı, transaction anındaki kaynakların belgesidir; sonradan yapılan komisyon düzenlemesini otomatik güncellemez.

Gerçek .env ve Atlas kayıtları değiştirilmedi. Seed, migration, silme, toplu güncelleme yapılmadı. Orijinal Ek-16 ve Ek-17 dosyalarının hash'leri önceki aşamayla aynı:
- Ek-16: 0B74FB0940586A564418C76805E58B09CD8574E1774D775A1BE527A0202004D6
- Ek-17: 9644E5F9FE58C7E59927B5A47AC155EE71423500FA05DAFE365297EB6AAE1ED1

5. aşama OCR/HTR geliştirmelerine geçmek için kullanıcı onayı beklenir.
