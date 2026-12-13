# Final — Aşama 3: Google Forms entegrasyonu

10 Aralık 2026. Yalnızca 3. aşamanın kodu ve izole kontrolleri tamamlandı. Canlı servis yapılandırılmadı; gerçek Google Form gönderimi henüz doğrulanmadı. 4. aşamaya geçilmedi.

## Değiştirilen dosyalar

Önceki aşamaların değişiklikleri korunmuştur. Aşağıdaki liste yalnız bu aşamanın dosyalarıdır.

| Dosya | İşlem |
|---|---|
| .env.example | Boş, isteğe bağlı bridge URL/token ayarları; gerçek .env değiştirilmedi. |
| apps/server/src/config/env.ts | Yalnız kurum Apps Script HTTPS endpoint'ini kabul eden ortam ayarları. |
| apps/server/src/models/application.ts | Başvuruya isteğe bağlı googleFormUrl; mevcut ilişkilere dokunulmadı. |
| apps/server/src/models/GoogleFormSubmission.ts | Başvuru başına tekil, kalıcı gönderim işi; kaynak anlık görüntüsü, lease, deneme ve makbuz. |
| apps/server/src/services/googleFormBridge.ts | Gerçek kurum servisi çağrısı; zaman aşımı, güvenli Google yönlendirmesi ve eşleşen makbuz kontrolü. |
| apps/server/src/services/googleFormQueue.ts | Transaction içinde tekil iş oluşturma, bağımsız worker, yeniden deneme ve güvenli audit. |
| apps/server/src/routes/googleForms.ts | Sahip/admin okuma, öğrenci başvuru URL kaydı ve gerekçeli admin yeniden deneme endpoint'leri. |
| apps/server/src/routes/applications.ts | Yeni başvuruda profil URL'si anlık kopyası; COMPLETED transaction'ında outbox işi. |
| apps/server/src/app.ts | Mevcut güvenlik zincirinde yeni route'ları bağlama. |
| apps/server/src/index.ts | Worker başlatma ve kapanışta durdurma. |
| apps/client/src/pages/ApplicationGoogleForm.tsx | Mevcut panel stilinde başvuru URL'si ve bağımsız gerçek gönderim durumu; gerekçeli admin tekrar isteği. |
| apps/client/src/pages/ApplicationViews.tsx | Başvuru detayına gönderim paneli. |
| apps/client/src/pages/GoogleFormCard.tsx | Profil URL'sinin yeni başvurulara kopyalandığını ve servis gerekliliğini açıklayan doğru metin. |
| integrations/google-forms/Code.gs | Kurum hesabı için gerçek FormApp submit/getId adaptörü; kilit ve teknik kimlikle tekrar koruması. |
| integrations/google-forms/README.md | Kurum kurulumu, gerçek soru eşleştirme, API, çalışma koşulları ve canlı kabul adımları. |
| apps/server/tests/google-form-bridge.test.ts | 9 test: servis yokluğu, gerçek makbuz sözleşmesi, hatalar ve güvenli yönlendirme. |
| apps/server/tests/google-form-queue.test.ts | 6 test: transaction/session, atomik iş alma, başarı, hata, sürüm ve tekrar yönetimi. |
| apps/server/tests/google-form-http.test.ts | 9 test: sahiplik sorgusu, roller, URL kilidi, gerekçeli admin tekrar ve yinelenen gönderim engeli. |
| apps/server/tests/google-form-script.test.ts | 6 test: sentetik Apps Script ortamında submit, makbuz kurtarma, tekrar koruması ve alan hataları. |
| apps/server/tests/google-form-completion.test.ts | 2 test: COMPLETED ile aynı transaction'da iş oluşturma ve tekrarlanan tamamlama reddi. |
| apps/client/src/pages/ApplicationGoogleForm.test.tsx | 4 test: sahte başarı yok, geçmiş kayıt, makbuzlu durum ve gerekçeli yeniden deneme. |
| docs/final-stage-3.md | Aşama teslim raporu. |

## Davranış

Öğrencinin profilindeki varsayılan adres yeni başvuruya kopyalanır. Öğrenci başvuru detayında bu başvuruya özel adresi tamamlanmadan değiştirebilir. Mevcut tamamlanmış başvurular veya diğer profil adresleri topluca güncellenmez.

