# Kuruma ait Google Forms gönderim servisi

Bu servis bir kurumun düzenleme yetkisine sahip olduğu **tek bir gerçek Form** içindir. Öğrencinin yazdığı herhangi bir internet adresine POST yapılmaz. Backend yalnızca yapılandırılmış Apps Script adresine istek gönderir; script yalnız izin listesindeki Form URL'lerini kabul eder.

Google Apps Script FormResponse.submit() gerçek yanıt oluşturur; getId() gönderilmiş yanıtın kimliğini verir. Bu kimlik ve eşleşen requestId alınmadan backend SUCCESS yazmaz. Kaynak: [Google FormResponse](https://developers.google.com/apps-script/reference/forms/form-response). ContentService sonucunun script.googleusercontent.com'a yönlenmesi desteklenir; yönlendirmede gizli token tekrar gönderilmez. Kaynak: [Google Content Service](https://developers.google.com/apps-script/guides/content).

## Kurum yöneticisinin hazırlayacağı bilgiler

Gerçek Form kimliği, soru kimlikleri ve seçenek değerleri sağlanmadığı için örnek kimlikler gerçekmiş gibi eklenmedi. Kurulum otomatik yapılmadı ve gerçek gönderim denenmedi.

1. Kurum Form'unu düzenleyebilen hesapla bir Apps Script projesi açın ve Code.gs dosyasını ekleyin.
2. Formda teknik başvuru kimliğini tutacak bir **metin sorusu** belirleyin. Script bu soruya başvuru ObjectId'sini yazar; aynı başvurunun yeniden gönderilmesini önlemek için bu alan gereklidir. Mevcut sorulara rastgele anlam atamayın.
3. Script Properties bölümüne aşağıdaki değerleri girin. Token'ı kod deposuna yazmayın.

| Özellik | Gerçek değer |
|---|---|
| BRIDGE_TOKEN | Backend ile aynı, rastgele, en az 32 karakter gizli token |
| FORM_ID | Kurumun düzenleme yetkisi bulunan gerçek Google Form kimliği |
| FORM_URLS_JSON | Aynı Form'a ait kabul edilen tam URL'lerin JSON dizisi; kısaltılmış ve uzun URL ayrı ayrı açıkça tanımlanır |
| REQUEST_ID_ITEM_ID | Teknik başvuru kimliği metin sorusunun gerçek sayısal kimliği |
| FIELD_MAP_JSON | Gerçek soru kimliğini uygulama verisi alanına eşleyen JSON nesnesi |

### Ek-17 ve öğrenci iletişim sütunları

FIELD_MAP_JSON anahtarlarına ilgili Google Form sorusunun sayısal kimliğini, değerlerine aşağıdaki eşlemeleri yazın. Teknik başvuru kimliğinin eşlemesi REQUEST_ID_ITEM_ID ayarında tutulur.

| Soru başlığı | FIELD_MAP_JSON değeri |
|---|---|
| Adı | `"data.givenName"` |
| Soyadı | `"data.familyName"` |
| T.C. No / Uyruğu | `"data.identityAndNationality"` |
| Doğum Tarihi | `"data.birthDate"` |
| Sağlık Yardım Statüsü | `"data.healthStatus"` |
| Staj Başlangıç Tarihi | `"data.startDate"` |
| Staj Bitiş Tarihi | `"data.endDate"` |
| Staj Yaptığı Gün Sayısı | `"data.calculatedDays"` |
| Devam Etmediği Günler | `{"path":"data.absenceDays","optional":true}` |
| Yurtdışı Stajı mı? (E/H) | `{"path":"data.abroad","trueValue":"E","falseValue":"H"}` |
| İşletme Adı-Adresi | `"data.companyNameAndAddress"` |
| Öğrenci Numarası | `"data.studentNumber"` |
| Öğrenci İletişim Numarası | `"data.phone"` |
| Öğrenci E-posta Adresi | `"data.email"` |

Ad ve soyadı komisyon, Google Form adresi bulunan başvurunun normal onayında doğrular. Mevcut Form'da tek bir **Adı Soyadı** sorusu varsa `"data.name"` kullanın. Yeniden kuyruğa alınabilen eski başvurularda ayrımı admin gönderim kartından girebilir. Bölüm ve öğretim yılına ait sorular varsa `"data.department"` ve `"data.academicYear"` kullanın.

Öğrenci numarası, telefon ve e-posta için kısa yanıt soruları kullanın. Telefon ile öğrenci numarası metin olarak aktarılır. Birleşik işletme ve kimlik/uyruk alanlarına çok satırlı yanıt için paragraf sorusu ekleyin. Uygulamada devam kaydı bulunmadığı için **Devam Etmediği Günler** sorusunu Google Form’da isteğe bağlı açın. Ek-17 sıra numarası, düzenleyen bilgileri ve imza belgenin düzenine aittir.

Metin, paragraf, çoktan seçmeli, açılır liste, onay kutusu ve tarih soruları desteklenir. Tarih alanı YYYY-MM-DD, onay kutusu değeri dizi olmalıdır. Boş kaynak değeri, eşlenmemiş zorunlu soru veya desteklenmeyen soru türü gönderimi engeller. Uygulamadaki workingDays sayıları Form seçenekleri ile otomatik aynı kabul edilmez; dönüştürme gerekiyorsa açık eşleme ayrıca geliştirilmelidir. Grid ve sınav/puan soruları desteklenmez.

### Ek-16 belgesinin Drive üzerinden gönderimi

Google Forms'un dosya yükleme sorusuna Apps Script ile doğrudan dosya yanıtı oluşturmak mümkün değildir. İsteğe bağlı belge aktarımı, SHA-256 doğrulaması yapılmış orijinal Ek-16 dosyasını kurumun Drive klasörüne yükler ve Form'daki ayrı metin sorusuna dosya bağlantısını yazar.

1. `prepareBridgeMapping` çalıştırılarak teknik başvuru kimliği oluşturulabilir ve soru kimlikleri listelenebilir. `FIELD_MAP_JSON` değerini gerçek sorulara göre doldurun.
2. Güncel `Code.gs` içinde `prepareBridgeDocumentUpload` fonksiyonunu editörden çalıştırın. Drive iznini onaylayın. Fonksiyon özel bir klasör oluşturur veya mevcut `DRIVE_FOLDER_ID` klasörünü kullanır, Ek-16 belge bağlantısı metin sorusunu oluşturur ve ilgili kimlikleri Script Properties'e ekler.
3. Formdaki önceki dosya yükleme sorusunu isteğe bağlı bırakın. Tek bir dosya yükleme sorusu varsa hazırlık fonksiyonu kimliğini `DOCUMENT_FILE_UPLOAD_ITEM_ID` olarak kaydeder. Birden fazla soru varsa aktarılacak sorunun kimliğini açıkça seçin.
4. Güncel kodu mevcut web uygulamasında yeni sürüm olarak dağıtın. Backend ortamında `GOOGLE_FORM_INCLUDE_DOCUMENT=true` ayarını açın ve sunucuyu yeniden başlatın.

Belge aktarımı açıkken backend önce köprünün yeni protokolü desteklediğini kontrol eder. Dosya içeriği mevcut özel depolama alanından okunur ve kayıtlı özetle doğrulanır. Drive'da aynı başvuru ve dosya için tek dosya kullanılır. Google Form makbuzu ve Drive dosya kimliği doğrulanmadan başarılı gönderim kaydedilmez. Hazırlık fonksiyonu klasörün veya dosyanın paylaşım ayarlarını herkese açık hale getirmez.

4. Script'i kurum hesabı olarak çalışacak web uygulaması şeklinde yayınlayın. Backend sunucusunun Google oturumu bulunmadığından erişim politikası bu sunucudan isteğe izin vermelidir; kurum politikası bunu yasaklıyorsa bu yöntem kullanılamaz. Script Form erişim izinlerini kurum yöneticisi onaylamalıdır.
5. Backend ortamına GOOGLE_FORM_BRIDGE_URL olarak HTTPS script.google.com/macros/s/.../exec adresini ve GOOGLE_FORM_BRIDGE_TOKEN değerini ekleyin. Gerçek .env bu çalışma sırasında değiştirilmedi. Yeni ortam değerleri için backend yeniden başlatılmalıdır.
6. Önce **ayrı test Form'u ve sentetik verilerle** gerçek gönderim, Google yanıt listesinde makbuz eşleşmesi, tekrar gönderim ve ağ kesintisi kabul testlerini yapın. İzole testlerin geçmesi bu canlı kabulün yerine geçmez.

## Çalıştırma ve hata yönetimi

Worker apps/server/src/index.ts içinden başlar; 15 saniyede bir tek iş alır. npm run start -w @kou/server ile sürekli çalışan Node süreci gerekir. Kuyruk MongoDB'de kalıcıdır; yeniden başlatmada PENDING işler ve süresi dolan SENDING lease'leri alınır. **Vercel/serverless ortamında zamanlayıcının yaşamaya devam edeceği garanti edilmez.** Bu dağıtım için sürekli çalışan backend/worker veya ayrıca güvenli zamanlanmış iş yürütme altyapısı kurulmalıdır. Bu aşamada Vercel cron, dağıtım veya dış servis kurulumu yapılmadı.

COMPLETED geçişi ile gönderim işi aynı MongoDB transaction'ına yazılır. Dış servis çağrısı transaction dışında yapılır. Uygulama başına tekil kayıt ve sabit requestId kullanılır. Worker iki dakikalık lease ile işi atomik alır; sonuç aynı leaseToken ile yazılır. Script bir kilit altında önce saklı makbuzu, sonra Form'un gerçek yanıtlarındaki teknik kimliği kontrol eder. Google gönderimi gerçekleşip yanıt veya makbuz yazımı kesilirse tekrar deneme önceki yanıtın makbuzunu geri alır.

Test onayı etkin olan ortamlarda (`ALLOW_TEST_APPROVALS=true`) yeni test onayları Google Form gönderim kuyruğuna alınır. Bu ayar Render sunum ortamında da kullanılabilir. Test gönderimlerinin gerçek Form yanıtı oluşturması nedeniyle ayrı bir test Form'u ve sentetik veriler kullanılmalıdır. Önceden tamamlanan test başvurularını komisyon detay ekranındaki test gönderimi işlemiyle tek tek kuyruğa alabilir. Sunum sonrası test onayı ve test gönderimi `ALLOW_TEST_APPROVALS=false` ile kapatılır. Hesaplanan staj günü yoksa test gönderiminde beyan edilen gün kullanılır. Ad ve soyad doğrulanmadıysa test gönderiminde tam adın son kelimesi soyad olarak kullanılır.

Form'un teknik kimlik yanıtlarının silinmesi/değiştirilmesi veya Script Properties'in temizlenmesi yinelenen gönderim korumasını zayıflatır. Mutlak bir dış servis transaction garantisi verilmez. Script Properties depolaması ve Apps Script çalışma/kilit kotaları vardır; büyüyen yanıt listesinde tarama maliyeti yükselir. Yüksek hacim için kurum kotası ve saklama tasarımı ayrıca değerlendirilmelidir.

Geçici ağ, 429/5xx veya doğrulanamayan makbuz hataları artan beklemeyle yeniden denenir. Deneme sayısı 5'e ulaştığında sonraki geçici hata FAILED olur. Servis yoksa BLOCKED olur; yapılandırma eklenip süreç yeniden başlatılınca bu işler tekrar alınır. Eksik URL, kaynak sürümü değişimi veya kesin servis hatası otomatik başarıya çevrilmez.

`FORM_RESPONSE_READ_FAILED` hatasında güncel `Code.gs` dosyasını Apps Script editörüne aktarın ve `checkBridgeResponseAccess` fonksiyonunu çalıştırın. Fonksiyon Form'un mevcut yanıtlarına erişimi denetler ve yalnız yanıt sayısını gösterir. Ardından mevcut web uygulaması dağıtımını yeni sürümle güncelleyin; aynı `/exec` adresini ve Script Properties değerlerini koruyun. Yayımlanan sürümde `response-access` işlemi (gizli köprü token'ı ile) aynı salt okunur kontrolü yapar. Bekleyen işler tekrar denenir. Başarısız işler komisyon ekranından yeniden kuyruğa alınabilir.

