# Kurir Lokal (versi uji)

Dua aplikasi Android:

- **Kurir Lokal** (`web/pelanggan`) untuk pelanggan: daftar dengan nomor HP, pesan Ojek, Kirim Barang, Pesan Makanan, Titip Belanja tanpa harga, pilih tawaran driver, lihat lokasi driver, chat, setujui nota, beri nilai.
- **Kurir Lokal Driver** (`web/driver`) untuk driver: online/offline, lihat order dalam 15 km, kirim tawaran ongkos, kirim lokasi GPS, kirim nota belanja, chat, tagih pelanggan.

## Server

Memakai Firebase (paket gratis Spark): Authentication (Email/Password; nomor HP diubah jadi alamat `hp62…@kurirlokal.app`, tanpa SMS) dan Cloud Firestore.

- Isi `web/shared/config.js` dengan config aplikasi web dari Firebase console.
- Pasang `firestore.rules` di Firestore > Rules.
- Peta memakai Leaflet + OpenStreetMap.

Data di Firestore:

- `users/{uid}`: nama, nomor HP.
- `drivers/{uid}`: nama, motor, online, lat/lng/locAt, ratingSum/ratingCount, trips.
- `orders/{id}`: pesanan (status `open` → `taken` → `done`/`cancelled`, `step`, `price`, `receipt`/`receiptState`), dengan subkoleksi `offers/{driverUid}` dan `chat/{id}`.

Notifikasi order (APK driver): saat driver online, aplikasi menjalankan layanan latar Android (`OrderWatchService`) yang tetap hidup walau aplikasi ditutup. Layanan ini mengecek order baru ke Firestore lewat REST tiap 15 detik (memakai token login dari aplikasi web), membunyikan notifikasi untuk order dalam 15 km, memberi tahu bila tawaran dipilih, dan mengirim lokasi driver. Saat aplikasi tampil di layar, pengecekan dilewati karena aplikasi web mendengarkan langsung. Tanpa Cloud Functions/FCM, jadi tetap gratis (paket Spark). Setiap cek kosong = 1 baca Firestore.

`web/shared/lib/` berisi Firebase JS SDK dan Leaflet yang sudah dibundel (`tools/build-lib.sh` untuk membangun ulang).

Uji lokal: `firebase emulators:exec --project demo-kl --only auth,firestore ...` lalu buka halaman dengan `?emu=1`.

## Build

Setiap push ke `main` menjalankan GitHub Actions (`.github/workflows/build-apk.yml`) yang membuat kedua APK dan menerbitkannya di halaman Releases (dilewati selama config Firebase belum diisi).

APK ditandatangani dengan kunci tetap (`android/app/kurirlokal-release.p12`, terenkripsi). Kata sandinya disimpan di GitHub Secret `KL_KEYSTORE_PASSWORD`, jangan pernah ditulis di repo. Nomor versi naik otomatis, jadi versi baru bisa dipasang langsung di atas versi lama tanpa dihapus.
