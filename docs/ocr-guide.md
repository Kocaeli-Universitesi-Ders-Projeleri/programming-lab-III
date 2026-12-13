# Yerel OCR, güven puanı ve manuel inceleme

Bu sürüm PNG/JPEG görüntülerde ve metin katmanı bulunmayan PDF sayfalarında gerçek Tesseract.js 7.0.0 OCR çalıştırır. Türkçe ve İngilizce 1.0.0 dil paketleri npm bağımlılıklarıyla gelir. Sharp görüntüyü bellekte yönlendirir, beyaz zemine alır, sınırlı boyuta indirir, gri ton ve kontrast/keskinlik işlemi uygular. Orijinal belge değişmez.

PDF'nin mevcut metin katmanı korunur. Yalnız metni olmayan sayfa yerel canvas ile görüntülenip OCR'ye verilir. Kısmen metin içeren bir sayfanın diğer görüntü alanlarına ikinci OCR uygulanmaz; sayfa düzeyinde eksik okuma olasılığı manuel inceleme sınırıdır. DOCX gerçek tablo haritası ve eski DOC okuyucusu korunur.

## Veri ve çalışma koşulları

Belge baytları üçüncü taraf OCR servisine gönderilmez. Model ve WASM dosyaları yerel paketlerden yüklenir; istek sırasında internetten model indirilmez. Tesseract 7'nin object-form dil başlatma uyumsuzluğu nedeniyle dil kodları ve yerel gzip dosyaları kullanılır. Sadece herkese açık model dosyaları her iş için ayrı işletim sistemi geçici dizinine kopyalanır; görüntü/veri bu dizine yazılmaz. Normal kapanışta motor sonlandırılır ve yalnız o işin model dizini silinir. Sürecin zorla kesilmesinde geçici model dizini kalabilir; burada kişisel belge bulunmaz.

Kurulum mevcut npm install/npm ci üzerinden yapılır; .env değişikliği veya gizli API anahtarı gerekmez. Çalışma ortamı worker threads, WASM, Sharp ve @napi-rs/canvas yerel modülünü desteklemelidir. Dağıtım paketinde tur/eng traineddata.gz, Tesseract worker/WASM dosyaları ve inspectionWorker çıktısı bulunmalıdır. Serverless süre/memory/native modül sınırları ayrıca kabul testi gerektirir; dağıtım değişikliği yapılmadı.

Mevcut dosya güvenliği OCR'den önce uygulanır. Şifreli/aktif PDF, uygunsuz dosya türü ve piksel limitleri atlanmaz. Belge güvenlik incelemesi 30 saniye kalır; OCR içeren çıkarım worker'ı en fazla 60 saniyedir. Mevcut 256 MB JS heap sınırı ve ağır iş kabul limiti korunur; WASM/native bellek bu JS heap sayısına dahil değildir.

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

Güven puanı eksik, geçersiz veya eşik altındaysa OCR alanı güvenilir EXTRACTED sayılamaz. Native metin okuyucularına sahte 100 puanı verilmez; confidence:null ve arayüzde Ölçülmedi gösterilir. Kaynak türü OCR_LINE, sayfa ve piksel koordinatlarıyla kaydedilir; PDF_LINE koordinatları PDF metin uzayındadır. Koordinatlar görsel doğrulama iddiası taşımaz.

Kimlik için 11 rakam ve sıfırla başlamama; tarih için gerçek takvim günü; e-posta, telefon ve sayısal alanlar için temel biçim/sınır kontrolü uygulanır. TC checksum, öğrenci profili ve referans eşleştirmesi mevcut FINAL doğrulama akışında ayrıca yapılır. O/0 veya I/1 gibi karakterler otomatik değiştirilmez. Boşluk/etiket bağlamı belirsizse ham metin gösterilir, alan manuel bırakılır.

## İmza, kaşe ve el yazısı

İşveren imzası, işveren kaşesi, öğrenci onay alanının boşluğu ve danışman onay alanının boşluğu MANUAL_REVIEW_REQUIRED olarak ayrıca belirtilir. OCR'de bir kelime görülmesi imza/kaşe varlığını, kişiye aidiyeti veya gerçekliğini kanıtlamaz. Mevcut komisyon manuel kontrolleri kaldırılmadı.

Doğrulanmış HTR/el yazısı modeli eklenmedi. Tesseract yalnız metin okuma yardımcısıdır; el yazısı için doğruluk veya kabul garantisi yoktur. Temsili el yazılı kurum örnekleriyle ayrıca değerlendirme gerekir. templateVerified:false korunur; OCR güveni yüksek olsa dahi gerekçeli komisyon incelemesinin yerine geçmez.

## Form ve karşılaştırma

Öğrenci otomatik okunanları yalnız açık onayla forma aktarır. Düşük güvenli, belirsiz, eksik veya geçersiz alanlar aktarılmaz; ham çıkarım değiştirilmez. Dosya seçimi okuma boyunca mevcut arayüzde kilitlidir. Aktarım onayı beklerken dosya değişirse eski sonuç forma uygulanmaz.

Karşılaştırma motoru düşük güvenli veya aktarım açısından güvenilmez bir değeri kesin eşleşme kabul etmez. Algoritma sürümü 1.1.0'a yükseltildi; önceki kaynak fingerprint'ine ait incelemeler yeni algoritmaya otomatik taşınmaz. Güncel karşılaştırma üretilip gerekiyorsa mevcut gerekçeli komisyon incelemesi yapılmalıdır. Tamamlanmış eski kayıt için bu inceleme gerekiyorsa mevcut gerekçeli komisyon düzenlemesiyle UNDER_REVIEW akışına dönülür. Durumlar veya raporlar topluca değiştirilmez.

Eski belgelerin OCR kaydı otomatik yeniden üretilmedi. Eski kayıtlar geriye uyumlu gösterilir; yeni OCR yeni yükleme/okuma işlemlerinde çalışır.

Kaynaklar: [Tesseract.js resmi kapsam ve API açıklaması](https://github.com/naptha/tesseract.js), [yerel dil paketleri](https://github.com/naptha/tessdata). Sentetik gerçek-motor testleri kurumun gerçek el yazısı/kaşe/imza kabul testinin yerine geçmez.
