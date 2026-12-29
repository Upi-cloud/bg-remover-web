# Penghapus Latar (Background Remover Web)

Aplikasi web penghapus background gambar yang berjalan **100% lokal di browser** tanpa server backend dan tanpa API key. Cocok untuk di-deploy gratis ke GitHub Pages, Vercel, atau Netlify.

## Fitur

- **AI Lokal (`@imgly/background-removal`)**: Menghapus background objek kompleks langsung di browser menggunakan WebAssembly/ONNX.
- **Mode Warna Cepat (Chroma Key)**: Penghapusan latar belakang instan berdasarkan warna (dengan deteksi otomatis sudut gambar, toleransi, dan penghalus tepi). Berfungsi tanpa mengunduh model AI.
- **Kuas Penyempurnaan**: Alat **Hapus** dan **Pulihkan** manual dengan ukuran kuas yang dapat diatur serta riwayat **Undo (`Ctrl+Z`)**.
- **Perbandingan Sebelum / Sesudah**: Geser slider untuk membandingkan gambar asli dengan hasil potongan.
- **Latar Pengganti**: Transparan (checkerboard), warna solid (preset/kustom), atau gambar kustom.
- **Ekspor Fleksibel**: Unduh hasil dalam format `PNG`, `WEBP`, atau `JPG` (dengan pengaturan kualitas).
- **Input Praktis**: Drag & drop, pilih file, tempel dari clipboard (`Ctrl+V`), atau gunakan gambar contoh lokal.

## Menjalankan secara Lokal

Pastikan Node.js (v18+) sudah terinstal.

```bash
npm install
npm run dev
```

Buka alamat lokal yang ditampilkan di terminal (biasanya `http://localhost:5173`).

## Build Produksi

```bash
npm run build
npm run preview
```

Hasil build akan tersedia di folder `dist/`.

## Cara Unggah ke GitHub

1. Buat repository baru di GitHub (misalnya `bg-remover-web`).
2. Di dalam folder proyek ini, jalankan:

```bash
git init
git add .
git commit -m "Initial commit: Penghapus Latar web app"
git branch -M main
git remote add origin https://github.com/USERNAME/bg-remover-web.git
git push -u origin main
```

3. Untuk mengaktifkan hosting gratis via **GitHub Pages**:
   - Buka repository di GitHub → **Settings** → **Pages**.
   - Pada bagian **Build and deployment → Source**, pilih **GitHub Actions**.
   - Workflow `.github/workflows/deploy.yml` sudah tersedia dan akan otomatis membangun serta men-deploy aplikasi setiap kali ada push ke branch `main`.

## Privasi

Semua file gambar diproses sepenuhnya di browser pengguna menggunakan HTML5 Canvas API dan WebAssembly. Tidak ada gambar yang diunggah ke server eksternal.

## Lisensi

Proyek ini dirilis dengan lisensi [MIT](LICENSE).
