# Blueprint Kampanye Google Ads Anti-Boncos — Agung Perkasa Borepile

Dokumen ini adalah panduan operasional kampanye **Google Search Ads** untuk **Agung Perkasa Borepile** (`https://agungperkasaborepile.com` | WA `0857-1027-7854`), dirancang agar **Quality Score tinggi**, **CPC efisien**, minim klik sampah (*broad/irrelevant search*), dan siap dikawinkan dengan **Offline Conversion Upload (GCLID + DP / Pelunasan)** dari Dasbor Mandiri Apps Script.

---

## 1. Struktur Kampanye & Pemetaan Final URL (Silo Landing Page)

Gunakan **SKAG / STAG (Single Theme Ad Group)** berbasis **halaman yang sudah live** di website — jangan pernah mengirim seluruh klik iklan hanya ke Beranda (`/`). Semakin spesifik Final URL dengan kata kunci pencarian, semakin tinggi *Landing Page Experience* dan semakin rendah CPC Anda.

| Campaign / Ad Group | Fokus Niat Pencarian (*Intent*) | Final URL Resmi (Terverifikasi Ada di `dist/`) | Lokasi Target |
|---|---|---|---|
| **AG 01 — Jasa Bore Pile Jakarta** | Kontraktor bore pile Jakarta, pusat armada Sunter | `https://agungperkasaborepile.com/jasa/bore-pile/jakarta/` | DKI Jakarta (+ Radius 25 km dari Sunter) |
| **AG 02 — Bore Pile Cibubur / Jaktim** | Kebutuhan pondasi rumah/ruko area Cibubur & Jakarta Timur | `https://agungperkasaborepile.com/jasa/bore-pile/jakarta/cibubur/` | Cibubur, Ciracas, Cipayung, Jaktim |
| **AG 03 — Bore Pile Bekasi & Cikarang** | Proyek gudang, ruko & rumah di Bekasi/Cikarang | `https://agungperkasaborepile.com/jasa/bore-pile/bekasi/` & `/jasa/bore-pile/bekasi/cikarang/` | Kota & Kab. Bekasi, Cikarang |
| **AG 04 — Bore Pile Tangsel (BSD/Bintaro)** | Rumah mewah 2–3 lantai cluster BSD, Bintaro, Ciputat | `https://agungperkasaborepile.com/jasa/bore-pile/tangerang-selatan/bsd/` & `/jasa/bore-pile/tangerang-selatan/bintaro/` | Tangerang Selatan |
| **AG 05 — Bore Pile Tangerang, Depok & Bogor** | Kota satelit Jabodetabek (karakter tanah bervariasi) | `/jasa/bore-pile/tangerang/`, `/jasa/bore-pile/depok/`, `/jasa/bore-pile/bogor/` | Tangerang, Depok, Bogor |
| **AG 06 — Harga & Kalkulator 30–50 cm** | Pencari estimasi RAB per meter (`harga bore pile 30cm`) | `https://agungperkasaborepile.com/harga/bore-pile/30cm/` & `/harga/bore-pile/40cm/` | Seluruh Jabodetabek |
| **AG 07 — Lahan Sempit / Strauss Pile** | Gang sempit, akses motor/pickup, pondasi 1–2 lantai | `https://agungperkasaborepile.com/alat/gawangan/` & `/jasa/strauss-pile/jakarta/` | DKI Jakarta & Bodetabek padat |
| **AG 08 — Bore Pile Mesin Mini Crane** | Sewa/jasa bor mesin ke kedalaman hingga 30m | `https://agungperkasaborepile.com/alat/mini-crane/` | Jabodetabek & Jawa (Min. Order 200m) |

### Wajib Pasang UTM Tracking Template di Level Account / Campaign Google Ads
Buka **Google Ads -> Settings -> Account Settings / Campaign URL options -> Tracking template**, isi persis seperti ini agar dasbor Apps Script otomatis merekam kampanye dan keyword yang diklik:

```text
{lpurl}?utm_source=google&utm_medium=cpc&utm_campaign={campaignid}&utm_term={keyword}&utm_content={creative}
```

> Google Ads secara otomatis menambahkan `?gclid=...` bersamaan dengan template ini saat iklan diklik, dan `tracking-injector.js` akan menguncinya di browser pengunjung selama **90 hari**.

---

## 2. Daftar Kata Kunci Target (High-Intent Commercial)

