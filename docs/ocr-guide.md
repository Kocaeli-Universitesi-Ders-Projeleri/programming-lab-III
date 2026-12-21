# Yerel OCR, güven puanı ve manuel inceleme

Bu sürüm PNG/JPEG görüntülerde ve metin katmanı bulunmayan PDF sayfalarında gerçek Tesseract.js 7.0.0 OCR çalıştırır. Türkçe ve İngilizce 1.0.0 dil paketleri npm bağımlılıklarıyla gelir. Sharp görüntüyü bellekte yönlendirir, beyaz zemine alır, sınırlı boyuta indirir, gri ton ve kontrast/keskinlik işlemi uygular. Orijinal belge değişmez.

Yerel okumada PDF'nin metin katmanı kullanılır. Metinsiz sayfalar görüntüye dönüştürülüp OCR'ye verilir. DOCX tablo haritası ve eski DOC okuyucusu ayrı çalışır.

## Veri ve çalışma koşulları

Varsayılan yerel okuma, belgeleri cihazda işler. Model ve WASM dosyaları yerel paketlerden yüklenir. Tesseract, dil modellerini her iş için ayrı bir geçici dizine alır ve normal kapanışta bu dizini temizler. Belge görüntüleri bellekte işlenir.

Ücretsiz el yazısı desteği için [OCR.space ücretsiz API anahtarı](https://ocr.space/ocrapi) alın. Render backend servisinin Environment bölümünde `OCR_SPACE_API_KEY` değişkenini tanımlayın ve yeniden dağıtın. Engine 3 Türkçe el yazısı ve tablo metnini okur. Ücretsiz planda aylık 1.000 Engine 3 işlemi ve 1 MB dosya sınırı vardır. Sunucu görselleri gri tonlama, kontrast iyileştirme ve boyut sınırlamasıyla hazırlar. Tam sayfa okumasında az sayıda alan bulunursa Ek-16 öğrenci ve işyeri/yetkili tablolarını içeren iki örtüşen görüntü bölgesi ayrıca okunur. Engine 3 hiçbir alan çıkaramazsa süre yeterliyken Engine 2 ile bir ek okuma denenir. OCR.space seçildiğinde Google Vision çağrısı yapılmaz; alan eşleştirmesi veya erişim sorunu olduğunda yerel OCR devreye girer. OCR.space güven puanı döndürmediği için okunan alanlar manuel inceleme gerektirir.

Google Cloud Vision kullanmak isteyen kurulumlarda Google Cloud projesine etkin bir faturalandırma hesabı bağlayın ve Cloud Vision API'yi etkinleştirin. Yerel sunucuda `GOOGLE_APPLICATION_CREDENTIALS` değerini servis hesabı JSON dosyasının mutlak yolu olarak ayarlayın. JSON dosyasını proje dizini dışında saklayın ve sunucuyu yeniden başlatın. [Cloud Vision kurulumu](https://docs.cloud.google.com/vision/docs/setup)

Render üzerinde backend servisinin Environment sayfasında `GOOGLE_VISION_CREDENTIALS_JSON` değişkenini ekleyin ve servis hesabı JSON dosyasının tam içeriğini değer olarak girin. Bu değişken dosya yolundan önceliklidir. Alternatif olarak Secret Files bölümüne `vision-service-account.json` dosyasını ekleyip `GOOGLE_APPLICATION_CREDENTIALS=/etc/secrets/vision-service-account.json` değerini tanımlayabilirsiniz. API anahtarı kullanıyorsanız `GOOGLE_VISION_OCR_API_KEY` değişkenini tanımlayın ve servis hesabı değişkenlerini boş bırakın. Dosya yolu tanımlı ancak dosya mevcut değilse de API anahtarı kullanılır. Değişikliklerden sonra Save, rebuild, and deploy seçeneğiyle sunucuyu yeniden dağıtın. [Render ortam değişkenleri ve gizli dosyalar](https://render.com/docs/configure-environment-variables)

Bu ayar, PNG ve JPEG belgelerinin ve PDF'nin ilk üç sayfasının görüntülerini Google Cloud Vision'a gönderir. Kurumda kişisel belge aktarımı için gerekli yetki varsa etkinleştirin. Hizmete erişilemediğinde rapor, yerleşik okuyucunun kullanıldığını gösterir. [Google Cloud Vision el yazısı dokümantasyonu](https://docs.cloud.google.com/vision/docs/handwriting)

Yerel OCR kurulumu için mevcut npm install/npm ci yeterlidir. Çalışma ortamı worker threads, WASM, Sharp ve @napi-rs/canvas yerel modülünü desteklemelidir. Dağıtım paketinde tur/eng traineddata.gz, Tesseract worker/WASM dosyaları ve inspectionWorker çıktısı bulunmalıdır. Serverless süre/memory/native modül sınırları ayrıca kabul testi gerektirir; dağıtım değişikliği yapılmadı.

Mevcut dosya güvenliği OCR'den önce uygulanır. Şifreli/aktif PDF, uygunsuz dosya türü ve piksel limitleri atlanmaz. Belge güvenlik incelemesi 30 saniye, OCR içeren çıkarım worker'ı en fazla 140 saniyedir. Vision için toplam 45 saniyelik süre içinde kimlik doğrulamaya en fazla 15 saniye, bir görsel analiz isteğine en fazla 30 saniye ayrılır. OCR.space için toplam 65 saniyelik süre içinde istekler sırayla yapılır. Ücretsiz Engine 3 planı aynı anda tek belge okuması kabul ettiğinden uygulama eşzamanlı ikinci OCR işini beklemesi için geri çevirir. Yerel OCR ilk kullanımından itibaren 60 saniye içinde tamamlanmalıdır. Mevcut 256 MB JS heap sınırı korunur; WASM/native bellek bu JS heap sayısına dahil değildir.

Her belgede en fazla 3 metinsiz PDF sayfasına OCR uygulanır; diğer sayfalar açık uyarıyla manuel incelemeye bırakılır. PDF toplam 30 sayfa sınırı korunur. Raster sayfa 12 milyon pikseli aşamaz. Görüntü ön işleme 16 milyon giriş pikseli ve en fazla 2400x3200 çıktı sınırındadır. Boş/tekdüze görüntüden metin veya alan uydurulmaz. TSV çıktısı 2 milyon karakter/20 bin satır sınırındadır; eski genel metin/segment sınırları da korunur.

## Alan düzeyinde kalite

| Durum | Davranış |
|---|---|
| EXTRACTED | Açık etiket/değer ilişkisi ve biçim kontrolü geçmiştir; belge onayı anlamına gelmez. |
| LOW_CONFIDENCE | Değer görünür; otomatik form aktarımı ve kesin belge eşleşmesi için kullanılamaz. |
| INVALID | Değer beklenen biçime dönüştürülemez; OCR karakteri tahminle düzeltilmez. |
| AMBIGUOUS | Çelişen/tekrarlanan kaynaklar; otomatik seçim yok. |
| MISSING | Boş veya güvenilir biçimde eşlenmemiş alan; tahmin yok. |

TSV'deki en düşük kelime güveni satır puanıdır; aynı alanın adayları arasında da en düşük puan alınır. Kritik alanlarda eşik 95/100: kimlik/öğrenci numarası, doğum/başlangıç/bitiş tarihi, sağlık statüsü ve gün sayısı. Diğer alanlarda eşik 85/100. Bu eşikler muhafazakâr uygulama politikasıdır; kurum örnekleri üzerinde kalibre edilmiş istatistiksel doğruluk oranı değildir.

Güven puanı eksik, geçersiz veya eşik altındaysa OCR alanı güvenilir EXTRACTED sayılamaz. Doğrudan metinden okunan alanların güven puanı `null` olur. Arayüz OCR kullanılan sonuçlarda OCR güveni sütununu gösterir. Puanı bulunmayan OCR alanlarında “Ölçülmedi”, doğrudan metinden okunan alanlarda tire gösterilir. OCR_LINE kaynakları sayfa ve piksel koordinatlarıyla kaydedilir. PDF_LINE koordinatları PDF metin uzayındadır. Görsel doğrulama için belgenin kendisini inceleyin.

Kimlik için 11 rakam ve sıfırla başlamama; tarih için gerçek takvim günü; e-posta, telefon ve sayısal alanlar için temel biçim/sınır kontrolü uygulanır. TC checksum, öğrenci profili ve referans eşleştirmesi mevcut FINAL doğrulama akışında ayrıca yapılır. O/0 veya I/1 gibi karakterler otomatik değiştirilmez. Boşluk/etiket bağlamı belirsizse ham metin gösterilir, alan manuel bırakılır.

## İmza, kaşe ve el yazısı

Tanınan Ek-16 DOCX şablonunda birleşik imza/kaşe hücresi ve öğrenci ile danışman onay hücreleri incelenir. Görüntülerde birleşik imza/kaşe alanı, etiketi ve çevresindeki dört tablo çizgisi okunabildiğinde incelenir. Rapor boş, iz veya içerik bulundu ve boşluk belirlenemedi sonuçlarını gösterir. Komisyon imzayı, kaşeyi ve onayları belgenin kendisinden kontrol eder.

Google Cloud Vision etkinleştirildiğinde el yazısı dahil okunan metin, diğer OCR sonuçlarıyla aynı alan eşleştirme ve güven kontrollerinden geçer. Türkçe el yazısı doğruluğunu kurumun temsilî belgeleriyle değerlendirin.

## Form ve karşılaştırma

Öğrenci otomatik okunanları yalnız açık onayla forma aktarır. Düşük güvenli, belirsiz, eksik veya geçersiz alanlar aktarılmaz; ham çıkarım değiştirilmez. Dosya seçimi okuma boyunca mevcut arayüzde kilitlidir. Aktarım onayı beklerken dosya değişirse eski sonuç forma uygulanmaz.

Karşılaştırma motoru düşük güvenli veya aktarım açısından güvenilmez bir değeri kesin eşleşme kabul etmez. Algoritma sürümü 1.1.0'a yükseltildi; önceki kaynak fingerprint'ine ait incelemeler yeni algoritmaya otomatik taşınmaz. Güncel karşılaştırma üretilip gerekiyorsa mevcut gerekçeli komisyon incelemesi yapılmalıdır. Tamamlanmış eski kayıt için bu inceleme gerekiyorsa mevcut gerekçeli komisyon düzenlemesiyle UNDER_REVIEW akışına dönülür. Durumlar veya raporlar topluca değiştirilmez.

Eski belgelerin OCR kaydı otomatik yeniden üretilmedi. Eski kayıtlar geriye uyumlu gösterilir; yeni OCR yeni yükleme/okuma işlemlerinde çalışır.

Kaynaklar: [Tesseract.js resmi kapsam ve API açıklaması](https://github.com/naptha/tesseract.js), [yerel dil paketleri](https://github.com/naptha/tessdata). Sentetik gerçek-motor testleri kurumun gerçek el yazısı/kaşe/imza kabul testinin yerine geçmez.
