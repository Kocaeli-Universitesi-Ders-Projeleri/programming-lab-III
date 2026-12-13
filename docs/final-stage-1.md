# Final — Aşama 1: Gerçek Ek-16 alan haritası

10 Aralık 2026. Yalnızca onaylanan 1. aşama uygulanmıştır. FINAL politika, Google gönderimi, Ek-17 üretimi ve OCR/HTR aşamalarına geçilmemiştir.

## Değişiklikler

- `realEk16Mapping.ts`: gerçek kök `ek-16.docx` içindeki üç veri tablosunu etiket/satır/sütun imzasıyla tanır. Yalnız tablo numarasına güvenmez. Eksik veya yinelenen imzada mevcut genel etiket okuyucusu kullanılır; gerçek şablon olarak işaretlenmez.
- `fieldMapping.ts`: tanınan şablonu mevcut alan sözleşmesine dönüştürür. Alan adları, veritabanı modeli ve frontend sözleşmesi değişmedi. Okuyucu sürümü 1.1.0, gerçek şablon haritası `kou-ek16-table-map-v1`; diğer belgelerde `label-map-unverified-v1` korunur.
- `extractors.ts`: Word content-control kutucuklarında XML'deki açık checked durumunu görünür işarete dönüştürür. Görseldeki/el yazısındaki işaretleri tanıdığı iddia edilmez.
- `real-ek16-mapping.test.ts`: gerçek şablonun yalnız bellek içinde doldurulmuş sentetik kopyalarıyla 13 test eklendi.
- `docs/ek16-field-mapping.md`: güncel tablo/hücre eşleştirmesi eklendi; eski aşama bilgisi tarihsel olarak korundu.

## Alan haritası

Hücre konumları DOCX'in mantıksal grid sütunlarıdır. Birleşik hücre genişlikleri ve kaynak metadata'sı korunur.

| Tablo | Kaynak | Hedef |
|---|---|---|
| Öğrenci | R1C2: kimlik / açık uyruk | identityNumber, nationality |
| Öğrenci | R1C4: bölüm | department |
| Öğrenci | R2C2 / R2C4 | name / previousInternshipDays |
| Öğrenci | R3C2 / R3C4 | birthDate / academicYear |
| Öğrenci | R4C2 | studentNumber |
| Öğrenci | R4C4: birleşik iletişim hücresi | email, phone |
| Öğrenci | R5C2 / R5C4 | address / healthStatus |
| İşletme | R1C2 / R1C4 | companyName / abroad |
| İşletme | R2C2 / R2C4 | serviceArea / startDate |
| İşletme | R3C2 / R3C4 | companyPhone / endDate |
| İşletme | R4C2 / R4C4 | fax / declaredDays |
| İşletme | R5C2 | companyEmail |
| İşletme | R6C2 / R6C4 | website / employeeCount |
| İşletme | R7C2 / R7C4 | engineerCount / paid |
| İşletme | R8C2 | companyAddress |
| Yetkili | R1C2 / R2C2 / R3C2 / R4C2 | employerName / employerTitle / employerEmail / employerPhone |

Birleşik kimlik hücresindeki numara ve açık uyruk ayrı okunur. Yalnız numara yazıldığında uyruk varsayılmaz. İletişim hücresindeki e-posta ve telefon ayrı çıkarılır; birden çok farklı e-posta belirsizdir. Öğrenci, işletme ve yetkili telefonları birbirini ezmez.

Sağlık statüsünde açık 1–6 rakamı veya tek işaretli seçenek okunur. Boş kutular seçim değildir; birden fazla işaretli seçenek `AMBIGUOUS` olur. E/H alanlarında açık E/H, Evet/Hayır veya yazıyla işaretlenmiş seçenekler desteklenir. Her iki seçeneğin işaretlenmesi belirsizdir.

## Korunan sınırlar

- `templateVerified:false` korunur. Yapı eşleştirmesinin tanınması otomatik komisyon onayı değildir; gerçek doldurulmuş kurum belgesiyle son kabul hâlâ gerekir.
- Öğrenci/danışman onay tablosu isim/iletişim kaynağı olarak kullanılmaz. İmza/kaşe manuel inceleme gerektirir.
- Hafta sonu E/H bilgisi hangi haftalık çalışma günlerinin seçildiğini kanıtlamaz. `workingDays` tahmin edilmez. Şablonda bulunmayan yarıyıl ve mühendis bölüm bilgileri üretilmez.
- Yeni gerçek tablo eşlemesi DOCX'e özeldir. PDF ve eski DOC genel okuyucuları geriye uyumlu kalır; aynı koordinatları kanıtladıkları iddia edilmez.
- Görüntü OCR/HTR, görsel kutucuk algılama ve sayısal güven skorları 5. aşamanın kapsamıdır.
- Mevcut başvurular yeniden yazılmadı veya topluca analiz edilmedi. Yeni okuma sonuçları mevcut belge/hash/sürüm kayıt akışına gider.
- `.env`, MongoDB Atlas verileri, frontend tasarımı, veritabanı modelleri, bağımlılıklar ve `config/validation.json` değiştirilmedi.

## Doğrulama

- `npm.cmd run build -w @kou/server`: shared + server derlemesi geçti.
- `npm.cmd run test -w @kou/server -- tests/real-ek16-mapping.test.ts`: 13/13 geçti; gerçek DOCX yapısı, güvenlik ve worker akışı dahil.
- `LIVE_AUTH_TEST=0 npm.cmd run test -w @kou/server -- --exclude '**/*.live.test.ts'`: 100 geçti, 1 atlandı, 0 hata. Atlanan mevcut sembolik bağlantı testi Windows iznine bağlı.
- İlk genel istemci koşusunda 29 geçti, 1 yükleme zaman aşımı oldu. İlgili App.test.tsx tek başına 4/4 geçti. `npm.cmd run test -w @kou/client -- --maxWorkers=2` tekrarında 30/30 test geçti; frontend kodu veya test beklentileri değiştirilmedi.
- Server ve client `tsc --noEmit` kontrolleri geçti.
- Canlı Atlas testleri çalıştırılmadı; seed/migration veya gerçek kayıt değişikliği yapılmadı.

Orijinal şablonların SHA-256 değerleri:
- Ek-16: `0B74FB0940586A564418C76805E58B09CD8574E1774D775A1BE527A0202004D6`
- Ek-17: `9644E5F9FE58C7E59927B5A47AC155EE71423500FA05DAFE365297EB6AAE1ED1`

Şablonlar değiştirilmedi. Testler şablonun bellek içi kopyalarını üretir ve dosya hash'lerinin korunmasını ayrıca denetler.

Sonraki aşama FINAL politika geçişidir; kullanıcı onayı beklenmektedir.
