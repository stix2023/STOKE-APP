package io.github.stix2023.stoke;

import android.app.*;
import android.content.*;
import android.os.Build;
import android.util.Log;
import java.io.File;
import java.nio.file.Files;
import org.json.*;

/** Notifications, and the alarm that shows the next one while Stoke is closed. */
final class Notes {
  static NotificationManager manager(Context c) {
    NotificationManager m = c.getSystemService(NotificationManager.class);
    m.createNotificationChannel(new NotificationChannel("streak", "Streak reminders", NotificationManager.IMPORTANCE_HIGH)); m.createNotificationChannel(new NotificationChannel("focus", "Focus timer", NotificationManager.IMPORTANCE_HIGH)); return m;
  }
  /** Tells the pages what the phone allows, and whether the widget is on the home screen. */
  static void allowed(Context c) {
    boolean alarm = Build.VERSION.SDK_INT < 31 || c.getSystemService(AlarmManager.class).canScheduleExactAlarms(), battery = c.getSystemService(android.os.PowerManager.class).isIgnoringBatteryOptimizations(c.getPackageName()), mic = c.checkSelfPermission(android.Manifest.permission.RECORD_AUDIO) == android.content.pm.PackageManager.PERMISSION_GRANTED; int widgets = 0;
    try { widgets = android.appwidget.AppWidgetManager.getInstance(c).getAppWidgetIds(new ComponentName(c, Streak.class)).length; } catch (Exception e) { Log.w(Engine.TAG, "Widgets", e); }
    Engine.send("{\"allowed\":" + manager(c).areNotificationsEnabled() + ",\"perms\":{\"alarm\":" + alarm + ",\"battery\":" + battery + ",\"mic\":" + mic + "},\"widgets\":" + widgets + "}");
  }
  static void show(Context c, String tag, String title, String body, String url) {
    Intent i = new Intent(c, Main.class).putExtra("go", url).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); PendingIntent p = PendingIntent.getActivity(c, tag.hashCode(), i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    manager(c).notify(tag, 1, new Notification.Builder(c, tag.equals("focus") ? "focus" : "streak").setSmallIcon(R.drawable.mark).setColor(c.getColor(R.color.flame)).setContentTitle(title).setContentText(body).setStyle(new Notification.BigTextStyle().bigText(body)).setContentIntent(p).setAutoCancel(true).build());
  }
  static JSONArray planned(Context c) { try { return new JSONArray(new String(Files.readAllBytes(new File(c.getFilesDir(), "data/alarms.json").toPath()), "UTF-8")); } catch (Exception e) { return new JSONArray(); } }
  static SharedPreferences prefs(Context c) { return c.getSharedPreferences("alarms", 0); }
  static boolean shown(Context c, String key) { return prefs(c).getString("shown", "").contains("|" + key + "|"); }
  static void shownNow(Context c, String key) { String s = prefs(c).getString("shown", "|") + key + "|"; prefs(c).edit().putString("shown", s.length() > 600 ? "|" + s.substring(s.indexOf('|', s.length() - 400) + 1) : s).commit(); }

  /** A reminder that came due while Stoke was open: look again in ten minutes. */
  static void hold(Context c, String key) { prefs(c).edit().putString("held", key).putLong("again", System.currentTimeMillis() + 600000).commit(); }

  /** Sets one alarm, for the next reminder that hasn't been shown. */
  static synchronized void schedule(Context c) {
    AlarmManager am = c.getSystemService(AlarmManager.class); PendingIntent p = PendingIntent.getBroadcast(c, 1, new Intent(c, Alarm.class).setAction("io.github.stix2023.stoke.ALARM"), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE); JSONArray l = planned(c); long now = System.currentTimeMillis();
    for (int i = 0; i < l.length(); i++) { JSONObject o = l.optJSONObject(i); if (o == null || shown(c, o.optString("key"))) continue; long at = o.optLong("at"); if (at <= now && o.optString("key").equals(prefs(c).getString("held", ""))) at = prefs(c).getLong("again", 0); if (at <= now) continue;
      try { if (Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms()) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, p); else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, p); } catch (SecurityException e) { am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, p); } Log.i(Engine.TAG, "Next reminder " + o.optString("key") + " in " + (at - now) / 1000 + "s"); return; }
    am.cancel(p);
  }
}
