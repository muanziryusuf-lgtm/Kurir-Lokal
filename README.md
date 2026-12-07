# Kurir Lokal (versi uji)

Tiga aplikasi Android:

- **Kurir Lokal** (`web/pelanggan`) untuk pelanggan: daftar dengan nomor HP, pesan Ojek, Kirim Barang, Pesan Makanan, Titip Belanja tanpa harga, pilih tawaran driver, lihat lokasi driver, chat, setujui nota, beri nilai.
- **Kurir Lokal Driver** (`web/driver`) untuk driver: daftar lalu unggah foto diri, KTP, SIM, STNK dan menunggu persetujuan pemilik; setelah disetujui: online/offline, lihat order dalam 15 km, kirim tawaran ongkos, kirim lokasi GPS, kirim nota belanja, chat, tagih pelanggan.

- **KL Admin** (`web/admin`) hanya untuk pemilik: ringkasan hari ini, menyetujui / menolak / memblokir driver (lihat foto dokumen), dan melihat semua order beserta tawaran dan chat (untuk keluhan). Akun pemilik dicatat di `config/owner` (`uids`); akun pertama yang menekan "Ya, saya pemilik" di aplikasi ini menjadi pemilik, sekali saja. Menambah admin lain: tambahkan uid-nya ke `config/owner.uids` lewat Firebase console.

## Server

Memakai Firebase (paket gratis Spark): Authentication (Email/Password; nomor HP diubah jadi alamat `hp62…@kurirlokal.app`, tanpa SMS) dan Cloud Firestore.

- Isi `web/shared/config.js` dengan config aplikasi web dari Firebase console.
- Pasang `firestore.rules` di Firestore > Rules.
- Peta memakai Leaflet + OpenStreetMap.

Data di Firestore:

- `users/{uid}`: nama, nomor HP.
- `drivers/{uid}`: nama, motor, online, lat/lng/locAt, ratingSum/ratingCount, trips, `status` (`pending` / `approved` / `rejected` / `blocked`, diubah hanya oleh admin; driver lama tanpa `status` dianggap `approved`), statusAt, statusNote.
- `driverDocs/{uid}`: foto dokumen (foto, ktp, sim, stnk) sebagai JPEG kecil (data URL, < 250 KB per foto), hanya bisa dibaca driver itu sendiri dan admin. Tidak memakai Firebase Storage supaya tetap di paket gratis.
- `config/owner`: `uids` = daftar akun pemilik/admin.
- `orders/{id}`: pesanan (status `open` → `taken` → `done`/`cancelled`, `step`, `price`, `receipt`/`receiptState`), dengan subkoleksi `offers/{driverUid}` dan `chat/{id}`.

Notifikasi order (APK driver): saat driver online, aplikasi menjalankan layanan latar Android (`OrderWatchService`) yang tetap hidup walau aplikasi ditutup. Layanan ini mengecek order baru ke Firestore lewat REST tiap 15 detik (memakai token login dari aplikasi web), membunyikan notifikasi untuk order dalam 15 km, memberi tahu bila tawaran dipilih, dan mengirim lokasi driver. Saat aplikasi tampil di layar, pengecekan dilewati karena aplikasi web mendengarkan langsung. Tanpa Cloud Functions/FCM, jadi tetap gratis (paket Spark). Setiap cek kosong = 1 baca Firestore.

`web/shared/lib/` berisi Firebase JS SDK dan Leaflet yang sudah dibundel (`tools/build-lib.sh` untuk membangun ulang).

Uji lokal: `firebase emulators:exec --project demo-kl --only auth,firestore ...` lalu buka halaman dengan `?emu=1`.

## Build

Setiap push ke `main` menjalankan GitHub Actions (`.github/workflows/build-apk.yml`) yang membuat kedua APK dan menerbitkannya di halaman Releases (dilewati selama config Firebase belum diisi).

APK ditandatangani dengan kunci tetap (`android/app/kurirlokal-release.p12`, terenkripsi). Kata sandinya disimpan di GitHub Secret `KL_KEYSTORE_PASSWORD`, jangan pernah ditulis di repo. Nomor versi naik otomatis, jadi versi baru bisa dipasang langsung di atas versi lama tanpa dihapus.
