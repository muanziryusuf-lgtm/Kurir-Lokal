/* Kurir Lokal — sambungan ke server (Firebase): akun, data, lokasi, peta. */
(function () {
  const F = window.FB;
  const K = window.KLB = { configured: !!(window.FIREBASE_CONFIG && F) };

  K.normPhone = (p) => {
    let d = String(p || '').replace(/\D/g, '');
    if (d.startsWith('0')) d = '62' + d.slice(1);
    else if (d.startsWith('8')) d = '62' + d;
    return d;
  };
  K.phoneOk = (p) => /^628\d{7,12}$/.test(K.normPhone(p));
  K.showPhone = (p) => { const d = K.normPhone(p); return d ? '0' + d.slice(2) : ''; };
  K.emailOf = (p) => 'hp' + K.normPhone(p) + '@kurirlokal.app';

  K.dist = (a, b) => {
    if (!a || !b || a.lat == null || b.lat == null) return null;
    const R = 6371, t = Math.PI / 180;
    const dLat = (b.lat - a.lat) * t, dLng = (b.lng - a.lng) * t;
    const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * t) * Math.cos(b.lat * t) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(x));
  };
  K.km = (d) => d == null ? '' : (d < 1 ? Math.round(d * 1000) + ' m' : d.toFixed(1).replace('.', ',') + ' km');
  K.ago = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'baru saja' : m < 60 ? m + ' menit lalu' : Math.round(m / 60) + ' jam lalu'; };
  K.navUrl = (p) => 'https://www.google.com/maps/dir/?api=1&destination=' + p.lat + ',' + p.lng;
  K.waUrl = (phone) => 'https://wa.me/' + K.normPhone(phone);

  K.getPos = (timeout) => new Promise((resolve, reject) => {
    if (!navigator.geolocation) { reject(new Error('nogeo')); return; }
    navigator.geolocation.getCurrentPosition((p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }), reject,
      { enableHighAccuracy: true, timeout: timeout || 15000, maximumAge: 30000 });
  });

  K.authError = (e) => {
    const c = (e && e.code) || '';
    if (c.includes('email-already-in-use')) return 'Nomor HP ini sudah terdaftar. Silakan masuk.';
    if (c.includes('invalid-credential') || c.includes('wrong-password') || c.includes('user-not-found')) return 'Nomor HP atau kata sandi salah.';
    if (c.includes('weak-password')) return 'Kata sandi minimal 6 karakter.';
    if (c.includes('too-many-requests')) return 'Terlalu banyak percobaan. Coba lagi beberapa menit lagi.';
    if (c.includes('network')) return 'Tidak ada internet. Periksa sambungan Anda.';
    if (c.includes('permission-denied')) return 'Akses ditolak server. Aturan keamanan Firebase belum dipasang?';
    return 'Terjadi kesalahan: ' + (c || (e && e.message) || e);
  };

  // Perkecil foto (maks. 1000 px, JPEG) supaya muat disimpan di Firestore (< 240 KB per foto).
  K.shrinkImage = (file) => new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      let side = 1000, q = 0.72, out = '';
      for (let i = 0; i < 6; i++) {
        const k = Math.min(1, side / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        out = c.toDataURL('image/jpeg', q);
        if (out.length < 240000) { resolve(out); return; }
        side = Math.round(side * 0.8); q = Math.max(0.5, q - 0.06);
      }
      reject(new Error('terlalu besar'));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('bukan gambar')); };
    img.src = url;
  });

  if (!K.configured) return;

  const app = F.initializeApp(window.FIREBASE_CONFIG);
  const auth = F.getAuth(app);
  const db = F.initializeFirestore(app, { experimentalAutoDetectLongPolling: true });
  if (/[?&]emu=1/.test(location.search)) {
    F.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    F.connectFirestoreEmulator(db, '127.0.0.1', 8080);
  }
  K.F = F; K.auth = auth; K.db = db;
  K.doc = (...p) => F.doc(db, ...p);
  K.col = (...p) => F.collection(db, ...p);
  K.listen = (ref, cb, onErr) => F.onSnapshot(ref, cb, (e) => { console.error(e); if (onErr) onErr(e); else toast(K.authError(e)); });
  K.byField = (colName, field, val) => F.query(K.col(colName), F.where(field, '==', val));

  K.onAuth = (cb) => F.onAuthStateChanged(auth, cb);
  K.register = async (phone, pass, name) => {
    const c = await F.createUserWithEmailAndPassword(auth, K.emailOf(phone), pass);
    await F.setDoc(K.doc('users', c.user.uid), { name: name, phone: K.normPhone(phone), created: Date.now() });
    return c.user;
  };
  K.login = (phone, pass) => F.signInWithEmailAndPassword(auth, K.emailOf(phone), pass);
  K.logout = () => F.signOut(auth);

  /* Peta (Leaflet + OpenStreetMap). Satu peta dipakai ulang supaya tidak berkedip saat layar digambar ulang. */
  let mapEl = null, map = null, marks = {};
  K.mountMap = (slotId) => {
    const slot = document.getElementById(slotId);
    if (!slot || !window.L) return null;
    if (!mapEl) {
      mapEl = document.createElement('div'); mapEl.className = 'lmap';
      slot.replaceWith(mapEl);
      map = L.map(mapEl, { zoomControl: true, attributionControl: true }).setView([-7.7956, 110.3695], 13);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap' }).addTo(map);
    } else slot.replaceWith(mapEl);
    setTimeout(() => map.invalidateSize(), 0);
    return map;
  };
  K.mark = (name, pos, color, label, opts) => {
    if (!map) return null;
    if (!pos || pos.lat == null) { if (marks[name]) { marks[name].remove(); delete marks[name]; } return null; }
    const icon = L.divIcon({ className: '', html: '<span class="mk" style="background:' + color + '">' + (label || '') + '</span>', iconSize: [30, 30], iconAnchor: [15, 15] });
    if (!marks[name]) {
      marks[name] = L.marker([pos.lat, pos.lng], Object.assign({ icon: icon }, opts || {})).addTo(map);
    } else marks[name].setLatLng([pos.lat, pos.lng]);
    return marks[name];
  };
  K.clearMarks = () => { Object.keys(marks).forEach((k) => marks[k].remove()); marks = {}; };
  K.fit = () => {
    const pts = Object.keys(marks).map((k) => marks[k].getLatLng());
    if (!map || !pts.length) return;
    if (pts.length === 1) map.setView(pts[0], 15); else map.fitBounds(L.latLngBounds(pts), { padding: [40, 40], maxZoom: 16 });
  };
  K.map = () => map;

  /* Layar masuk / daftar (dipakai kedua aplikasi). */
  K.authView = (o) => {
    const reg = o.mode === 'daftar';
    return '<header class="top"><div class="brand"><span class="mark">' + ic('bolt', 18) + '</span>' + o.appName + '</div>' +
      '<h1 style="margin-top:16px">' + (reg ? 'Daftar akun baru' : 'Masuk') + '</h1><div class="sub">' + (reg ? o.regSub : 'Pakai nomor HP dan kata sandi Anda') + '</div></header>' +
      '<main><form id="af" class="card" onsubmit="return false">' +
      (reg ? '<label class="f" for="a_name" style="margin-top:0">Nama</label><input class="input" id="a_name" required autocomplete="name">' : '') +
      '<label class="f" for="a_phone"' + (reg ? '' : ' style="margin-top:0"') + '>Nomor HP</label><input class="input" id="a_phone" required inputmode="tel" autocomplete="tel" placeholder="08xxxxxxxxxx">' +
      (reg && o.extra ? o.extra : '') +
      '<label class="f" for="a_pass">Kata sandi</label><input class="input" id="a_pass" type="password" required minlength="6" autocomplete="' + (reg ? 'new-password' : 'current-password') + '" placeholder="Minimal 6 karakter">' +
      '<div id="a_err" class="small" style="color:var(--danger);margin-top:10px" role="alert"></div>' +
      '<button class="btn" style="margin-top:14px" id="a_btn" onclick="KLB.submitAuth()">' + (reg ? 'Daftar' : 'Masuk') + '</button></form>' +
      '<button class="btn ghost" onclick="go(\'' + (reg ? 'masuk' : 'daftar') + '\')">' + (reg ? 'Sudah punya akun? Masuk' : 'Belum punya akun? Daftar') + '</button>' +
      '<p class="testnote">Simpan kata sandi Anda baik-baik. Untuk sementara belum ada fitur lupa kata sandi.</p></main>';
  };
  let authOpts = null;
  K.useAuth = (o) => { authOpts = o; };
  K.submitAuth = async () => {
    const f = document.getElementById('af');
    if (!f.reportValidity()) return;
    const err = document.getElementById('a_err'), btn = document.getElementById('a_btn');
    const phone = document.getElementById('a_phone').value, pass = document.getElementById('a_pass').value;
    if (!K.phoneOk(phone)) { err.textContent = 'Nomor HP belum benar. Contoh: 081234567890'; return; }
    const vals = {};
    f.querySelectorAll('input').forEach((el) => { vals[el.id] = el.value.trim(); });
    btn.disabled = true; btn.textContent = 'Mohon tunggu…'; err.textContent = '';
    try {
      if (route()[0] === 'daftar') {
        const u = await K.register(phone, pass, vals.a_name);
        if (authOpts && authOpts.afterRegister) await authOpts.afterRegister(u, vals);
      } else await K.login(phone, pass);
      location.hash = 'home';
    } catch (e) {
      console.error(e);
      const er = document.getElementById('a_err'), b = document.getElementById('a_btn');
      if (er) er.textContent = K.authError(e); else toast(K.authError(e));
      if (b) { b.disabled = false; b.textContent = route()[0] === 'daftar' ? 'Daftar' : 'Masuk'; }
    }
  };

  K.notConfiguredView = (appName) => '<header class="top"><div class="brand"><span class="mark">' + ic('bolt', 18) + '</span>' + appName + '</div></header>' +
    '<main><div class="card"><h2>Server belum disambungkan</h2><p class="small muted" style="margin:0">Aplikasi ini perlu disambungkan ke server Firebase dulu. Hubungi pengelola Kurir Lokal.</p></div></main>';
})();

