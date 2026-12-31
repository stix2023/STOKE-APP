package io.github.stix2023.stoke;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.ArrayDeque;
import java.util.Map;
import java.util.TimeZone;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.zip.*;
import org.json.JSONObject;

/** Runs Stoke's server, a Node.js program shipped inside the app, as a child process. */
final class Engine {
  static final String TAG = "Stoke", URL = "http://127.0.0.1:47113";
  interface Listener { void ready(); void failed(String why); void message(JSONObject m); }
  static final Handler main = new Handler(Looper.getMainLooper());
  private static final ExecutorService input = Executors.newSingleThreadExecutor();
  private static java.lang.Process node; private static String token = ""; private static boolean ready, starting, wanted; private static int fails; private static Listener listener;
  private static final ArrayDeque<String> tail = new ArrayDeque<>();

  static synchronized void listen(Listener l) { listener = l; }
  /** Only the window that is listening can stop: another may have taken over. */
  static synchronized void leave(Listener l) { if (listener == l) listener = null; }
  static synchronized boolean running() { return node != null && ready; }
  static synchronized String cookie() { return "stokeapp=" + token; }

  /** Starts the server unless it is already running. `ready()` follows either way. */
  static synchronized void start(Context c) {
    wanted = true; if (ready) { tell(l -> l.ready()); return; } if (starting) return; starting = true; final Context a = c.getApplicationContext();
    new Thread(() -> run(a), "stoke-engine").start();
  }
  static synchronized void retry(Context c) { fails = 0; start(c); }
  static synchronized void stop() { wanted = false; if (node != null) node.destroy(); }
  /** Sends one JSON line. Never on the main thread, because a full pipe would block. */
  static void send(String json) { input.execute(() -> { java.lang.Process p; synchronized (Engine.class) { p = node; } if (p == null) return; try { p.getOutputStream().write((json + "\n").getBytes(StandardCharsets.UTF_8)); p.getOutputStream().flush(); } catch (IOException e) { Log.w(TAG, "The engine is not listening"); } }); }

  private interface Call { void on(Listener l); }
  private static void tell(Call f) { main.post(() -> { Listener l; synchronized (Engine.class) { l = listener; } if (l != null) f.on(l); }); }

  private static void run(Context c) {
    String why = null;
    try {
      File app = unpack(c), data = new File(c.getFilesDir(), "data"); byte[] r = new byte[32]; new SecureRandom().nextBytes(r); StringBuilder t = new StringBuilder(); for (byte b : r) t.append(String.format("%02x", b));
      ProcessBuilder b = new ProcessBuilder(c.getApplicationInfo().nativeLibraryDir + "/libnode.so", "--use-bundled-ca", "--disable-warning=ExperimentalWarning", "server/index.js"); b.directory(app).redirectErrorStream(true);
      Map<String, String> e = b.environment(); e.put("STOKE_APP", t.toString()); e.put("DATA_DIR", data.getPath()); e.put("HOST", "127.0.0.1"); e.put("PORT", "47113"); e.put("HOME", c.getFilesDir().getPath()); e.put("TMPDIR", c.getCacheDir().getPath()); e.put("TZ", TimeZone.getDefault().getID()); e.put("OPENSSL_CONF", "/dev/null");
      java.lang.Process p = b.start(); synchronized (Engine.class) { token = t.toString(); node = p; tail.clear(); if (!wanted) p.destroy(); }
      Notes.allowed(c);
      try (BufferedReader in = new BufferedReader(new InputStreamReader(p.getInputStream(), StandardCharsets.UTF_8))) { String l; while ((l = in.readLine()) != null) { if (l.startsWith("@stoke ")) heard(c, l.substring(7)); else { Log.i(TAG, l); synchronized (Engine.class) { tail.add(l); if (tail.size() > 12) tail.remove(); } } } }
      int code = p.waitFor(); Log.i(TAG, "Engine ended with " + code);
    } catch (Exception e) { Log.e(TAG, "Engine", e); why = e.getMessage(); }
    synchronized (Engine.class) {
      if (why == null) why = String.join("\n", tail); node = null; ready = false; starting = false; if (!wanted) return; final String w = why;
      // The port can be busy for a moment while an earlier copy shuts down.
      if (++fails <= 5) main.postDelayed(() -> { synchronized (Engine.class) { if (wanted) start(c); } }, 700L * fails); else tell(l -> l.failed(w));
    }
  }
  private static void heard(Context c, String json) {
    try {
      JSONObject m = new JSONObject(json);
      if (m.has("ready")) { synchronized (Engine.class) { ready = true; starting = false; fails = 0; } tell(l -> l.ready()); }
      if (m.has("notify")) { JSONObject n = m.getJSONObject("notify"); Notes.show(c, n.optString("tag", "stoke"), n.optString("title"), n.optString("body"), n.optString("url", "/")); }
      if (m.has("alarms")) Notes.schedule(c); if (m.has("widget")) Streak.refresh(c);
      tell(l -> l.message(m));
    } catch (Exception e) { Log.w(TAG, "Unreadable message", e); }
  }

  /** The server's files live in assets/app.zip and are copied out again after each app update. */
  private static File unpack(Context c) throws Exception {
    long stamp = c.getPackageManager().getPackageInfo(c.getPackageName(), 0).lastUpdateTime; File to = new File(c.getFilesDir(), "app-" + stamp); if (to.isDirectory()) return to;
    File[] old = c.getFilesDir().listFiles((d, n) -> n.startsWith("app-")); if (old != null) for (File f : old) delete(f);
    File tmp = new File(c.getFilesDir(), "app-new"); String root = tmp.getCanonicalPath() + File.separator; byte[] buf = new byte[65536];
    try (ZipInputStream z = new ZipInputStream(new BufferedInputStream(c.getAssets().open("app.zip")))) { ZipEntry e; while ((e = z.getNextEntry()) != null) { File f = new File(tmp, e.getName()); if (!(f.getCanonicalPath() + File.separator).startsWith(root)) throw new IOException("Bad path in app.zip"); if (e.isDirectory()) { f.mkdirs(); continue; } f.getParentFile().mkdirs(); try (OutputStream o = new FileOutputStream(f)) { int n; while ((n = z.read(buf)) > 0) o.write(buf, 0, n); } } }
    if (!tmp.renameTo(to)) throw new IOException("Not enough space to set up Stoke"); return to;
  }
  private static void delete(File f) { File[] l = java.nio.file.Files.isSymbolicLink(f.toPath()) ? null : f.listFiles(); if (l != null) for (File x : l) delete(x); f.delete(); }
}
