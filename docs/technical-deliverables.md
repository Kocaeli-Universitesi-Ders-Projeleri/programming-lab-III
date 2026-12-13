# Final teknik teslimleri

Güncel kapsam final-stage-1.md … final-stage-7.md belgelerindedir. Önceki vize-stage belgeleri tarihli kayıtlardır.

## Mimari ve veri akışı

[Final mimari](diagrams/final-architecture.mmd), [tamamlama/gönderim sequence](diagrams/final-completion-sequence.mmd). Önceki [ER](diagrams/database.mmd), [sınıf](diagrams/class.mmd) ve [karşılaştırma](diagrams/three-way-comparison.mmd) kaynakları tarihsel bağlamla birlikte okunmalıdır.

Tarayıcı mevcut React/Query/Axios katmanını kullanır. Express oturum/rol, CSRF, giriş ve ağır iş sınırlarını uygular. Yüklemeler ayrı worker'da güvenlikten ve format stratejisinden geçer. DOCX gerçek tablo bağlamını, PDF metin katmanını; görüntü/taranmış sayfa yerel OCR'yi kullanır. Çıkarım kaynak belge ID/hash/sürümüne bağlıdır.

FINAL motoru ortak ValidationRule sözleşmesini kullanır. Onay/tamamlama, güncel politika hash'i ve kaynak karşılaştırması olmadan gerçekleşmez. Eksik OCR kaynağı MATCH değildir; gerekçeli komisyon incelemesi ve dört manuel kontrol ayrıdır.

COMPLETED geçişi ve GoogleFormSubmission tekil işi aynı transaction içinde yazılır. Dış gönderim transaction dışında worker tarafından yapılır. Makbuz hatası belge durumunu geri almaz. GoogleFormSubmission uygulama başına tekil, requestId sabittir; leaseToken atomik iş sahipliğini sağlar. Apps Script gerçek FormResponse submit/getId işlemini ve tekrar kontrolünü uygular.

Ek-17 yalnız uygun completed başvurulardan, salt okunur snapshot içinde doğrulanan verilerle üretilir. Şablon kopyasının eşlenen hücreleri değişir; dosyalar özel depolamaya yeni isimle yazılır. Daha geniş gruplar 17'lik kitaplar halinde ZIP olur.

Admin raporu salt okunur cursor gruplarıyla kayıtlı raporları sınıflandırır; eski raporlar ayrı sayılır. Liste ve rapor canlı sorgudur; tek anlık transaction snapshot'ı iddia edilmez.

## Gerçek kodda OOP

DocumentExtractor → DocxExtractor/PdfExtractor/DocExtractor/ImageOcrExtractor kalıtım ve polimorfizmi gösterir. ExtractionService private extractor dizisini kapsüller. LocalOcr motor yaşam döngüsünü kapsüller. ValidationRule alt sınıfları aynı validate sözleşmesini uygular. InternshipApplication private durumunu transition aracılığıyla korur. Ayrıntılar [OOP notları](oop-explanation.md).

## Temel algoritmalar

```text
approve_or_complete(id, requested_status):
  admin yetkisini ve beklenen sürümü doğrula
  güncel FINAL raporu ve güncel kaynak karşılaştırmasını ara
  gerçek iş kurallarını yeniden hesapla
  gerekçeli inceleme ve manuel kontrolleri denetle
  geçerli durum geçişi değilse reddet
  transaction:
    optimistic sürüm koşuluyla durumu yaz
    rapor ve audit kaydını yaz
    requested_status == COMPLETED ise tekil gönderim işi ekle

deliver(job):
  atomik lease ile işi sahiplen
  başvurunun tamamlanmış ve kaynak sürümünün aynı olduğunu doğrula
  sabit requestId ile gerçek kurum servisini çağır
  aynı requestId + gerçek makbuz varsa SUCCESS yaz
  aksi halde BLOCKED / PENDING tekrar / FAILED kaydet
  başvurunun COMPLETED durumunu değiştirme

export_ek17(selection):
  tüm başvuruları snapshot içinde yetki/sürüm/FINAL/kaynak açısından denetle
  biri uygun değilse bütün isteği reddet
  bölüm/yıl gruplarını 17'lik parçalara ayır
  gerçek şablon kopyalarında yalnız eşlenen hücreleri doldur
  ayrı özel çıktı dosyasına kaydet ve yetkili isteğe indir

report(filters):
  silinmemiş eşleşen başvuruları 100'lük gruplarda oku
  güncel politika/motor/hash raporlarını sınıflandır
  başvuruyu eksik/hatalı kategorisinde en fazla bir kez say
  değerlendirilmemiş kayıtları temiz sayma
  sınır aşılırsa kısmi sonuç yerine hata ver
```

Sunum ve demo: [HTML](final-presentation.html), [notlar](final-presentation.md), [demo rehberi](final-demo.md). Mermaid kaynakları hazırlanmıştır; ayrıca Mermaid renderer ile görsel kabul yapılmadı. HTML/PDF sunumu ayrı kontrol edilir.