FINAL doğrulaması ve mevcut iş akışı geçerliyse COMPLETED geçişinde aynı transaction içinde PENDING gönderim işi yazılır. Worker bu işi ayrı işler. Gerçek Google yanıt kimliği ve eşleşen requestId olmadan SUCCESS olmaz. Yalnız URL kontrolü veya HTTP 200 başarı sayılmaz. Google Forms hata verdiğinde başvuru COMPLETED kalır; ayrı gönderim hatası gösterilir.

Kurum servisi yapılandırılmamışsa arayüz bunu açıkça söyler ve iş BLOCKED olur. İşler kalıcıdır; aynı başvuru için yeni işler açılmaz. Başarılı iş yeniden başlatılmaz. Admin başarısız/engellenmiş iş için gerekçeli tekrar isteyebilir; bu, gönderimin başarılı olduğu anlamına gelmez. Kaynak değişmişse eski veri otomatik yeniden gönderilmez. Admin hedef adresi düzelttiğinde işin gerçek hedefi ayrıca gösterilir.

Desteklenen yöntem ve kurulum: [Kurum Google Forms servisi](../integrations/google-forms/README.md). Gerçek kurum Form'u görülmeden soru kimliği, seçenek değeri veya alan eşlemesi uydurulmadı.

## Test sonuçları

- Backend build, shared dahil: geçti.
- İstemci TypeScript --noEmit: geçti.
- İzole backend genel regresyonu: **146 PASS, 1 SKIP, 0 FAIL; 27 test dosyası.**
- İstemci genel regresyonu: **34/34 PASS; 17 test dosyası**, maxWorkers=2.
- Bu aşamada 32 backend ve 4 istemci testi eklendi.
- Backend komutu: LIVE_AUTH_TEST=0 ile npm run test -w @kou/server -- --exclude '**/*.live.test.ts'.
- İstemci komutu: npm run test -w @kou/client -- --maxWorkers=2.
- Skip, Windows sembolik bağlantı iznine bağlı mevcut testtir.
- HTTP/session/model, fetch ve Apps Script servisleri taklit edildi; Atlas'a bağlanılmadı ve Google'a gerçek yanıt gönderilmedi. Transaction/kilit davranışı canlı ortamda ayrıca kabul testi gerektirir.

## Bilinen eksikler ve canlı kabul sınırı

Gerçek Form kimliği, soru haritası, teknik başvuru kimliği sorusu ve kurum yetkileri henüz sağlanıp yapılandırılmadı. Apps Script yayınlanmadı ve gerçek gönderim doğrulanmadı. Bu aşama canlı entegrasyonun çalıştığı iddiasını taşımaz.

Worker sürekli çalışan Node sürecine ihtiyaç duyar. Mevcut Vercel/serverless dağıtımında arka plan zamanlayıcısının devam edeceği garanti edilmez; kalıcı worker veya güvenli zamanlanmış tetikleyici ayrıca kurulmalıdır. Vercel yapılandırması değiştirilmedi.

Dosya yükleme/grid gibi desteklenmeyen sorular veya eşlenmemiş zorunlu alanlar gönderimi durdurur. Bu sürüm belge dosyasını Google'a yüklemez; açıkça eşlenen başvuru alanlarını gönderir. Gerçek seçeneklere dönüştürme gerektiren alanlar için kurumun açık eşlemesi gerekir. Apps Script kota, kilit, saklama ve büyük yanıt listesi sınırları runbook'ta açıklanmıştır.

Gerçek .env, Atlas verileri ve orijinal şablonlar değiştirilmedi. Silme, seed, migration, toplu güncelleme veya geçmiş başvuruları toplu gönderme yapılmadı. Ek-16 ve Ek-17 SHA256 değerleri önceki aşamayla aynı doğrulandı:
- Ek-16: 0B74FB0940586A564418C76805E58B09CD8574E1774D775A1BE527A0202004D6
- Ek-17: 9644E5F9FE58C7E59927B5A47AC155EE71423500FA05DAFE365297EB6AAE1ED1

Sonraki aşama Ek-17 tekli ve toplu Excel üretimidir. Başlamadan önce kullanıcı onayı beklenir.
