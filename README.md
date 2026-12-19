# Calculate

Parça listesi (BOM) maliyet sistemi: Excel içe/dışa aktarma, ölçüden kg hesabı, tedarik yöntemi bazında fiyat,
KDV ve seri toplamları, TCMB kuru ile USD/EUR çevirisi. Next.js + Supabase, Vercel'de çalışır.

## 1. Supabase kurulumu (bir kez)

Calculate kendi tablolarını ayrı bir `calculate` şemasına kurar. Bu yüzden yeni proje açmak zorunda değilsiniz:
başka bir uygulamanın kullandığı mevcut bir Supabase projesine de eklenebilir (ücretsiz planın 2 proje sınırı).
O uygulamanın `public` tablolarına dokunulmaz.

1. [supabase.com](https://supabase.com) üzerinde mevcut bir projeyi seçin ya da yeni proje açın (bölge: Frankfurt).
2. **SQL Editor** → `supabase/schema.sql` dosyasının içeriğini yapıştırıp **Run**.
   `calculate` şeması, tablolar, güvenlik kuralları ve başlangıç malzemeleri (yoğunluklarıyla) oluşur.
3. **Project Settings → Data API → Exposed schemas**: listeye `calculate` ekleyip kaydedin
   (yoksa uygulama "Invalid schema: calculate" hatası verir).
4. **Authentication → Sign In / Providers**:
   - *Allow new users to sign up* → **kapalı** (kimse kendisi hesap açamasın). Proje başka bir uygulamayla
     ortaksa ve o uygulama kayda açık olmalıysa bu ayarı değiştirmeyin; *Confirm email* açık kaldığı sürece
     kimse `@calculate.local` adresiyle kendine hesap açamaz (bu adrese doğrulama e-postası ulaşmaz).
   - Email provider açık kalsın.
5. **Authentication → Users → Add user → Create new user**: her kullanıcı için
   - E-posta: `kullaniciadi@calculate.local` (girişte sadece `kullaniciadi` yazılır).
     Kullanıcılar projedeki diğer uygulamayla ortak olduğundan Calculate'e **yalnızca** `@calculate.local`
     ile biten hesaplar girebilir; veritabanı kuralları da bunu zorunlu kılar.
   - Şifre belirleyin, **Auto Confirm User** işaretli olsun.
6. **Project Settings → API Keys**: *Project URL* ve *Publishable key* değerlerini not edin.

## 2. Yerelde çalıştırma

```powershell
Copy-Item .env.example .env.local
```

`.env.local` içine URL ve anahtarı yazın, sonra:

```powershell
npm install
```

```powershell
npm run dev
```

Tarayıcıda http://localhost:3000 açılır.

## 3. Vercel'e yayınlama

1. Bu klasörü bir GitHub deposuna gönderin (`.env.local` gitignore'da, gönderilmez).
2. Vercel → *Add New Project* → depoyu seçin (Framework: Next.js, ayar gerekmez).
3. *Environment Variables*: `NEXT_PUBLIC_SUPABASE_URL` ve `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
4. Deploy. Site arama motorlarına kapalıdır (`noindex`) ve girişsiz hiçbir sayfa açılmaz.

## Kullanım

- **Projeler → Excel'den içe aktar**: mevcut fiyat listesi Excel'i (Sayfa1 parçalar, Sayfa2 stok) okunur.
  Önizlemede parça/stok sayısı ve tanımsız malzemeler gösterilir. `50X180X355` gibi ham ölçüler blok olarak
  algılanır ve kg otomatik hesaplanır.
- **Malzemeler**: yoğunluk (g/cm³) ve kg fiyatı (TRY/USD/EUR). Takma adlar, Excel'deki farklı yazımları
  (örn. "Stainless Steel" → Paslanmaz) aynı malzemeye bağlar.
- **Proje ekranı**: parçaların listesi ve toplamlar. Burada yalnızca fiyatlar (malzeme, yöntemler) ve KDV değişir.
- **Katalog → Parçaları düzenle**: proje adı, parça adı, miktar, malzeme ve ▸ ile açılan detaylar burada düzenlenir:
  - Şekil + ölçü → kg (blok, sac, dolu mil, boru, kutu profil, hazır profil kg/m)
  - Malzeme maliyeti: kg × kg fiyatı (otomatik) ya da elle
  - En fazla 5 tedarik yöntemi (birim fiyat, para birimi, termin, tedarikçi)
  - Özet: KDV hariç/dahil toplam, seri toplam, toplam kg, yönteme ve malzemeye göre dağılım, fiyatı eksik parçalar
- **Excel'e aktar**: orijinal sütun düzeninde, formüllü dosya. Ek sütunlar: Birim/Toplam/Seri Kg ve TY-5 fiyatı.

Değişiklikler yazarken otomatik kaydedilir.

### Ürün kataloğu

**Katalog → Ürün ekle**: alışveriş gibi ürün grubu seçin, soldaki kutucuklarla filtreleyin (her filtrede birden
fazla seçenek işaretlenebilir), ürünleri işaretleyin, boy ve miktarı yazıp **Projeye ekle** deyin. Mevcut bir parçanın
malzemesini seçmek için **Parçaları düzenle** sekmesindeki **Ölçü seç** ya da detaydaki **Katalogdan seç** kullanılır.

- Gruplar: kutu profil, boru, özel profil (oval/elips/D), sac ve levha, dolu malzeme, hadde profil, bağlantı elemanı.
- Ağırlık ölçüden hesaplanır: kutu profil `2 × et × (en + boy − 2 × et) × yoğunluk` (köşe yuvarlaklığı düşülmez,
  tedarikçi tablolarıyla aynı). `≈` işaretli ağırlıklar yaklaşıktır (özel profiller, bağlantı elemanları).
- Birim fiyat **adet, metre veya kg** bazında girilir. Boşsa Malzemeler'deki kg fiyatı kullanılır. Maliyet kesilen boya
  göredir; gereken 6 m boy sayısı bilgi olarak gösterilir.
- **Fiyat listesi yükle**: `tur;ebat;et;kalite;fiyat;birim;kaynak` sütunlu CSV (`kutu;10x10;1,5;HR;46,75;metre;Liste adı`).
  `tur`: kutu, boru, oval, elips, d. Fiyatlar koda değil veritabanına (`app_settings`) yazılır. Tedarikçi dosyalarını
  `fiyat-listeleri/` klasöründe tutun; bu klasör git'e gönderilmez.

### Ağırlık hesaplama

**Ağırlık** sayfası: şekli seçin, ölçüleri yazın; kg yazarken hesaplanır. Enter ya da **Listeye ekle** ile satırlar
biriktirilir (bu tarayıcıda saklanır), istenirse toplu olarak bir projeye parça diye eklenir.

- Şekiller: sac, kutu profil, kare, lama, boru, mil, altıköşe, köşebent, T, U (büküm) ve standart profiller
  (NPU, NPI, IPE, HEA, HEB, UPE). Köşe/büküm radyusu isteğe bağlıdır.
- Yoğunluk Malzemeler'den gelir, elle değiştirilebilir. Malzemeler'de olmayan ya da yoğunluğu değiştirilen satır
  projeye hesaplanmış kg değeriyle yazılır.
- HEA, HEB, UPE ağırlıkları EN 10365 kesit ölçülerinden hesaplanır; köşebent hesabı hadde radyuslarını içermez.

### Lazer kesim hesabı

**Lazer → Yeni hesap**: bir hesap tek malzeme + kalınlık içindir.

1. Malzeme, kalınlık ve plaka (1000×2000, 1250×2500, 1500×3000 veya özel) seçin.
2. DXF dosyalarını sürükleyin (birden fazla). `PARCA_4adet.dxf` gibi adlarda adet otomatik alınır.
3. Her parça için hesaplanır: kesim boyu, delme sayısı (kontur sayısı), net alan/ağırlık, adet başı süre ve fiyat.
   - Katman etiketlerine tıklayarak bir katmanı kesimden çıkarabilir/ekleyebilirsiniz. Büküm, yazı, ölçü gibi
     katmanlar (BEND, BUKUM, TEXT, DIM…) otomatik hariç tutulur; TEXT/DIMENSION/HATCH zaten kesilmez.
   - Kapanmayan kontur varsa uyarı çıkar (çizimde boşluk).
4. Plakaya yerleşim önizlemesi: parçalar dış ölçü kutularına göre, 90° döndürmeli yerleştirilir.
5. **Projedeki parçalara yaz**: proje seçin, DXF adları parça adlarıyla eşleşir. Yazınca parçanın "Lazer" yöntemine
   adet başı kesim ücreti, malzeme maliyetine adet başı malzeme (fire dahil), şekline "Sac (DXF net alan)" girilir.

**Hesap:**

- Süre/adet = kesim boyu ÷ kesim hızı × köşe payı + delme sayısı × delme süresi + tahmini boşta hareket
- Toplam süre = Σ süre × adet + plaka sayısı × yükleme süresi
- Lazer ücreti = süre × makine saat ücreti (+ hazırlık ücreti, kesim süresi oranında dağıtılır)
- Malzeme = net ağırlık × (1 + fire %) × kg fiyatı **veya** kullanılan tam plakalar (ayardan seçilir)

**Lazer → Kesim hızları ve ayarlar**: kalınlığa göre kesim hızı/delme süresi tablosu (Çelik, Paslanmaz, Alüminyum)
ve varsayılan ücretler. Başlangıç değerleri ~3 kW fiber lazer için **tipik değerlerdir**; makine saat ücreti
3.000 ₺/saat varsayılandır. Gerçek makinenin kesim tablosu ve atölyenin ücretiyle düzeltin. Malzemenin hangi tabloyu
kullanacağı **Malzemeler → Lazer grubu** sütunundan seçilir.

DXF desteği: ASCII DXF (R12–R2018); LINE, ARC, CIRCLE, LWPOLYLINE/POLYLINE (bulge), ELLIPSE, SPLINE, INSERT (blok,
ölçek, döndürme), birim ($INSUNITS: mm/inç/cm/m). İkili DXF ve DWG desteklenmez (CAD'de ASCII DXF olarak kaydedin).

### Hesap kuralları

- Birim maliyet = malzeme maliyeti + tüm yöntemlerin birim fiyatları (TL'ye çevrilmiş)
- Toplam = birim maliyet × Miktar; Seri toplam = birim maliyet × Seri adedi; KDV proje bazında (varsayılan %20)
- Orijinal Excel'deki `AF = O+S+W+Y` hatası (Y, TY-4'ün KDV'siz birim fiyatı) dışa aktarımda düzeltilmiştir.

### Döviz kuru

`/api/kur` TCMB döviz satış kurunu çeker (1 saat önbellek). TCMB'ye ulaşılamazsa open.er-api.com yedeğine geçer.
İkisi de olmazsa proje ekranında kur elle girilebilir.

## Geliştirme

```powershell
npm test
```

Hesap, Excel içe/dışa aktarma testleri (`tests/`). İçe aktarma testi, bir üst klasördeki örnek
`Tozko_Catapult_Man_Price_List_PT5_WS.xlsx` dosyasını kullanır (`SAMPLE_XLSX` ortam değişkeniyle değiştirilebilir).

> `supabase/schema.sql` tekrar çalıştırılabilir: yeni sürümde eklenen tablolar için dosyanın tamamını SQL Editor'da
> yeniden çalıştırmanız yeterli; mevcut veriler silinmez, girilmiş değerlerin üzerine yazılmaz.

## Sonraki aşamalar

- Gerçek şekle göre yerleşim (iç içe geçirme) ve ortak kesim
- Freze/torna süre tahmini
- Claude API ile kaynaklı fiyat arama (onaylı yazma)
