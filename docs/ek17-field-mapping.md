# Ek-17 gerçek şablon alan haritası

İncelenen dosya: proje kökündeki ek-17.xlsx. SHA256: 9644E5F9FE58C7E59927B5A47AC155EE71423500FA05DAFE365297EB6AAE1ED1.

Şablon iki çalışma sayfası içerir: **Ek17 Formu** ve **Sayfa2**. İlk sayfada öğrenci satırları 6–22 arasındadır (17 kişi). Sayfa2 yalnız boş sheetData ve yazdırma ayarları içerir; bu sayfaya alan veya bilgi eklenmez. MF-OGR-EK-17 kodu, açıklamalar ve düzenleyen alanları korunur.

## Birinci sayfa

| Hücre/sütun | Gerçek başlık | Kaynak/işlem |
|---|---|---|
| B2:L2 | Üniversite / mühendislik bölümü | Onaylı başvurunun department değeri; B2 ana hücresi doldurulur. |
| B3:L3 | Eğitim öğretim dönemi staj başvuru listesi | Onaylı başvurunun academicYear değeri; B3 ana hücresi doldurulur. |
| B6:B22 | Sıra No | Şablondaki 1–17 değerleri korunur. |
| C6:C22 | Adı | Adminin doğruladığı givenName. |
| D6:D22 | Soyadı | Adminin doğruladığı familyName. İkisinin birleşimi doğrulanmış data.name ile eşleşmelidir. |
| E6:E22 | T.C. No / Uyruğu | identityNumber metin olarak yazılır; 99 ile başlıyorsa şablon dipnotuna uygun şekilde nationality ayrıca aynı hücreye yazılır. |
| F6:F22 | Doğum Tarihi | birthDate; gerçek Excel tarih sayısı ve şablondaki tarih biçimi. |
| G6:G22 | Sağlık Yardım Statüsü | healthStatus; Ek-16'dan doğrulanan 1–6 değeri. İlk satır dahil tarih biçimine dönüşmemesi için metin yazılır. Yaş/cinsiyetten yeni statü çıkarılmaz. |
| H6:H22 | Staj Başlangıç Tarihi | startDate; Excel tarih sayısı. |
| I6:I22 | Staj Bitiş Tarihi | endDate; Excel tarih sayısı. |
| J6:J22 | Staj Yaptığı Gün Sayısı | Mevcut doğrulama motorunun yeniden hesapladığı calculatedDays; eski kayıt veya denetlenmemiş beyan kopyalanmaz. |
| K6:K22 | Devam Etmediği Günler | Mevcut modelde doğrulanmış devam/puantaj verisi yok; boş korunur. 0, hafta sonu veya tatil günleri tahmin edilmez. |
| L6:L22 | Yurtdışı Stajı mı? (E/H) | abroad true için E, false için H. |
| M6:M22 | İşletme Adı-Adresi | companyName ve companyAddress aynı hücrede. |
| C27:C31 ve çevresi | Tarih / Düzenleyenin / Adı-Soyadı / Telefon / İmza | Düzenleyen kişiye ilişkin onaylı kaynak bulunmadığından şablon hali korunur. Otomatik imza üretilmez. |

Öğrenci numarası için bir satır sütunu bulunmaz; ek sütun açılmaz. Bölüm satır alanı değildir, belge başlığına yazılır. Başvuruda bulunan diğer Ek-16 alanlarının tümü Ek-17'ye taşınmaz.

Ad/soyad uygulamada tek name alanında tutulur. Son kelimeyi soyad kabul etme gibi bir tahmin yapılmaz. Admin ayrı değerleri girer; boşluk/NFKC/Türkçe büyük-küçük harf normalizasyonu sonrasında tam adla eşleşmesi zorunludur. Bu ayrım öğrenci kaydını değiştirmez.

## Üretim yöntemi

XLSX paketindeki mevcut xl/worksheets/sheet1.xml içinde yalnız yukarıdaki eşlenen hücreler değiştirilir. Stil kimlikleri, sütun/satır ölçüleri, birleştirmeler ve yazdırma ayarları korunur. sharedStrings, styles, drawing, printerSettings, Sayfa2 ve diğer ZIP parçaları içerik olarak birebir korunur. Paket ZIP byte dizisi doğal olarak değişir; kaynak dosyaya yazılmaz.

JSZip zaten ExcelJS üzerinden kurulu olan 3.10.2 sürümüyle doğrudan bağımlılık olarak tanımlandı; mevcut sürümler yükseltilmedi. Paket okuma/yazma yaklaşımı: [loadAsync](https://stuk.github.io/jszip/documentation/api_jszip/load_async.html), [generateAsync](https://stuk.github.io/jszip/documentation/api_jszip/generate_async.html). ExcelJS testlerde üretilen çalışma kitabını bağımsız okumak için kullanılır.

Şablon SHA256 kontrolü uymazsa üretim durur. Şablon değiştiğinde hücre haritası elle yeniden incelenmelidir.

Toplu istek 1–100 farklı başvuru içerir. Başvurular bölüm ve öğretim yılına göre gruplanır; her grup 17'lik parçalara ayrılır. Tek çalışma kitabı çıktıysa XLSX, birden fazla çalışma kitabı varsa ayrı XLSX dosyaları içeren ZIP döner. Yeni sayfa eklemek veya boş Sayfa2'yi öğrenci listesine çevirmek yoktur.

Şablonun özgün dar sütunları ve sabit satır yükseklikleri korunur. Uzun ad/adres ve aynı hücredeki uyruk bilgilerinin basılı görünürlüğü Excel/uyumlu uygulamada manuel kabul gerektirir; otomatik sayfa ölçüsü veya punto değişikliği yapılmaz. Boş devam/düzenleyen/imza alanları nedeniyle çıktı tamamlanmış bir puantaj veya imzalı nihai evrak sayılmaz.