Gunakan tipe pencocokan **`"Phrase Match"`** dan **`[Exact Match]`** terlebih dahulu di 30 hari pertama. **Hindari Broad Match** saat budget awal masih terbatas agar anggaran tidak habis untuk pencarian riset/informasi.

### Ad Group Jasa Lokal (Contoh Jakarta — duplikasi polanya untuk kota lain)
- `[jasa bore pile jakarta]`
- `"jasa bore pile jakarta"`
- `[kontraktor bore pile jakarta]`
- `"tukang bore pile terdekat"`
- `"jasa bor pile rumah 2 lantai"`
- `"jasa pondasi bore pile ruko"`
- `[jasa strauss pile jakarta]`

### Ad Group Harga & Diameter
- `"harga bore pile per meter 2026"`
- `[harga bore pile diameter 30 cm]`
- `"biaya bore pile diameter 40 cm"`
- `"daftar harga bor pile mini crane"`
- `"harga strauss pile per meter"`

### Ad Group Spesifikasi Alat (Lahan Sempit & Mesin)
- `"bore pile mini crane jakarta"`
- `"bore pile mesin gawangan"`
- `"bore pile akses sempit"`

---

## 3. Master Negative Keywords List (Wajib Pasang Hari Pertama!)

Buat **Shared Negative Keyword List** di Google Ads (*Tools -> Shared Library -> Exclusion Lists*), lalu terapkan ke seluruh kampanye Search untuk memblokir pencari yang tidak punya niat proyek bor:

### A. Sumur Bor & Air Bersih (Pencari Paling Sering Boncos!)
`sumur`, `air`, `jet pump`, `satelit`, `submersible`, `artesis`, `mata air`, `pompa air`, `sedot wc`, `biopori`, `resapan`

### B. Edukasi, Tugas Kuliah & Skripsi (Bukan Pembeli)
`skripsi`, `jurnal`, `pdf`, `makalah`, `ppt`, `pengertian`, `adalah`, `definisi`, `rumus`, `metode perhitungan`, `daya dukung`, `sondir`, `cara membaca`, `autocad`, `dwg`, `rab excel`, `download`

### C. Lowongan Kerja & Tenaga
`loker`, `lowongan`, `gaji`, `karir`, `karier`, `dicari tukang`, `lamaran`, `hrd`, `helper`

### D. Jual Beli Mesin Bekas / Sparepart (Bukan Sewa Jasa Bor)
`jual mesin`, `mesin bekas`, `sewa alat saja`, `harga mesin`, `rakit sendiri`, `spesifikasi mesin`, `oli`, `seling`, `mata bor bekas`, `pipa bekas`, `tokopedia`, `shopee`, `lazada`, `bukalapak`, `olx`

### E. Pekerjaan Konstruksi Non-Borepile
`tiang pancang`, `paku bumi`, `sheet pile`, `cspc`, `precast`, `beton k300`, `besi beton`, `batako`, `bajaringan`, `renovasi atap`, `cat rumah`

---

## 4. Pengaturan Wajib Anti-Boncos Google Ads

1. **Matikan "Search Partners" & "Display Network"** pada Campaign Search (hanya pilih **Google Search** saja agar iklan tidak tampil di aplikasi game/web tidak relevan).
2. **Location Option Target:** Ubah dari *Presence or interest* (bawaan) menjadi **`Presence: People in or regularly in your targeted locations`**. Ini mencegah orang di luar target area menyedot budget saat iseng mencari kata "Jakarta".
3. **Jadwal Iklan (*Ad Schedule*):** Aktifkan saat tim admin responsif membalas WhatsApp cepat (< 5 menit), misal **Senin–Sabtu pukul 07.00–21.00 WIB**, atau 24 jam hanya jika admin siap balas cepat di luar jam kerja.
4. **Min. Order Screening:** Cantumkan syarat minimal order di teks iklan / deskripsi (contoh: `Min. 200m Mesin | 100m Manual`) untuk menyaring proyek terlalu kecil yang tidak masuk nilai ekonomi mobilisasi alat.

---

## 5. Teks Iklan RSA (Responsive Search Ads) Siap Pakai

### Variasi A — Untuk Landing Page Kota (`/jasa/bore-pile/jakarta/`, dll.)
*Pastikan Final URL mengarah langsung ke halaman kota target.*

