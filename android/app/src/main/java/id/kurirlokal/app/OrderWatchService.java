package id.kurirlokal.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Notification;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.os.PowerManager;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;

/**
 * Layanan latar depan yang berjalan selama driver ONLINE, juga saat aplikasi ditutup.
 * Setiap beberapa detik ia menanyakan ke Firestore (REST) apakah ada order baru,
 * lalu membunyikan notifikasi untuk order dalam 15 km. Saat aplikasi terbuka di layar,
 * pengecekan dilewati karena aplikasi sendiri sudah mendengarkan order secara langsung.
 * Lokasi driver juga dikirim dari sini saat aplikasi tidak di layar.
 */
public class OrderWatchService extends Service {
    private static final String TAG = "KLWatch";
    private static final String PREFS = "kl_watch";
    private static final long POLL_MS = 15000;
    private static final double RADIUS_KM = 15;
    private static volatile OrderWatchService running;

    private HandlerThread thread;
    private Handler handler;
    private PowerManager.WakeLock wake;
    private LocationManager lm;
    private LocationListener listener;
    private volatile Location loc;
    private Location lastSentLoc;
    private long lastSentAt;
    private long cursor;
    private String idToken;
    private long idTokenExp;
    private int failures;
    private final Runnable tickR = this::tick;

    // ---------- Dipanggil dari aplikasi ----------