/* Chat per order (dipakai kedua aplikasi). */
(function () {
  const K = window.KLB;
  if (!K.configured) return;
  const C = K.chat = { id: null, msgs: [], unsub: null, onNew: null };
  const seenKey = (id) => 'kl_seen_' + id;
  C.start = (orderId, myUid, onChange) => {
    if (C.id === orderId) return;
    C.stop(); C.id = orderId; C.msgs = []; let first = true;
    C.unsub = K.listen(K.col('orders', orderId, 'chat'), (snap) => {
      const before = C.msgs.length;
      C.msgs = snap.docs.map((d) => Object.assign({ id: d.id }, d.data())).sort((a, b) => a.at - b.at);
      const fresh = C.msgs.slice(before).filter((m) => m.from !== myUid);
      if (!first && fresh.length && route()[0] !== 'chat') toast('Pesan baru: ' + String(fresh[fresh.length - 1].text).slice(0, 60));
      first = false;
      if (route()[0] === 'chat') C.markSeen();
      if (onChange) onChange();
    }, () => {});
  };
  C.stop = () => { if (C.unsub) C.unsub(); C.unsub = null; C.id = null; C.msgs = []; };
  C.markSeen = () => { if (C.id) try { localStorage.setItem(seenKey(C.id), String(Date.now())); } catch (e) {} };
  C.unread = (myUid) => {
    if (!C.id) return 0;
    const seen = Number(localStorage.getItem(seenKey(C.id)) || 0);
    return C.msgs.filter((m) => m.from !== myUid && m.at > seen).length;
  };
  C.logHTML = (myUid) => C.msgs.length ? C.msgs.map((m) => '<div class="bubble' + (m.from === myUid ? ' me' : '') + '">' + esc(m.text) + '<span class="t">' + fmtTime(m.at) + '</span></div>').join('')
    : '<div class="empty">Belum ada pesan. Tulis pesan pertama di bawah.</div>';
  C.view = (title, myUid) => '<header class="top slim"><button class="iconbtn" aria-label="Kembali" onclick="history.back()">' + ic('back') + '</button><h1>' + esc(title) + '</h1></header>' +
    '<main><div class="chatlog" id="chatlog">' + C.logHTML(myUid) + '</div></main>' +
    '<form class="chatbar" onsubmit="KLB.chat.send(\'' + myUid + '\');return false"><div class="in"><input class="input" id="chatin" placeholder="Tulis pesan…" autocomplete="off" maxlength="500"><button class="btn sm" style="width:auto" type="submit">Kirim</button></div></form>';
  C.refreshLog = (myUid) => { const el = document.getElementById('chatlog'); if (el) { el.innerHTML = C.logHTML(myUid); window.scrollTo(0, document.body.scrollHeight); } };
  C.send = async (myUid) => {
    const inp = document.getElementById('chatin'); const text = inp.value.trim();
    if (!text || !C.id) return;
    inp.value = '';
    try { await K.F.addDoc(K.col('orders', C.id, 'chat'), { from: myUid, text: text, at: Date.now() }); }
    catch (e) { inp.value = text; toast(K.authError(e)); }
  };
})();
