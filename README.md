# Kurir Lokal (versi uji)

Dua aplikasi Android uji coba:

- **Kurir Lokal** (`web/pelanggan`) untuk pelanggan: pesan Ojek, Kirim Barang, Pesan Makanan, Titip Belanja tanpa harga, lalu pilih tawaran driver.
- **KL Driver** (`web/driver`) untuk driver: online/offline, kirim tawaran ongkos, kirim nota belanja, tagih pelanggan.

Ini prototipe: belum ada server, login, GPS, atau pembayaran sungguhan. Order dan tawaran dibuat otomatis sebagai contoh, dan data tersimpan di HP saja.

## Build

Setiap push ke `main` menjalankan GitHub Actions (`.github/workflows/build-apk.yml`) yang membuat kedua APK. Unduh dari tab Actions, bagian Artifacts.

APK ditandatangani dengan kunci uji yang dibuat ulang di setiap build, jadi untuk memasang versi baru, hapus dulu versi lama di HP.
