# Final demo ve canlı kabul rehberi

Bu rehber otomatik canlı işlem başlatmaz. Gerçek Atlas'ta seed/reset/toplu güncelleme yapılmaz. Tarayıcı demosu yalnız açıkça ayrılmış bir demo veritabanı, özel dosya dizini ve sentetik hesaplarla yürütülmelidir. Bu çalışma bu ortamı oluşturmadı veya canlı kayıt eklemedi.

## Hazır yerel dosyalar

docs/demo içindeki tüm dosyalar sentetiktir:
- application-synthetic.json: form/profil alanlarının kontrol kaynağı; API'ye gönderilmedi.
- reference-synthetic.csv: aynı öğrenciye ait bağımsız referans örneği; içeri aktarmak hesap oluşturmaz.
- ek16-synthetic.docx: orijinalin ayrı doldurulmuş kopyası; imza/kaşe üretilmedi.
- ocr-synthetic.png: basılı OCR gösterimi; gerçek kurum formu veya el yazısı örneği değildir.
- ek17-synthetic.xlsx: doğrudan sentetik veriden üretilmiş şablon çıktısı; gerçek COMPLETED başvurunun endpoint çıktısı değildir.
- fixture-check.json: yerel kontrol, tarih/gün ve simüle manuel kontrol sınırları.

Üretim: önce backend/shared build, sonra node scripts/generate-final-demo.mjs. Teslim tarihini bugüne göre üretir. Sabit sentetik staj takvimi 1–30 Temmuz 2027; mevcut motorla 21 gündür. Takvim/tarih şartı artık geçerli değilse üretici hata verir; örneği güncel, desteklenen tarihlere göre incelemeden değiştirmeyin. Bunlar kurumun izin verdiği dönem tarihleri değildir.

Eski public/samples CSV/XLSX dosyaları genel aktarım örnekleridir; FINAL pozitif kimlik/doğrulama örneği sayılmaz. Yeni dosyalarla karıştırmayın. 10000000146 burada sentetik algoritma test verisidir.

## 8–10 dakikalık sunum akışı

1. Mimariyi ve üç veri kaynağını anlat: öğrenci beyanı, immutable belge çıkarımı ve bağımsız referans.
2. Ayrı demo ortamında sentetik öğrenci profilini JSON ile aynı alanlarla hazırlayın. Kullanıcı adı/adı/e-posta, kimlik, doğum tarihi ve öğrenci numarasının eşleştiğini kontrol edin.
3. Admin referans CSV önizlemesini gösterin; yalnız ayrı demo ortamında onaylayın. Bu adım gerçek veri yazdığı için yerel dosya üretiminden farklıdır.
4. Öğrenci olarak ayrı Ek-16 kopyasını ve JSON'daki alanları gönderin. Manuel onay olmadan dört kontrolün beklediğini gösterin.
5. PNG'de yerel OCR'yi ve puanları gösterin. Düşük güvenli alanı otomatik aktarmayın; imza/kaşe için başarı iddia etmeyin.
6. Admin orijinal belgeyi inceleyip kaynak karşılaştırmasını yenilesin. Çalışma günleri gibi şablondan kesin çıkarılmayan alanlar için gerçek kontrol gerekçesini açıklayın.
7. **İmzasız sentetik belgeyi gerçek imzalıymış gibi onaylamayın.** Yerel otomatik testlerde dört true manuel değer yalnız simülasyondur. Tarayıcı demosunda imza/kaşe olmadan engellenen onayı göstermek doğru sonuçtur; tamamlanan pozitif akış için kurumun açıkça demo amacıyla kabul ettiği uygun örnek gerekir.
8. Tamamlanmış uygun demo başvurusu varsa Ek-17'yi detaydan veya toplu listeden üretin. Veriler, tarihler, 17 satır sınırı, boş ikinci sayfa ve bilinmeyen devam/imza alanlarını kontrol edin. Uygun başvuru yoksa hazır Ek-17 dosyasını **sentetik şablon örneği** olarak gösterin.
9. Google Forms servisi yoksa gerçek BLOCKED/yapılandırma bekleniyor durumunu gösterin. SUCCESS demeyin. Gerçek başarı yalnız ayrı test Form'unda kurum kurulumu ve Google yanıt makbuzu görülünce kabul edilir.
10. Admin filtreleri ve raporlarını gösterin. Demo ortamı boşsa sıfırın gerçek boş sonuç olduğunu; eski rapor varsa değerlendirilmemiş sayıldığını açıklayın.

## Bekleyen kabul noktaları

| Kontrol | Bu teslimde durum | Kabul kanıtı |
|---|---|---|
| İzole iş kuralları/HTTP/UI regresyonu | Otomatik çalıştırıldı | audit-evidence/final-stage-7.json |
| Yerel gerçek OCR | Sentetik PNG/PDF ile test edildi | ocr-engine.test.ts |
| Gerçek kurum taraması/el yazısı | Bekliyor | Temsili belgede alan alan komisyon kontrolü |
| İmza/kaşe | Otomatik doğrulanmaz | Yetkili kişinin orijinal belge incelemesi |
| Ek-17 baskı görünümü | Manuel kabul bekler | Excel'de uzun ad/adres/uyruk ve baskı önizlemesi |
| Google gerçek gönderim | Yapılandırma ve kabul bekler | Aynı requestId ve Google yanıt kimliği; tekrar ve hata denemesi |
| Atlas transaction/cursor/lookup | Canlı kabul bekler | Ayrı demo DB üzerinde veri/rol/güncellik kontrolleri |
| Tarayıcı uçtan uca | Yürütülmedi | Öğrenci/admin akışının gerçek tarayıcıda kayıtlı sonucu |
| Dağıtım | Canlı kabul bekler | Kalıcı özel disk, sürekli worker, native OCR/WASM, TLS ve süreç sınırları |

Google kurulumu [runbook](../integrations/google-forms/README.md), OCR sınırları [kılavuz](ocr-guide.md), Ek-17 alanları [harita](ek17-field-mapping.md). academicPeriods boş olduğu sürece kurumun dönem aralığı doğrulanmış sayılmaz.
