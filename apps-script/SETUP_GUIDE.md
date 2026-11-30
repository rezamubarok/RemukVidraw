# Panduan Setup RemukVidraw (Google Sheets + GitHub + Gemini Canvas)

Panduan ini cukup dilakukan **1 kali saja** agar tool siap dijual ke pembeli.

---

## Bagian 1: Setup License Lock (Google Sheets + Google Apps Script)

1. Buka [Google Sheets](https://sheets.new) dan buat spreadsheet baru (mis. `RemukVidraw Licenses`).
2. Klik menu **Extensions → Apps Script**.
3. Hapus kode bawaan, lalu salin seluruh isi file `apps-script/Code.gs` ke editor Apps Script dan klik **Save** (`Ctrl/Cmd + S`).
4. Di dropdown fungsi bagian atas, pilih **`initLicenseSheet`** lalu klik **Run** (izinkan akses saat diminta). Ini otomatis membuat tab **`Licenses`** beserta kolom header & 1 contoh lisensi `RMK-DEMO-2026`.
5. Klik **Deploy → New deployment**:
   - **Select type:** `Web app`
   - **Execute as:** `Me`
   - **Who has access:** `Anyone`
6. Klik **Deploy**, lalu salin **Web App URL** (format `https://script.google.com/macros/s/.../exec`).

### Cara Kelola Pembeli Harian
- **Tambah pembeli baru:** Tambahkan baris baru di tab `Licenses`:
  - `LicenseKey`: mis. `RMK-BUDI-8821`
  - `BuyerName`: `Budi Santoso`
  - `Email`: `budi@gmail.com`
  - `Status`: `ACTIVE`
  - Biarkan kolom `DeviceHash` **KOSONG** (akan terisi otomatis saat pembeli login pertama kali).
- **Reset device (pembeli ganti laptop/browser):** Cukup **hapus isi sel `DeviceHash`** pada baris pembeli tersebut.
- **Blokir / Nonaktifkan lisensi:** Ubah kolom `Status` menjadi `SUSPENDED` atau `EXPIRED`.

---

## Bagian 2: Upload Core Code ke GitHub

1. Pastikan bundle terbaru sudah ter-build:
   ```bash
   npm run build
   ```
   Pastikan file `dist/remukvidraw.bundle.js` dan `dist/remukvidraw.css` ada di repo (folder `dist/` sengaja tidak di-ignore).
2. Push seluruh repository ke GitHub **Public Repo** (mis. `https://github.com/USERNAME/RemukVidraw`).
3. URL CDN jsDelivr Anda otomatis aktif di:
   - `https://cdn.jsdelivr.net/gh/USERNAME/RemukVidraw@main/dist/remukvidraw.css`
   - `https://cdn.jsdelivr.net/gh/USERNAME/RemukVidraw@main/dist/remukvidraw.bundle.js`
   *(Tip: Untuk push update tanpa menunggu cache jsDelivr, buat Git Tag baru seperti `v1.0.1` lalu ganti `@main` di Thin Loader atau pakai parameter `?v=1.0.1`.)*

---

## Bagian 3: Pasang Thin Loader di Gemini Canvas (Link Produk untuk Pembeli)

1. Buka file `canvas-loader/remukvidraw-canvas.html`.
2. Ganti 3 nilai di bagian `window.__REMUK_CONFIG__`:
   - `appsScriptUrl`: Web App URL dari Bagian 1.
   - `adminContactUrl`: Link WhatsApp/Telegram Anda untuk reset device.
   - `bundleBaseUrl`: `https://cdn.jsdelivr.net/gh/USERNAME/RemukVidraw@main/dist`
3. Buka **Gemini (`gemini.google.com`)** → aktifkan mode **Canvas** → paste isi `remukvidraw-canvas.html` agar muncul preview **RemukVidraw**.
4. Bagikan link Gemini Canvas tersebut ke pembeli beserta **License Key** unik masing-masing!
5. Setiap kali Anda ingin menambah fitur/perbaikan, cukup `npm run build && git push` ke GitHub — seluruh pembeli otomatis mendapatkan versi terbaru!
