# RemukVidraw — AI Kawaii Basic Drawing Shorts Studio

Tool komersial pembuat video **YouTube Shorts tutorial menggambar basic (10–15 detik, target audiens US / Tier-1)** secara otomatis: cukup ketik objek yang ingin digambar → hasilkan **video MP4 murni (1080×1920, 30fps, H.264 + AAC)** siap upload.

## Fitur Utama
- **Thin Loader Gemini Canvas + Core Code di GitHub:** Pembeli buka link Gemini Canvas (otomatis memakai otak AI Gemini bawaan Canvas tanpa isi API Key), sementara seluruh kode tersimpan rapi di GitHub (`dist/remukvidraw.bundle.js` + `dist/remukvidraw.css`).
- **Browser Device-Lock via Google Sheets + Google Apps Script:** 1 License Key terkunci otomatis ke 1 browser pengguna (`apps-script/Code.gs`). Reset device cukup hapus isi sel `DeviceHash` di spreadsheet.
- **Reverse-Anchored 5-Frame Kawaii Chain (5 → 4 → 3 → 2 → 1):** Menjaga posisi, ukuran, dan garis antar tahap tutorial tetap konsisten tanpa melompat-lompat.
- **Suara TTS AI Gemini Squeaky + SFX Transisi (Tanpa BGM):** Audio diproses lewat Web Audio DSP agar cepat, imut, *punchy*, dan otomatis pas di durasi 10–15 detik (tanpa BGM agar bebas tambah trending sound di YT Shorts).
- **Auto-Rotate 3 Gaya CTA Agresif (English US) + Kit Upload YT Shorts:** Rotasi otomatis *Playful Threat*, *Guilt-Trip*, dan *Direct Push*, lengkap dengan *bold karaoke captions* + tombol 1-Click Copy Judul, Deskripsi & Hashtags.
- **Export Pure `.mp4` 100% di Browser:** Menggunakan WebCodecs (`VideoEncoder` H.264 + `AudioEncoder` AAC) + `mp4-muxer` (tanpa `SharedArrayBuffer`, kompatibel penuh di iframe Gemini Canvas).

## Pengembangan & Build
```bash
npm install
npm run dev      # Jalankan lokal (gunakan kode lisensi DEV-LOCAL)
npm test         # Jalankan unit test Vitest
npm run build    # Build dist/remukvidraw.bundle.js & dist/remukvidraw.css untuk GitHub
```

## Panduan Deployment Jualan
Baca langkah lengkap setup Google Sheets, Apps Script, GitHub, dan Gemini Canvas di [apps-script/SETUP_GUIDE.md](apps-script/SETUP_GUIDE.md).
