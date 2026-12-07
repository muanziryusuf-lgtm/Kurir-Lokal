/* Kurir Lokal — fungsi bersama (ikon, format, penyimpanan lokal, navigasi) */
(function () {
  const P = {
    ojek: '<path d="M5 17a3 3 0 1 0 0-.01M19 17a3 3 0 1 0 0-.01"/><path d="M8 17h6l3-6h-4l-2 3H7"/><path d="M14 6h3l2 5"/>',
    barang: '<path d="M3 7l9-4 9 4v10l-9 4-9-4z"/><path d="M3 7l9 4 9-4M12 11v10"/>',
    makanan: '<path d="M4 11h16a8 8 0 0 1-16 0z"/><path d="M8 7c0-2 2-2 2-4M12 7c0-2 2-2 2-4"/><path d="M3 20h18"/>',
    belanja: '<path d="M6 7h12l-1 13H7z"/><path d="M9 7a3 3 0 0 1 6 0"/>',
    home: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>',
    back: '<path d="M15 5l-7 7 7 7"/>',
    star: '<path d="M12 3l2.8 5.8 6.2.9-4.5 4.4 1 6.3L12 17.5 6.5 20.4l1-6.3L3 9.7l6.2-.9z" fill="currentColor"/>',
    wallet: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M16 12h2M3 9h18"/>',
    receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
    check: '<path d="M5 12l5 5 9-10"/>',
    chat: '<path d="M4 5h16v11H8l-4 4z"/>',
    phone: '<path d="M5 4h4l2 5-3 2a11 11 0 0 0 5 5l2-3 5 2v4a2 2 0 0 1-2 2A17 17 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
    bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
    pin: '<path d="M12 21s7-6 7-12a7 7 0 0 0-14 0c0 6 7 12 7 12z"/><circle cx="12" cy="9" r="2.5"/>'
  };
  window.ic = (name, size) => {
    const s = size || 22;
    return '<svg aria-hidden="true" width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + (P[name] || '') + '</svg>';
  };

  // Logo aplikasi (Konsep C): pelanggan = orang di latar kuning, driver = orang ber-helm di latar biru tua
  const BG = '<rect width="108" height="108" rx="26" fill="';
  const BOLT = c => '<path transform="translate(48.5 70) scale(.85)" d="M7 0L0 13h6l-3 10L13 8H7l3-8z" fill="' + c + '"/>';
  const BODY = c => '<path d="M24 90c0-18 13-28 30-28s30 10 30 28z" fill="' + c + '"/>';
  const LOGO = {
    pelanggan: BG + '#F5A524"/><circle cx="54" cy="40" r="15" fill="#17324D"/>' + BODY('#17324D') + BOLT('#F5A524'),
    driver: BG + '#17324D"/>' + BODY('#F5A524') + '<path d="M34 50c0-16 9-27 20-27s20 11 20 27v6H34z" fill="#F5A524"/><rect x="39" y="38" width="30" height="11" rx="5.5" fill="#17324D"/><path d="M41 32c3-4 7-6 11-6" stroke="#fff" stroke-width="3.5" stroke-linecap="round" fill="none" opacity=".6"/>' + BOLT('#17324D')
  };
  window.logo = (who, size) => {
    const s = size || 32;
    return '<svg class="logo" aria-hidden="true" width="' + s + '" height="' + s + '" viewBox="0 0 108 108">' + (LOGO[who] || '') + '</svg>';
  };

  window.SERVICES = {
    ojek: { name: 'Ojek', desc: 'Antar Anda ke tujuan', icon: 'ojek' },
    barang: { name: 'Kirim Barang', desc: 'Paket & dokumen', icon: 'barang' },
    makanan: { name: 'Pesan Makanan', desc: 'Driver belikan dulu', icon: 'makanan' },
    belanja: { name: 'Titip Belanja', desc: 'Pasar, toko, apotek', icon: 'belanja' }
  };
  window.isBuyService = (s) => s === 'makanan' || s === 'belanja';

  window.rp = (n) => 'Rp' + Math.round(Number(n) || 0).toLocaleString('id-ID');
  window.esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  window.uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  window.fmtTime = (t) => new Date(t).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

  window.makeStore = (key, initial) => {
    let data;
    try { data = JSON.parse(localStorage.getItem(key)) || initial; } catch (e) { data = initial; }
    return {
      get: () => data,
      save: () => { try { localStorage.setItem(key, JSON.stringify(data)); } catch (e) {} },
      reset: () => { data = JSON.parse(JSON.stringify(initial)); try { localStorage.removeItem(key); } catch (e) {} }
    };
  };

  let toastTimer;
  window.toast = (msg) => {
    let el = document.querySelector('.toast');
    if (!el) { el = document.createElement('div'); el.className = 'toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
    el.textContent = msg; el.style.display = 'block';
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.style.display = 'none'; }, 2600);
  };

  // Navigasi berbasis hash supaya tombol Kembali di Android bekerja.
  window.go = (route) => { if (location.hash === '#' + route) window.render(); else location.hash = route; };
  window.route = () => (location.hash || '#home').slice(1).split('/');
  window.addEventListener('hashchange', () => { window.render(); window.scrollTo(0, 0); });

  window.tabsBar = (items, active) => '<nav class="tabs" aria-label="Menu utama"><div class="in">' +
    items.map((t) => '<a href="#' + t.r + '" class="' + (t.r === active ? 'on' : '') + '">' + ic(t.ic) + t.label + '</a>').join('') + '</div></nav>';

  window.routeBlock = (from, to) => '<div class="route"><span class="dot"></span><div><div class="small muted">' +
    'Dari</div><b>' + esc(from) + '</b></div><span class="vline"></span><span></span><span class="dot b"></span><div><div class="small muted">Ke</div><b>' + esc(to) + '</b></div></div>';

  window.PAY = { tunai: 'Tunai', qris: 'QRIS / Transfer' };
  window.initials = (n) => String(n || '?').trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();

  /* Tahap order (indeks sama di kedua aplikasi). Untuk makanan/belanja, tahap 1 = beli & kirim nota. */
  window.STEPS_PELANGGAN = {
    ojek: ['Driver menuju lokasi jemput', 'Driver sudah sampai', 'Dalam perjalanan', 'Sampai di tujuan, silakan bayar'],
    barang: ['Driver menuju lokasi ambil', 'Barang sudah diambil', 'Dalam pengiriman', 'Barang sampai, silakan bayar'],
    makanan: ['Driver menuju toko', 'Driver membelikan pesanan', 'Pesanan diantar', 'Pesanan sampai, silakan bayar'],
    belanja: ['Driver menuju toko', 'Driver membelikan titipan', 'Titipan diantar', 'Titipan sampai, silakan bayar']
  };
  window.STEPS_DRIVER = {
    ojek: ['Menuju lokasi jemput', 'Sudah sampai, jemput pelanggan', 'Antar ke tujuan', 'Terima pembayaran'],
    barang: ['Menuju lokasi ambil', 'Ambil barang', 'Antar ke tujuan', 'Terima pembayaran'],
    makanan: ['Menuju toko', 'Beli pesanan & kirim nota', 'Antar ke pelanggan', 'Terima pembayaran'],
    belanja: ['Menuju toko', 'Beli titipan & kirim nota', 'Antar ke pelanggan', 'Terima pembayaran']
  };
  window.BUY_STEP = 1;
})();
