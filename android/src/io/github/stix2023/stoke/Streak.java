package io.github.stix2023.stoke;

import android.app.*;
import android.appwidget.*;
import android.content.*;
import android.os.Bundle;
import android.util.Log;
import android.widget.RemoteViews;
import java.io.File;
import java.nio.file.Files;
import org.json.*;

/** The home screen widget: the streak, and the buddy's mood. The server works the moods out ahead of time (server/widget.js). */
public class Streak extends AppWidgetProvider {
  static void refresh(Context c) { try { AppWidgetManager m = AppWidgetManager.getInstance(c); int[] ids = m.getAppWidgetIds(new ComponentName(c, Streak.class)); if (ids.length > 0) draw(c, m, ids); } catch (Exception e) { Log.w(Engine.TAG, "Widget", e); } }
  @Override public void onUpdate(Context c, AppWidgetManager m, int[] ids) { draw(c, m, ids); }
  @Override public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, Bundle o) { draw(c, m, new int[] { id }); }
  @Override public void onEnabled(Context c) { Notes.allowed(c); }
  @Override public void onDisabled(Context c) { Notes.allowed(c); c.getSystemService(AlarmManager.class).cancel(later(c)); }
  private static PendingIntent later(Context c) { return PendingIntent.getBroadcast(c, 3, new Intent(c, Alarm.class).setAction("io.github.stix2023.stoke.WIDGET"), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE); }

  private static void draw(Context c, AppWidgetManager m, int[] ids) {
    String buddy = "cinder", name = "Cinder", mood = "sleepy", text = "Tap to start studying"; int n = 0; long now = System.currentTimeMillis(), next = 0;
    try {
      JSONObject w = new JSONObject(new String(Files.readAllBytes(new File(c.getFilesDir(), "data/widget.json").toPath()), "UTF-8")); buddy = w.getString("buddy"); name = w.getString("name"); JSONArray l = w.getJSONArray("states"); JSONObject s = l.getJSONObject(0);
      for (int i = 0; i < l.length(); i++) { JSONObject o = l.getJSONObject(i); if (o.getLong("at") <= now) s = o; else { next = o.getLong("at"); break; } }
      mood = s.getString("mood"); text = s.getString("text"); n = s.getInt("n"); if (next == 0 && now - s.getLong("at") > 36 * 3600000L) { mood = "sad"; text = "It’s been a while. Come and see me?"; n = 0; }
    } catch (Exception e) { /* Stoke hasn't been opened yet */ }
    int face = c.getResources().getIdentifier("face_" + buddy + "_" + mood, "drawable", c.getPackageName()); if (face == 0) face = R.drawable.face_cinder_sleepy;
    boolean lit = mood.equals("happy") || mood.equals("party"), alarm = mood.equals("scared"); int bg = lit ? R.drawable.widget_lit : alarm ? R.drawable.widget_alarm : mood.equals("cold") ? R.drawable.widget_cold : mood.equals("sad") || mood.equals("sleepy") ? R.drawable.widget_blue : R.drawable.widget_calm; int ink = lit || alarm ? 0xffffffff : 0xff16213a;
    for (int id : ids) {
      boolean wide = m.getAppWidgetOptions(id).getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 250) >= 190; RemoteViews v = new RemoteViews(c.getPackageName(), wide ? R.layout.widget_wide : R.layout.widget_small);
      v.setInt(R.id.box, "setBackgroundResource", bg); v.setImageViewResource(R.id.face, face); v.setTextViewText(R.id.num, String.valueOf(n)); v.setTextColor(R.id.num, ink); v.setTextColor(R.id.days, ink); if (wide) { v.setTextViewText(R.id.say, text); v.setTextColor(R.id.say, ink); }
      v.setContentDescription(R.id.box, n + " day streak. " + name + " says: " + text); v.setOnClickPendingIntent(R.id.box, PendingIntent.getActivity(c, 4, new Intent(c, Main.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE)); m.updateAppWidget(id, v);
    }
    // Change the face when the day moves on. It doesn't wake the phone: a widget nobody is looking at can wait.
    if (next > 0) c.getSystemService(AlarmManager.class).set(AlarmManager.RTC, next + 1000, later(c)); Log.i(Engine.TAG, "Widget " + buddy + " " + mood + " " + n);
  }
}