- **Headlines (Maks. 30 karakter/baris — pasang 10–15 variasi):**
  1. `Jasa Bore Pile Jakarta` *(Pin di Posisi 1 untuk Ad Group Jakarta)*
  2. `Kontraktor Bore Pile Sunter`
  3. `Harga Mulai Rp125rb / Meter` *(sesuai `harga.json` D30 Mesin)*
  4. `Mini Crane & Mesin Gawangan`
  5. `Garansi Tegak Lurus & Akurat`
  6. `Strauss Pile Gang Sempit`
  7. `Konsultasi & Survei Gratis`
  8. `Melayani Jabodetabek & Jawa`
  9. `Pondasi Rumah, Ruko & Gudang`
  10. `Armada Milik Sendiri - Cepat`
  11. `Kedalaman Bor hingga 30 Meter`
  12. `Pengerjaan Rapi & Tepat Waktu`

- **Descriptions (Maks. 90 karakter/baris — pasang 4 variasi):**
  1. `Spesialis jasa bore pile mesin mini crane & gawangan dari Sunter Jakut. Konsultasi WA!`
  2. `Harga transparan mulai Rp125rb/m (D30) s/d D80cm. Cocok untuk rumah 2 lantai hingga gudang.`
  3. `Melayani Jabodetabek & seluruh Pulau Jawa. Tersedia Strauss manual (min 100m) & mesin.`
  4. `Gratis estimasi biaya proyek & cek jadwal armada hari ini. Hubungi 0857-1027-7854.`

- **Display Path:** `agungperkasaborepile.com/Bore-Pile/Jakarta`

---

### Variasi B — Untuk Landing Page Harga & Diameter (`/harga/bore-pile/30cm/`, `/harga/bore-pile/40cm/`, `/harga/bore-pile-2026/`)

- **Headlines (Maks. 30 karakter/baris):**
  1. `Harga Bore Pile 2026 Resmi`
  2. `Diameter 30cm Mulai Rp125rb/m`
  3. `Hitung Estimasi Biaya Online`
  4. `Kalkulator RAB Bore Pile`
  5. `D40 Mulai Rp140rb/m (Mesin)`
  6. `Strauss D20 Mulai Rp75rb/m`
  7. `Armada Ready Sunter Jakut`
  8. `Mini Crane & Gawangan Kuat`
  9. `Jasa Bor Saja / Plus Material`
  10. `Konsultasi Teknis Gratis`

- **Descriptions (Maks. 90 karakter/baris):**
  1. `Cek simulasi biaya proyek bore pile Anda pakai kalkulator kami. Diameter 30–80 cm siap.`
  2. `Tarif jelas tanpa biaya tersembunyi. Mesin min. 200m (kedalaman 30m), manual min. 100m.`
  3. `Berangkat cepat dari pool Sunter Jakarta Utara ke seluruh Jabodetabek & Pulau Jawa.`
  4. `Mau bor saja atau paket besi & beton readymix K300? Konsultasikan via WA sekarang.`

- **Sitelink Extensions (Tautan Tambahan di Bawah Iklan):**
  - `Kalkulator Biaya Bor` -> `/harga/bore-pile-2026/`
  - `Harga Bore Pile 30cm` -> `/harga/bore-pile/30cm/`
  - `Mesin Mini Crane` -> `/alat/mini-crane/`
  - `Mesin Gawangan Sempit` -> `/alat/gawangan/`

---

## 6. Alur Optimasi Offline Conversion (Melatih Algoritma Google Ads)

Jangan biarkan Smart Bidding (*Maximize Conversions*) hanya mengejar "orang asal klik WhatsApp". Jalankan siklus mingguan:

1. Pengunjung klik iklan Google Search -> website menyimpan `GCLID` selama 90 hari (`apb_attribution`).
2. Pengunjung chat ke WA `0857-1027-7854` -> pesan otomatis membawa `(Ref: GCLID:...)` dan webhook mencatat event `CLICK_WA` ke sheet `Events`.
3. Di **Dasbor Mandiri Apps Script**, buka tab **Pipeline CRM**, cocokkan prospek dengan klik WA ber-GCLID -> isi **Nominal DP (30%)** saat proyek deal -> ubah status ke **DP Masuk** / **Selesai**.
4. Setiap 3–7 hari, ekspor CSV **Offline Conversions** dari dasbor (`INITIAL_DP` atau `RESTATE` nilai final), lalu unggah di Google Ads (*Goals -> Conversions -> Uploads*).
5. Dalam 2–4 minggu, algoritma Google Ads belajar memprioritaskan penayangan iklan kepada profil pencari yang benar-benar deal DP, bukan sekadar tanya harga lalu menghilang.
