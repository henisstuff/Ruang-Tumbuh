# Ruang Tumbuh — versi perbaikan

## Isi folder
- `index.html` — tampilan aplikasi
- `js/app.js` — semua logika (bagian yang diperbaiki ditandai `FIX:`)
- `css/app.css` — CSS Tailwind yang sudah di-build + font lokal
- `fonts/`, `vendor/` (Leaflet), `icons/` — disimpan lokal supaya bisa offline
- `manifest.json` — identitas aplikasi untuk install di HP
- `sw.js` — service worker (offline + notifikasi)
- `_build-css/` — hanya dipakai kalau kamu mengubah class Tailwind (lihat bawah)

## Cara pasang
1. Upload **seluruh isi folder ini** ke hosting HTTPS (GitHub Pages, Netlify, Vercel, dll).
   Jangan buka `index.html` langsung dari file manager: GPS, notifikasi, dan install tidak jalan tanpa HTTPS.
2. Buka alamatnya di Chrome Android / Safari iPhone, lalu pilih "Tambahkan ke Layar Utama"
   (atau tombol "Install Otomatis" di Pengaturan, kalau muncul).

## Kalau kamu mengubah file
- Naikkan `VERSION` di `sw.js` (mis. `v3-2026-12-20`), supaya HP mengambil versi baru.
- Kalau menambah class Tailwind baru di HTML/JS, build ulang CSS:
  ```
  cd _build-css
  npx tailwindcss@3 -c tailwind.config.js -i input.css -o ../css/app.css --minify
  ```
  (Butuh Node.js. Path font di input.css relatif ke folder `css/`.)
- Coba fitur simulasi GPS dengan membuka `index.html?dev=1`.

## Batasan yang perlu diketahui
- Pengingat sholat hanya muncul selama aplikasi terbuka atau masih berjalan di latar.
  Kalau aplikasinya sudah ditutup penuh oleh sistem HP, tidak ada notifikasi (butuh server push untuk itu).
- Rekam rute GPS berhenti kalau layar dikunci. Aplikasi meminta layar tetap menyala selama merekam.
- Data hanya tersimpan di browser HP ini. Export JSON secara berkala (ada pengingat tiap 7 hari).
- Peta, jadwal sholat, ambil surat, dan audio qari tetap butuh internet; sisanya bisa offline.
