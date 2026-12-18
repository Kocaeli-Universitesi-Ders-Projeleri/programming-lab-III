# KOÜ Staj Evrak Doğrulama ve Yönetim Sistemi

Final geliştirmeleri 7 kontrollü aşamada tamamlandı. Yerel derleme, izole regresyon ve demo dosyaları doğrulanmıştır; canlı Google Forms, Atlas kabulü ve kurum belgelerinin görsel kabulü ayrı bekleyen işlerdir.

- [Final teslim raporu](docs/final-stage-7.md)
- [Çevrimdışı sunum](docs/final-presentation.html) · [PDF sunumu](docs/final-presentation.pdf) · [Konuşmacı notları](docs/final-presentation.md)
- [Demo ve kabul rehberi](docs/final-demo.md)
- [Güncel teknik mimari](docs/technical-deliverables.md)
- [Tekrarlanabilir test kanıtı](docs/audit-evidence/final-stage-7.json)

## Kurulum ve çalışma

Node.js 22.13+ ve npm kullanılır. Mevcut bağımlılıklar package-lock.json ile korunur:

```powershell
npm.cmd ci
# Yalnız yeni kurulumda, .env henüz yoksa:
Copy-Item .env.example .env
# MONGODB_URI ve en az 32 karakter JWT_SECRET değerlerini kendi ortamınızda girin.
npm.cmd run dev
```

Arayüz http://localhost:5173 adresindedir. API durumu http://localhost:4000/api/v1/health, veritabanı hazırlığı /api/v1/health/ready üzerinden izlenir.

### Sentetik başvuruyu tamamlama

Sunucunun ortam değişkenlerinde `ALLOW_TEST_APPROVALS=true` ayarını etkinleştirin. Production sunumunda da bu ayarı hosting sağlayıcısının backend ortam değişkenlerine ekleyin ve sunucuyu yeniden dağıtın. Admin panelinden başvuruyu açın. **İncelemeyi başlat** düğmesini kullanıp bir test gerekçesi girin ve **Test için onayla ve tamamla** düğmesine basın. Hatalı / Eksik durumundaki başvuruda test işlemi doğrudan kullanılabilir. Başvuru geçmişine onay ve tamamlama yazılır. Doğrulama bulguları raporda görünür. Sunum tamamlandığında `ALLOW_TEST_APPROVALS=false` ile test onayını kapatabilirsiniz.

**Tamamlanan belgeler** sayfasından test başvurusunu seçip Ek-17 indirebilirsiniz. Test dosyası `TEST` başlığıyla üretilir ve hesaplanmış staj günü bulunamadığında formdaki beyan edilen gün kullanılır. `ALLOW_TEST_APPROVALS=true` ayarı yeni test başvurularını Google Form gönderim kuyruğuna da alır. Önceden tamamlanmış test başvurularının gönderimi komisyon detay ekranından başlatılabilir. Render üzerinde Google Forms gönderimi için Apps Script köprü adresi ve token değerini backend ortamına ekleyin. Drive aktarımı için ayrıca `GOOGLE_FORM_INCLUDE_DOCUMENT=true` kullanın.

## Final özellikleri

| Alan | Davranış |
|---|---|
| Ek-16 | Gerçek DOCX tablo haritası, kaynak/sürüm ve belirsiz alan yönetimi; kurumun görsel kabulü bekler. |
| FINAL doğrulama | Normal onay güncel rapor, kaynak karşılaştırması ve manuel kontrolleri gerektirir. Onay başvuruyu otomatik tamamlar. |
| OCR / HTR | Yerel Türkçe ve İngilizce OCR, isteğe bağlı Google Cloud Vision el yazısı okuma ve tanınan alanlarda boşluk tespiti. |
| Google Forms | Normal başvuru tamamlandığında gönderim kuyruğa alınır. Başarıyı doğrulayan Google makbuzu gösterilir. |
| Ek-17 | Şablonu koruyan tekli/toplu üretim, 17 satır kapasitesi, bölüm/yıl gruplama; boş ikinci sayfa ve bilinmeyen alanlar korunur. |
| Admin | Ad/no/yıl/tarih/durum/gönderim filtreleri; gerçek kayıtlardan rapor, eski/eksik raporların ayrılması. |

Ayrıntılar: [1](docs/final-stage-1.md), [2](docs/final-stage-2.md), [3](docs/final-stage-3.md), [4](docs/final-stage-4.md), [5](docs/final-stage-5.md), [6](docs/final-stage-6.md). Eski stage/vize/security raporları tarihli kanıtlardır; güncel özellik kapsamı bu final belgeleridir.

## Güvenli final kontrolü

```powershell
node scripts/final-check.mjs
```

Bu komut canlı testleri dışlar, alt süreçlerde gerçek bağlantı/gönderim ortam değerlerini devre dışı bırakır, test dosyalarını ayrı geçici dizinde tutar. Shared/backend build, backend testleri, istemci test/tip/build, DB bağlantısız production smoke ve kaynak/build secret taramasını çalıştırır. .env dosyasını değiştirmez. Sonuç docs/audit-evidence/final-stage-7.json içine yazılır; hata varsa sonraki adımlar NOT_RUN kalır.

Standart npm run build ve npm run typecheck komutları korunur. Canlı testler veya Atlas denetim komutları final kontrolüne dahil değildir.

## Yapı ve işletim

apps/client: React/Vite; apps/server: Express/Mongoose/worker; packages/shared: ortak tip ve kurallar. MongoDB ilişkileri uygulama referanslarıdır; foreign-key constraint değildir. Güncellemeler mevcut transaction/sürüm kontrollerini kullanır.

[Google Forms kurulumu](integrations/google-forms/README.md), [OCR koşulları](docs/ocr-guide.md), [Ek-17 alan haritası](docs/ek17-field-mapping.md), [işletim](docs/production-readiness.md), [yedekleme](docs/backup-and-recovery.md).

Canlı kullanıma hazır olunduğu iddia edilmez: gerçek kurum Form eşlemesi/makbuz kabulü, Atlas/browser uçtan uca kabulü, kalıcı özel dosya alanı, sürekli gönderim worker'ı ve kurumun imza/kaşe/şablon kabulü gereklidir. Kurum takvimi sağlanmadığından academicPeriods boş kalır; tarih uydurulmaz.
