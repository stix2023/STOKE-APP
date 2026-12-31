package io.github.stix2023.stoke;

import android.content.*;
import android.os.PowerManager;
import android.util.Log;
import java.io.*;
import java.net.*;
import java.util.*;
import org.json.*;

/** Shows a reminder when its time comes, and sets the next one after a restart or update. */
public class Alarm extends BroadcastReceiver {
  @Override public void onReceive(Context c, Intent in) {
    if ("io.github.stix2023.stoke.SHARED".equals(in.getAction())) { Main.shared = true; return; } // an app was chosen in the share menu
    if ("io.github.stix2023.stoke.SNOOZE".equals(in.getAction())) { try { JSONObject n = new JSONObject(in.getStringExtra("n")); if (n.has("mins")) n.put("at", System.currentTimeMillis() + n.getInt("mins") * 60000L); Notes.manager(c).cancel(n.getString("tag"), 1); Notes.snooze(c, n); } catch (JSONException e) { Log.e(Engine.TAG, "Snooze", e); } Notes.schedule(c); return; }
    if (!"io.github.stix2023.stoke.ALARM".equals(in.getAction())) { Notes.schedule(c); Streak.refresh(c); return; }
    final PendingResult done = goAsync(); final Context a = c.getApplicationContext(); final PowerManager.WakeLock w = a.getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "stoke:reminder"); w.acquire(30000);
    new Thread(() -> { try { fire(a); } catch (Exception e) { Log.e(Engine.TAG, "Reminder", e); } finally { Notes.schedule(a); Streak.refresh(a); if (w.isHeld()) w.release(); done.finish(); } }, "stoke-alarm").start();
  }
  private void fire(Context c) throws Exception {
    JSONArray l = Notes.planned(c), z = Notes.snoozed(c); long now = System.currentTimeMillis(); Map<String, JSONObject> due = new LinkedHashMap<>(); List<String> keys = new ArrayList<>(); boolean ask = false;
    for (int i = 0; i < l.length(); i++) { JSONObject o = l.getJSONObject(i); long at = o.getLong("at"); if (at <= now + 30000 && at > now - 3 * 3600000L && !Notes.shown(c, o.getString("key"))) { due.put(o.getString("tag"), o); keys.add(o.getString("key")); } } // the latest of each kind
    for (int i = 0; i < z.length(); i++) { JSONObject o = z.getJSONObject(i); if (o.getLong("at") > now + 30000) continue; if (Main.visible) { Notes.snooze(c, o.put("at", now + 600000)); continue; } Notes.unsnooze(c, o.getString("tag")); if (o.getLong("at") > now - 3 * 3600000L && !due.containsKey(o.getString("tag"))) due.put(o.getString("tag"), o.put("snoozed", true)); }
    if (due.isEmpty()) return; boolean live = Engine.running(); if (live) due.remove("focus"); // the engine announces it
    if (Main.visible) { for (JSONObject n : due.values()) if (!n.getString("tag").equals("focus")) Notes.hold(c, n.getString("key")); Log.i(Engine.TAG, "Reminder held, Stoke is open"); return; }
    for (String t : due.keySet()) ask |= !t.equals("focus");
    try {
      if (ask && !live) { Engine.start(c); for (int i = 0; i < 120 && !Engine.running(); i++) Thread.sleep(100); }
      for (JSONObject o : due.values()) { JSONObject n = o; String key = o.getString("key");
        if (!o.getString("tag").equals("focus")) try { // Another device may have finished today's cards, so ask first. If that takes too long, remind anyway.
          HttpURLConnection h = (HttpURLConnection) new URL(Engine.URL + "/api/phone/due?key=" + URLEncoder.encode(key, "UTF-8") + (o.optBoolean("snoozed") ? "&snoozed=1" : "")).openConnection(); h.setRequestProperty("Cookie", Engine.cookie()); h.setConnectTimeout(3000); h.setReadTimeout(9000);
          if (h.getResponseCode() == 200) { StringBuilder s = new StringBuilder(); try (BufferedReader r = new BufferedReader(new InputStreamReader(h.getInputStream(), "UTF-8"))) { String x; while ((x = r.readLine()) != null) s.append(x); } JSONObject a = new JSONObject(s.toString()); n = a.isNull("show") ? null : a.getJSONObject("show"); }
        } catch (IOException e) { Log.w(Engine.TAG, "Reminding without checking: " + e.getMessage()); }
        Log.i(Engine.TAG, (n == null ? "Reminder no longer needed " : "Reminder shown ") + key); if (n != null) Notes.show(c, key, n.getString("tag"), n.getString("title"), n.getString("body"), n.optString("url", "/"), n.optJSONArray("later"));
      }
    } finally { for (String k : keys) Notes.shownNow(c, k); if (ask && !live && !Main.visible) Engine.stop(); }
  }
}