    /** Simpan sesi lalu jalankan (atau perbarui) layanan. */
    static void start(Context c, String uid, String refreshToken, String apiKey, String projectId, boolean watchOrders, boolean waitingPick) {
        SharedPreferences.Editor e = c.getSharedPreferences(PREFS, MODE_PRIVATE).edit()
                .putBoolean("active", true).putString("uid", uid).putString("apiKey", apiKey).putString("projectId", projectId)
                .putBoolean("orders", watchOrders).putBoolean("waiting", waitingPick);
        if (refreshToken != null && !refreshToken.isEmpty()) e.putString("refresh", refreshToken);
        e.apply();
        OrderWatchService s = running;
        if (s != null) { s.updateStatus(); return; }
        Intent i = new Intent(c, OrderWatchService.class);
        try {
            if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i); else c.startService(i);
        } catch (Exception ex) {
            Log.w(TAG, "Tidak bisa memulai layanan", ex);
        }
    }

    static void stop(Context c) {
        c.getSharedPreferences(PREFS, MODE_PRIVATE).edit().putBoolean("active", false).apply();
        c.stopService(new Intent(c, OrderWatchService.class));
    }

    static boolean isRunning() { return running != null; }

    // ---------- Siklus hidup ----------

    @Override
    public void onCreate() {
        super.onCreate();
        running = this;
        cursor = System.currentTimeMillis() - 3 * 60000;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        goForeground();
        SharedPreferences p = prefs();
        if (!p.getBoolean("active", false) || p.getString("refresh", null) == null) {
            stopSelf();
            return START_NOT_STICKY;
        }
        if (thread == null) {
            PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
            wake = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "KurirLokal:online");
            wake.setReferenceCounted(false);
            wake.acquire();
            thread = new HandlerThread("kl-watch");
            thread.start();
            handler = new Handler(thread.getLooper());
            startLocation();
            handler.post(tickR);
        }
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        running = null;
        if (lm != null && listener != null) try { lm.removeUpdates(listener); } catch (Exception ignored) { }
        if (thread != null) thread.quitSafely();
        if (wake != null && wake.isHeld()) wake.release();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }

    private SharedPreferences prefs() { return getSharedPreferences(PREFS, MODE_PRIVATE); }

    private boolean hasLocationPerm() {
        return Build.VERSION.SDK_INT < 23
                || checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
                || checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    private String statusText() {
        return prefs().getBoolean("orders", true)
                ? "Menunggu order. Notifikasi akan berbunyi saat ada order baru."
                : "Order sedang berjalan. Lokasi Anda tetap terkirim.";
    }

    private void goForeground() {
        Notification n = Notif.status(this, statusText());
        if (Build.VERSION.SDK_INT >= 29) {
            if (hasLocationPerm()) {
                try { startForeground(Notif.ID_STATUS, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION); return; }
                catch (Exception e) { Log.w(TAG, "Jenis lokasi ditolak, pakai dataSync", e); }
            }
            try { startForeground(Notif.ID_STATUS, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC); return; }
            catch (Exception e) { Log.w(TAG, "dataSync ditolak", e); }
        }
        startForeground(Notif.ID_STATUS, n);
    }

    void updateStatus() {
        try {
            android.app.NotificationManager nm = (android.app.NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            nm.notify(Notif.ID_STATUS, Notif.status(this, statusText()));
        } catch (Exception ignored) { }
        if (handler != null) handler.post(tickR);
    }

    @SuppressLint("MissingPermission")
    private void startLocation() {
        if (!hasLocationPerm()) return;
        lm = (LocationManager) getSystemService(LOCATION_SERVICE);
        listener = new LocationListener() {
            @Override public void onLocationChanged(Location l) { loc = l; }
            @Override public void onStatusChanged(String s, int i, Bundle b) { }
            @Override public void onProviderEnabled(String s) { }
            @Override public void onProviderDisabled(String s) { }
        };
        for (String prov : new String[]{LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER}) {
            try {
                if (!lm.isProviderEnabled(prov)) continue;
                Location last = lm.getLastKnownLocation(prov);
                if (last != null && (loc == null || last.getTime() > loc.getTime())) loc = last;
                lm.requestLocationUpdates(prov, 20000, 30, listener, thread.getLooper());
            } catch (Exception e) { Log.w(TAG, "Lokasi " + prov, e); }
        }
    }

    // ---------- Putaran pengecekan ----------

    private synchronized void tick() {
        handler.removeCallbacks(tickR);
        long delay = POLL_MS;
        try {
            SharedPreferences p = prefs();
            if (!p.getBoolean("active", false)) { stopSelf(); return; }
            boolean inApp = MainActivity.visible;
            if (!inApp) {
                sendLocation();
                if (p.getBoolean("orders", true)) checkNewOrders();
                if (p.getBoolean("waiting", false)) checkPicked();
            }
            failures = 0;
        } catch (Exception e) {
            failures++;
            delay = Math.min(POLL_MS * (1L << Math.min(failures, 3)), 120000);
            Log.w(TAG, "Gagal cek order", e);
        }
        handler.postDelayed(tickR, delay);
    }

    private String base() {
        return "https://firestore.googleapis.com/v1/projects/" + prefs().getString("projectId", "") + "/databases/(default)/documents";
    }

    private String token() throws Exception {
        if (idToken != null && System.currentTimeMillis() < idTokenExp - 120000) return idToken;
        SharedPreferences p = prefs();
        String body = "grant_type=refresh_token&refresh_token=" + URLEncoder.encode(p.getString("refresh", ""), "UTF-8");
        JSONObject r = new JSONObject(http("POST", "https://securetoken.googleapis.com/v1/token?key=" + p.getString("apiKey", ""),
                "application/x-www-form-urlencoded", body, null));
        idToken = r.getString("id_token");
        idTokenExp = System.currentTimeMillis() + r.optLong("expires_in", 3600) * 1000;
        String nr = r.optString("refresh_token", "");
        if (!nr.isEmpty()) p.edit().putString("refresh", nr).apply();
        return idToken;
    }

    private static String http(String method, String url, String type, String body, String bearer) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(15000);
        c.setReadTimeout(20000);
        if ("PATCH".equals(method)) { c.setRequestMethod("POST"); c.setRequestProperty("X-HTTP-Method-Override", "PATCH"); }
        else c.setRequestMethod(method);
        if (bearer != null) c.setRequestProperty("Authorization", "Bearer " + bearer);
        if (body != null) {
            c.setDoOutput(true);
            c.setRequestProperty("Content-Type", type);
            try (OutputStream o = c.getOutputStream()) { o.write(body.getBytes(StandardCharsets.UTF_8)); }
        }
        int code = c.getResponseCode();
        InputStream in = code < 400 ? c.getInputStream() : c.getErrorStream();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        if (in != null) { byte[] buf = new byte[8192]; int n; while ((n = in.read(buf)) > 0) out.write(buf, 0, n); in.close(); }
        String res = out.toString("UTF-8");
        c.disconnect();
        if (code >= 400) throw new Exception("HTTP " + code + ": " + res);
        return res;
    }

    private JSONArray runQuery(JSONObject structuredQuery) throws Exception {
        JSONObject body = new JSONObject().put("structuredQuery", structuredQuery);
        return new JSONArray(http("POST", base() + ":runQuery", "application/json", body.toString(), token()));
    }

    private static JSONObject fieldFilter(String field, String op, JSONObject value) throws Exception {
        return new JSONObject().put("fieldFilter", new JSONObject()
                .put("field", new JSONObject().put("fieldPath", field)).put("op", op).put("value", value));
    }

    private static String str(JSONObject f, String k) {
        JSONObject v = f.optJSONObject(k);
        return v == null ? "" : v.optString("stringValue", "");
    }

    private static Double num(JSONObject f, String k) {
        JSONObject v = f == null ? null : f.optJSONObject(k);
        if (v == null) return null;
        if (v.has("integerValue")) return Double.parseDouble(v.optString("integerValue"));
        if (v.has("doubleValue")) return v.optDouble("doubleValue");
        return null;
    }

    private static final String[][] SVC = {{"ojek", "Ojek"}, {"barang", "Kirim Barang"}, {"makanan", "Pesan Makanan"}, {"belanja", "Titip Belanja"}};

    static String svcName(String k) {
        for (String[] s : SVC) if (s[0].equals(k)) return s[1];
        return "Order";
    }

    static String km(double d) {
        return d < 1 ? Math.round(d * 1000) + " m" : String.format(java.util.Locale.US, "%.1f", d).replace('.', ',') + " km";
    }

    /** Order dengan waktu dibuat setelah pengecekan terakhir. */
    private void checkNewOrders() throws Exception {
        String uid = prefs().getString("uid", "");
        JSONObject q = new JSONObject()
                .put("from", new JSONArray().put(new JSONObject().put("collectionId", "orders")))
                .put("where", fieldFilter("created", "GREATER_THAN", new JSONObject().put("integerValue", String.valueOf(cursor))))
                .put("orderBy", new JSONArray().put(new JSONObject().put("field", new JSONObject().put("fieldPath", "created")).put("direction", "ASCENDING")))
                .put("limit", 30);
        JSONArray res = runQuery(q);
        for (int i = 0; i < res.length(); i++) {
            JSONObject doc = res.getJSONObject(i).optJSONObject("document");
            if (doc == null) continue;
            JSONObject f = doc.optJSONObject("fields");
            if (f == null) continue;
            Double created = num(f, "created");
            if (created != null && created > cursor) cursor = created.longValue();
            if (!"open".equals(str(f, "status")) || uid.equals(str(f, "customerId"))) continue;
            String name = doc.getString("name");
            String id = name.substring(name.lastIndexOf('/') + 1);
            Double d = null;
            JSONObject posV = f.optJSONObject("pos");
            JSONObject pos = posV == null || posV.optJSONObject("mapValue") == null ? null : posV.optJSONObject("mapValue").optJSONObject("fields");
            Double lat = num(pos, "lat"), lng = num(pos, "lng");
            Location l = loc;
            if (l != null && lat != null && lng != null) {
                float[] out = new float[1];
                Location.distanceBetween(l.getLatitude(), l.getLongitude(), lat, lng, out);
                d = out[0] / 1000.0;
                if (d > RADIUS_KM) continue;
            }
            String title = "Order baru: " + svcName(str(f, "svc")) + (d != null ? " · " + km(d) : "");
            String text = str(f, "customerName") + "\nDari: " + str(f, "from") + "\nKe: " + str(f, "to");
            Notif.order(this, id, title, text);
        }
    }

    /** Driver sudah kirim tawaran: beri tahu kalau pelanggan memilih tawarannya. */
    private void checkPicked() throws Exception {
        String uid = prefs().getString("uid", "");
        JSONObject where = new JSONObject().put("compositeFilter", new JSONObject().put("op", "AND").put("filters", new JSONArray()
                .put(fieldFilter("driverId", "EQUAL", new JSONObject().put("stringValue", uid)))
                .put(fieldFilter("status", "EQUAL", new JSONObject().put("stringValue", "taken")))));
        JSONObject q = new JSONObject()
                .put("from", new JSONArray().put(new JSONObject().put("collectionId", "orders")))
                .put("where", where).put("limit", 1);
        JSONArray res = runQuery(q);
        for (int i = 0; i < res.length(); i++) {
            JSONObject doc = res.getJSONObject(i).optJSONObject("document");
            if (doc == null) continue;
            JSONObject f = doc.optJSONObject("fields");
            String name = doc.getString("name");
            String id = name.substring(name.lastIndexOf('/') + 1);
            Notif.order(this, "pilih_" + id, "Tawaran Anda dipilih!",
                    str(f, "customerName") + " memilih Anda untuk " + svcName(str(f, "svc")) + ". Buka aplikasi untuk mulai jalan.");
            prefs().edit().putBoolean("waiting", false).putBoolean("orders", false).apply();
            updateStatusText();
        }
    }

    private void updateStatusText() {
        try {
            android.app.NotificationManager nm = (android.app.NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            nm.notify(Notif.ID_STATUS, Notif.status(this, statusText()));
        } catch (Exception ignored) { }
    }

    /** Kirim lokasi driver ke server (paling sering tiap 60 detik atau bila pindah > 100 m). */
    private void sendLocation() throws Exception {
        Location l = loc;
        if (l == null) return;
        long now = System.currentTimeMillis();
        boolean moved = lastSentLoc == null || l.distanceTo(lastSentLoc) > 100;
        if (!moved && now - lastSentAt < 60000) return;
        if (now - lastSentAt < 20000) return;
        String uid = prefs().getString("uid", "");
        JSONObject fields = new JSONObject()
                .put("lat", new JSONObject().put("doubleValue", l.getLatitude()))
                .put("lng", new JSONObject().put("doubleValue", l.getLongitude()))
                .put("locAt", new JSONObject().put("integerValue", String.valueOf(now)));
        String url = base() + "/drivers/" + uid + "?updateMask.fieldPaths=lat&updateMask.fieldPaths=lng&updateMask.fieldPaths=locAt&currentDocument.exists=true";
        http("PATCH", url, "application/json", new JSONObject().put("fields", fields).toString(), token());
        lastSentLoc = l;
        lastSentAt = now;
    }
}
