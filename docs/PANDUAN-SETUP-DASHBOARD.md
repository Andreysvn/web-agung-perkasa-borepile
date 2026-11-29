# Panduan Setup Dasbor Leads Mandiri & Webhook Beacon (Agung Perkasa Borepile)

Dokumen ini menjelaskan cara membuat Google Spreadsheet baru dan men-deploy **Webhook Collector (penerima klik WA / landing / scroll)** serta **Dasbor CRM & Google Ads Offline Conversion** milik **Agung Perkasa Borepile** (`agungperkasaborepile.com`, WA `0857-1027-7854`) dalam ~10 menit secara **100% gratis** (tanpa biaya server).

---

## Arsitektur Singkat (Aman & Privat)

Sistem terdiri dari 2 komponen Google Apps Script yang terhubung ke **1 Google Spreadsheet yang sama**:

1. **Public Webhook Collector** (`apps-script/webhook/Code.gs`):
   - Akses: **Anyone (Siapa saja)** agar pengunjung anonim website bisa mengirim beacon (`navigator.sendBeacon` / `fetch`) saat membuka halaman, scroll, atau klik tombol WhatsApp.
   - Hanya bertugas menerima event dan menulis baris baru ke tab `Events` (tidak memiliki akses tampilkan data CRM).
2. **Private Dashboard & CRM Web App** (`apps-script/dashboard/Code.gs` + `Index.html`):
   - Akses: **Only myself (Hanya saya)** dan diverifikasi ulang oleh `OWNER_EMAIL`.
   - Hanya pemilik (Mas Andrey) yang dapat melihat Log Trafik, CRM Prospek, Radar Armada, serta mengekspor CSV Offline Conversion (`INITIAL_DP` & `RESTATE`) ke Google Ads.

---

## Langkah 1: Buat Google Spreadsheet Baru

1. Buka [Google Sheets](https://sheets.google.com) menggunakan akun Google khusus pemilik Agung Perkasa.
2. Klik **Blank / Spreadsheet Baru**, lalu beri nama:
   `DB Tracking & CRM - Agung Perkasa Borepile`
3. Salin **Spreadsheet ID** dari URL browser Anda:
   Contoh URL: `https://docs.google.com/spreadsheets/d/1ABCdefGhIJKlmNOPqrsTUVwxyz123456/edit`
   -> Maka `SHEET_ID` adalah `1ABCdefGhIJKlmNOPqrsTUVwxyz123456`.

---

## Langkah 2: Setup & Deploy Private Dashboard (`apps-script/dashboard`)

1. Di dalam Google Spreadsheet tersebut, klik menu **Extensions (Ekstensi)** -> **Apps Script**.
2. Di editor Apps Script, ubah nama proyek menjadi: `Dashboard Agung Perkasa Borepile`.
3. Ganti seluruh isi file `Code.gs` dengan isi dari `apps-script/dashboard/Code.gs`.
4. Klik ikon **`+` (Add a file)** -> pilih **HTML**, beri nama persis **`Index`** (tanpa `.html`, otomatis jadi `Index.html`), lalu tempel seluruh isi `apps-script/dashboard/Index.html`.
5. Klik **Project Settings (Ikon Roda Gigi ⚙️)** -> centang **"Show `appsscript.json` manifest file in editor"** -> periksa isinya sesuai `apps-script/dashboard/appsscript.json` (`executeAs: "USER_ACCESSING"`, `access: "MYSELF"`).
6. Masih di **Project Settings**, scroll ke bawah ke bagian **Script Properties** -> klik **Add script property** dan isi 3 properti berikut:
   - `SHEET_ID`: Paste Spreadsheet ID dari Langkah 1
   - `OWNER_EMAIL`: Email Google milik Anda yang login sekarang (contoh: `andrey...@gmail.com`)
   - `CONVERSION_ACTION`: Nama Conversion Action Offline di Google Ads Anda (default: `offline (Upload)`)
7. Kembali ke Editor (`Code.gs`), pilih fungsi **`setupSheets`** pada dropdown di toolbar atas -> klik **Run** -> klik **Review permissions** -> pilih akun Google Anda -> **Allow**.
   - Otomatis akan terbuat 3 tab di Spreadsheet: `Events`, `Leads`, dan `Audit`.
8. Klik **Deploy** -> **New deployment**:
   - **Select type**: `Web app`
   - **Description**: `Dashboard Agung Perkasa v1`
   - **Execute as**: `User accessing the web app` (`Pengguna yang mengakses aplikasi web`)
   - **Who has access**: `Only myself` (`Hanya saya`)
   - Klik **Deploy** -> **Bookmark URL `/exec` Dashboard** tersebut!

---

## Langkah 3: Setup & Deploy Public Webhook Collector (`apps-script/webhook`)

> **Penting:** Langkah ini wajib terpisah agar URL `/exec` Dashboard Anda tetap terkunci privat (`Only myself`), sementara website publik tetap bisa mengirim beacon tanpa error login.

1. Buka [script.google.com](https://script.google.com) -> klik **New project**, beri nama: `Webhook Beacon Agung Perkasa`.
2. Ganti isi `Code.gs` dengan isi file `apps-script/webhook/Code.gs`.
3. Buka **Project Settings ⚙️** -> tambahkan **Script Property**:
   - `SHEET_ID`: Paste **Spreadsheet ID yang sama** dari Langkah 1.
4. Aktifkan manifest `appsscript.json` dan pastikan isinya sesuai `apps-script/webhook/appsscript.json` (`executeAs: "USER_DEPLOYING"`, `access: "ANYONE_ANONYMOUS"`).
5. Klik **Deploy** -> **New deployment**:
   - **Select type**: `Web app`
   - **Description**: `Webhook Beacon Collector v1`
   - **Execute as**: `Me (akun Google Anda)`
   - **Who has access**: `Anyone` (`Siapa saja`)
   - Klik **Deploy** -> Authorize akses Spreadsheet -> **Salin URL `/exec` Webhook** tersebut.

---

## Langkah 4: Sambungkan URL Webhook ke Website Agung Perkasa

1. Buka file [`src/data/config.json`](../src/data/config.json).
2. Tempel URL `/exec` Webhook Collector (dari Langkah 3) ke field `trackingWebhookUrl`:
   ```json
   "trackingWebhookUrl": "https://script.google.com/macros/s/AKfycb.../exec"
   ```
3. Build dan verifikasi seluruh link internal sebelum upload/deploy:
   ```bash
   npm run build:check
   ```
4. Commit & deploy hasil build ke hosting Anda.

---

## Langkah 5: Verifikasi Cepat End-to-End

1. Buka website di tab incognito dengan parameter uji:
   `https://agungperkasaborepile.com/jasa/bore-pile/jakarta/?gclid=TEST_GCLID_001&utm_source=google&utm_medium=cpc&utm_campaign=tes_jakarta`
2. Scroll halaman hingga ke footer (50% dan 90%+).
3. Arahkan kursor / klik tombol WhatsApp (`.whatsapp-float`, `.btn-wa-konsultasi`, atau kalkulator `sendToWA()`):
   - Pesan WhatsApp otomatis mencantumkan topik halaman dan `(Ref: GCLID:TEST_GCLID_001 | UTM:google/cpc/tes_jakarta)`.
4. Buka Google Spreadsheet tab `Events` dan bookmark Dashboard Web App Anda:
   - Event `LANDING`, `SCROLL_25`..`SCROLL_100`, dan `CLICK_WA` langsung muncul dengan GCLID & UTM yang sama.
   - Uji coba hapus baris tes langsung dari tab **Log Trafik** atau reset sebelum iklan resmi berjalan.
