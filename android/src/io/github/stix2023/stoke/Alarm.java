package io.github.stix2023.stoke;

import android.content.*;
import android.os.PowerManager;
import android.util.Log;
import java.io.*;
import java.net.*;
import org.json.*;

/** Shows a reminder when its time comes, and sets the next one after a restart or update. */
public class Alarm extends BroadcastReceiver {
  @Override public void onReceive(Context c, Intent in) {
    if ("io.github.stix2023.stoke.SHARED".equals(in.getAction())) { Main.shared = true; return; } // an app was chosen in the share menu
    if (!"io.github.stix2023.stoke.ALARM".equals(in.getAction())) { Notes.schedule(c); Streak.refresh(c); return; }
    final PendingResult done = goAsync(); final Context a = c.getApplicationContext(); final PowerManager.WakeLock w = a.getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "stoke:reminder"); w.acquire(30000);
    new Thread(() -> { try { fire(a); } catch (Exception e) { Log.e(Engine.TAG, "Reminder", e); } finally { Notes.schedule(a); Streak.refresh(a); if (w.isHeld()) w.release(); done.finish(); } }, "stoke-alarm").start();
  }
  private void fire(Context c) throws Exception {
    JSONArray l = Notes.planned(c); long now = System.currentTimeMillis(); JSONObject n = null;
    for (int i = 0; i < l.length(); i++) { JSONObject o = l.getJSONObject(i); long at = o.getLong("at"); if (at <= now + 30000 && at > now - 3 * 3600000L && !Notes.shown(c, o.getString("key"))) n = o; }
    if (n == null) return; String key = n.getString("key"); boolean live = Engine.running();
    if (Main.visible && !n.getString("tag").equals("focus")) { Notes.hold(c, key); Log.i(Engine.TAG, "Reminder held, Stoke is open"); return; }
    if (n.getString("tag").equals("focus")) { if (live) return; } // the engine announces it
    else { // Another device may have finished today's cards, so ask first. If that takes too long, remind anyway.
      try { if (!live) { Engine.start(c); for (int i = 0; i < 120 && !Engine.running(); i++) Thread.sleep(100); }
        HttpURLConnection h = (HttpURLConnection) new URL(Engine.URL + "/api/phone/due?key=" + URLEncoder.encode(key, "UTF-8")).openConnection(); h.setRequestProperty("Cookie", Engine.cookie()); h.setConnectTimeout(3000); h.setReadTimeout(9000);
        if (h.getResponseCode() == 200) { StringBuilder s = new StringBuilder(); try (BufferedReader r = new BufferedReader(new InputStreamReader(h.getInputStream(), "UTF-8"))) { String x; while ((x = r.readLine()) != null) s.append(x); } JSONObject o = new JSONObject(s.toString()); n = o.isNull("show") ? null : o.getJSONObject("show"); }
      } catch (IOException e) { Log.w(Engine.TAG, "Reminding without checking: " + e.getMessage()); } finally { if (!live && !Main.visible) Engine.stop(); }
    }
    Notes.shownNow(c, key); Log.i(Engine.TAG, n == null ? "Reminder no longer needed" : "Reminder shown"); if (n != null) Notes.show(c, n.getString("tag"), n.getString("title"), n.getString("body"), n.optString("url", "/"));
  }
}
