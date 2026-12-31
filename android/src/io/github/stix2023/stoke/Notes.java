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
  static void show(Context c, String tag, String title, String body, String url) { show(c, null, tag, title, body, url, null); }
  /** `later` holds the choices for putting it off, worked out by the server. */
  static void show(Context c, String key, String tag, String title, String body, String url, JSONArray later) {
    Intent i = new Intent(c, Main.class).putExtra("go", url).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); PendingIntent p = PendingIntent.getActivity(c, tag.hashCode(), i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    Notification.Builder b = new Notification.Builder(c, tag.equals("focus") ? "focus" : "streak").setSmallIcon(R.drawable.mark).setColor(c.getColor(R.color.flame)).setContentTitle(title).setContentText(body).setStyle(new Notification.BigTextStyle().bigText(body)).setContentIntent(p).setAutoCancel(true);
    for (int k = 0; key != null && later != null && k < later.length() && k < 3; k++) try {
      JSONObject l = later.getJSONObject(k), n = new JSONObject().put("key", key).put("tag", tag).put("title", title).put("body", body).put("url", url); if (l.has("mins")) n.put("mins", l.getInt("mins")); else n.put("at", l.getLong("at"));
      Intent z = new Intent(c, Alarm.class).setAction("io.github.stix2023.stoke.SNOOZE").putExtra("n", n.toString()); b.addAction(new Notification.Action.Builder(null, l.getString("text"), PendingIntent.getBroadcast(c, (tag + k).hashCode(), z, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE)).build());
    } catch (JSONException e) { Log.w(Engine.TAG, "Snooze button", e); }
    manager(c).notify(tag, 1, b.build());
  }
  /* Reminders that were put off. One per kind: a newer one takes its place. */
  static synchronized JSONArray snoozed(Context c) { try { return new JSONArray(prefs(c).getString("snoozed", "[]")); } catch (JSONException e) { return new JSONArray(); } }
  static synchronized void unsnooze(Context c, String tag) { JSONArray l = snoozed(c), o = new JSONArray(); for (int i = 0; i < l.length(); i++) if (!tag.equals(l.optJSONObject(i).optString("tag"))) o.put(l.optJSONObject(i)); prefs(c).edit().putString("snoozed", o.toString()).commit(); }
  static synchronized void snooze(Context c, JSONObject n) throws JSONException { unsnooze(c, n.getString("tag")); JSONArray l = snoozed(c); l.put(n); prefs(c).edit().putString("snoozed", l.toString()).commit(); }
  static JSONArray planned(Context c) { try { return new JSONArray(new String(Files.readAllBytes(new File(c.getFilesDir(), "data/alarms.json").toPath()), "UTF-8")); } catch (Exception e) { return new JSONArray(); } }
  static SharedPreferences prefs(Context c) { return c.getSharedPreferences("alarms", 0); }
  static boolean shown(Context c, String key) { return prefs(c).getString("shown", "").contains("|" + key + "|"); }
  static void shownNow(Context c, String key) { String s = prefs(c).getString("shown", "|") + key + "|"; prefs(c).edit().putString("shown", s.length() > 600 ? "|" + s.substring(s.indexOf('|', s.length() - 400) + 1) : s).commit(); }

  /** A reminder that came due while Stoke was open: look again in ten minutes. */
  static void hold(Context c, String key) { String h = held(c, key) ? prefs(c).getString("held", "|") : prefs(c).getString("held", "|") + key + "|"; prefs(c).edit().putString("held", h.length() > 600 ? "|" + key + "|" : h).putLong("again", System.currentTimeMillis() + 600000).commit(); }
  private static boolean held(Context c, String key) { return prefs(c).getString("held", "").contains("|" + key + "|"); }

  /** Sets one alarm, for the next reminder that hasn't been shown or was put off. */
  static synchronized void schedule(Context c) {
    AlarmManager am = c.getSystemService(AlarmManager.class); PendingIntent p = PendingIntent.getBroadcast(c, 1, new Intent(c, Alarm.class).setAction("io.github.stix2023.stoke.ALARM"), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE); JSONArray l = planned(c); long now = System.currentTimeMillis();
    long best = Long.MAX_VALUE; String what = "";
    for (int i = 0; i < l.length(); i++) { JSONObject o = l.optJSONObject(i); if (o == null || shown(c, o.optString("key"))) continue; long at = o.optLong("at"); if (at <= now && held(c, o.optString("key"))) at = prefs(c).getLong("again", 0); if (at > now && at < best) { best = at; what = o.optString("key"); } }
    JSONArray z = snoozed(c); for (int i = 0; i < z.length(); i++) { JSONObject o = z.optJSONObject(i); long at = o.optLong("at"); if (at < now - 3 * 3600000L) continue; at = Math.max(at, now + 5000); if (at < best) { best = at; what = "snoozed " + o.optString("key"); } } // the phone may have been off when it was due
    if (best < Long.MAX_VALUE) { try { if (Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms()) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, best, p); else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, best, p); } catch (SecurityException e) { am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, best, p); } Log.i(Engine.TAG, "Next reminder " + what + " in " + (best - now) / 1000 + "s"); return; }
    am.cancel(p);
  }
}