Admin başvuru detayında FAILED/BLOCKED işler için en az 10 karakter gerekçeyle tekrar isteyebilir; gerekli ise işin hedef URL'sini düzeltebilir. Bu işlem aynı requestId'yi korur ve yalnız kuyruğa alındığını bildirir. SUCCESS, PENDING ve SENDING tekrar başlatılamaz. Kaynak sürümü değişmiş iş ve işi bulunmayan eski tamamlanmış başvuru otomatik gönderilmez; komisyonun ayrı incelemesi gerekir. Eski kayıtlar için backfill yoktur.

## API

Mevcut oturum/rol, CSRF ve rate limit altyapısı kullanılır.

- GET /api/v1/applications/:id/google-form: Sahibi veya admin; adres, servis yapılandırması ve güvenli gönderim özeti. Payload dönmez.
- PUT /api/v1/applications/:id/google-form: Yalnız sahibi öğrenci, tamamlanmamış başvuru için doğrulanmış URL.
- POST /api/v1/admin/applications/:id/google-form/retry isteğinde admin gerekçeyi gönderir. URL ve doğrulanmış ad/soyad isteğe bağlıdır. HTTP 202 kuyruğa alındığını gösterir.

Form gönderim hataları başvuruyu COMPLETED dışına düşürmez. Token veya kaynak öğrenci verileri hata/audit mesajlarına yazılmaz. SUCCESS geçmiş gönderimin makbuzla onaylandığını belirtir; servisin sonradan kapatılması bu geçmiş kaydı değiştirmez.
