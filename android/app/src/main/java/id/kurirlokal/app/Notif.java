package id.kurirlokal.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/** Notifikasi aplikasi driver: order baru (bersuara) dan status "sedang online" (diam). */
public final class Notif {
    static final String CH_ORDER = "order_baru";
    static final String CH_STATUS = "status_online";
    static final int ID_STATUS = 1;
    private static final long[] VIBRATE = {0, 600, 250, 600, 250, 600};

    private Notif() { }

    static void channels(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        NotificationChannel order = new NotificationChannel(CH_ORDER, "Order baru", NotificationManager.IMPORTANCE_HIGH);
        order.setDescription("Bunyi dan notifikasi saat ada order baru di sekitar Anda");
        order.enableVibration(true);
        order.setVibrationPattern(VIBRATE);
        order.enableLights(true);
        order.setLightColor(Color.parseColor("#F5A524"));
        order.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        order.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION),
                new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_EVENT)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
        nm.createNotificationChannel(order);
        NotificationChannel st = new NotificationChannel(CH_STATUS, "Status online", NotificationManager.IMPORTANCE_LOW);
        st.setDescription("Tanda bahwa aplikasi sedang menunggu order");
        st.setShowBadge(false);
        nm.createNotificationChannel(st);
    }

    static boolean enabled(Context c) {
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 24 && !nm.areNotificationsEnabled()) return false;
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = nm.getNotificationChannel(CH_ORDER);
            if (ch != null && ch.getImportance() == NotificationManager.IMPORTANCE_NONE) return false;
        }
        return true;
    }

    private static PendingIntent openApp(Context c, String orderId) {
        Intent i = new Intent(c, MainActivity.class)
                .setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP)
                .putExtra("order", orderId == null ? "" : orderId);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0);
        return PendingIntent.getActivity(c, orderId == null ? 0 : orderId.hashCode(), i, flags);
    }

    private static Notification.Builder builder(Context c, String channel) {
        return Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, channel) : new Notification.Builder(c);
    }

    /** Notifikasi status selama layanan berjalan. */
    static Notification status(Context c, String text) {
        channels(c);
        Notification.Builder b = builder(c, CH_STATUS)
                .setSmallIcon(R.drawable.ic_notif)
                .setColor(Color.parseColor("#17324D"))
                .setContentTitle("Anda online")
                .setContentText(text)
                .setOngoing(true)
                .setShowWhen(false)
                .setContentIntent(openApp(c, null));
        if (Build.VERSION.SDK_INT < 26) b.setPriority(Notification.PRIORITY_LOW);
        return b.build();
    }

    /** Tampilkan notifikasi order (sekali saja per kunci, walau dipanggil dari aplikasi dan layanan). */
    static synchronized void order(Context c, String key, String title, String text) {
        if (key == null || key.isEmpty()) return;
        SharedPreferences p = c.getSharedPreferences("kl_notif", Context.MODE_PRIVATE);
        String seen = p.getString("seen", "");
        List<String> ids = new ArrayList<>(Arrays.asList(seen.isEmpty() ? new String[0] : seen.split(",")));
        if (ids.contains(key)) return;
        ids.add(key);
        while (ids.size() > 200) ids.remove(0);
        p.edit().putString("seen", android.text.TextUtils.join(",", ids)).apply();

        channels(c);
        Uri sound = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
        Notification.Builder b = builder(c, CH_ORDER)
                .setSmallIcon(R.drawable.ic_notif)
                .setColor(Color.parseColor("#F5A524"))
                .setContentTitle(title)
                .setContentText(text)
                .setStyle(new Notification.BigTextStyle().bigText(text))
                .setAutoCancel(true)
                .setCategory(Notification.CATEGORY_MESSAGE)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setContentIntent(openApp(c, key));
        if (Build.VERSION.SDK_INT < 26) {
            b.setPriority(Notification.PRIORITY_HIGH).setSound(sound).setVibrate(VIBRATE);
        }
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        try { nm.notify(key.hashCode(), b.build()); } catch (SecurityException ignored) { }
    }
}
