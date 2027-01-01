package io.github.stix2023.stoke;

import android.Manifest;
import android.app.Activity;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.*;
import android.content.pm.*;
import android.content.res.Configuration;
import android.net.Uri;
import android.os.*;
import android.provider.Settings;
import android.util.Log;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import java.io.*;
import java.net.*;
import org.json.JSONObject;

/** One window showing Stoke's own pages. */
public class Main extends Activity implements Engine.Listener {
  static volatile boolean visible, shared; private static final int NOTIFY = 1, MIC = 2, PICK = 3, SAVE = 4, ASKED = 5;
  private FrameLayout root; private WebView web; private LinearLayout cover; private TextView note; private Button again; private ValueCallback<Uri[]> picking; private PermissionRequest mic; private String saving, loadedFor, go; private boolean dark;

  @Override public void onCreate(Bundle b) {
    super.onCreate(b); dark = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES; go = b != null ? b.getString("at") : route(getIntent()); if (b != null) saving = b.getString("saving"); root = new FrameLayout(this); setContentView(root);
    if (Build.VERSION.SDK_INT >= 30) { getWindow().setDecorFitsSystemWindows(false); root.setOnApplyWindowInsetsListener((v, i) -> { android.graphics.Insets s = i.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime()); v.setPadding(s.left, s.top, s.right, s.bottom); return WindowInsets.CONSUMED; }); }
    if (b == null) receive(getIntent()); cover(); look(); PackageInfo p = WebView.getCurrentWebViewPackage(); int v = 0; try { v = Integer.parseInt(p.versionName.split("\\.")[0]); } catch (Exception e) { /* unknown, so try */ }
    if (p == null || (v > 0 && v < 90)) { note.setText("Stoke needs a newer version of “Android System WebView”. Update it in the Play Store, then open Stoke again."); again.setText("Open the Play Store"); again.setVisibility(View.VISIBLE); again.setOnClickListener(x -> open(Uri.parse("market://details?id=" + (p == null ? "com.google.android.webview" : p.packageName)))); return; }
    web(); Engine.listen(this);
  }
  private void cover() {
    int d = (int) getResources().getDisplayMetrics().density; cover = new LinearLayout(this); cover.setOrientation(LinearLayout.VERTICAL); cover.setGravity(Gravity.CENTER); cover.setPadding(32 * d, 0, 32 * d, 0); cover.setBackgroundColor(getColor(R.color.page));
    ImageView i = new ImageView(this); i.setImageResource(R.drawable.flame); cover.addView(i, 180 * d, 180 * d); note = new TextView(this); note.setTextColor(getColor(R.color.ink)); note.setTextSize(17); note.setGravity(Gravity.CENTER); note.setText("Starting Stoke…"); cover.addView(note);
    again = new Button(this); again.setText("Try again"); again.setVisibility(View.GONE); again.setOnClickListener(x -> { note.setText("Starting Stoke…"); again.setVisibility(View.GONE); Engine.retry(this); }); LinearLayout.LayoutParams l = new LinearLayout.LayoutParams(-2, -2); l.topMargin = 20 * d; cover.addView(again, l); root.addView(cover, -1, -1);
  }
  private void web() {
    web = new WebView(this); web.setDefaultFocusHighlightEnabled(false); /* otherwise Android shades the whole page when a keyboard is used */ web.setBackgroundColor(getColor(R.color.page)); WebSettings s = web.getSettings(); s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setMediaPlaybackRequiresUserGesture(false); s.setAllowFileAccess(false); s.setAllowContentAccess(false); s.setUserAgentString(s.getUserAgentString() + " StokeApp/1"); root.addView(web, 0, new FrameLayout.LayoutParams(-1, -1));
    web.setWebViewClient(new WebViewClient() {
      @Override public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest r) { if (r.getUrl().toString().startsWith(Engine.URL + "/")) return false; if (r.isForMainFrame()) open(r.getUrl()); return true; }
      @Override public void onPageFinished(WebView w, String u) { if (u.startsWith(Engine.URL)) cover.setVisibility(View.GONE); }
      @Override public void onReceivedError(WebView w, WebResourceRequest r, WebResourceError e) { if (r.isForMainFrame()) { cover.setVisibility(View.VISIBLE); loadedFor = null; Engine.start(Main.this); } }
      @Override public boolean onRenderProcessGone(WebView w, RenderProcessGoneDetail d) { Log.w(Engine.TAG, "Page process ended, crash=" + d.didCrash()); go = at(); root.removeView(w); w.destroy(); loadedFor = null; web(); cover.setVisibility(View.VISIBLE); if (visible) Engine.start(Main.this); return true; }
    });
    web.setWebChromeClient(new WebChromeClient() {
      @Override public boolean onConsoleMessage(ConsoleMessage m) { if (m.messageLevel() == ConsoleMessage.MessageLevel.ERROR) Log.w(Engine.TAG, "Page: " + m.message() + " " + m.sourceId() + ":" + m.lineNumber()); return true; }
      @Override public boolean onShowFileChooser(WebView w, ValueCallback<Uri[]> cb, FileChooserParams p) {
        if (picking != null) picking.onReceiveValue(null); picking = cb; String[] t = p.getAcceptTypes(); String type = t.length == 1 && t[0].matches("(image|audio|video)/\\*") ? t[0] : "*/*"; // Android knows few of the other endings, so offer every file
        try { startActivityForResult(new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType(type).putExtra(Intent.EXTRA_ALLOW_MULTIPLE, p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE), PICK); return true; } catch (ActivityNotFoundException e) { picking = null; toast("No app on this phone can choose files"); return false; }
      }
      @Override public void onPermissionRequest(PermissionRequest r) {
        boolean ours = r.getOrigin().toString().startsWith(Engine.URL) && r.getResources().length == 1 && r.getResources()[0].equals(PermissionRequest.RESOURCE_AUDIO_CAPTURE); Log.i(Engine.TAG, "The page asks for " + java.util.Arrays.toString(r.getResources()) + (ours ? "" : ", refused")); if (!ours) { r.deny(); return; }
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) r.grant(r.getResources()); else { mic = r; Notes.prefs(Main.this).edit().putBoolean("askedmic", true).apply(); requestPermissions(new String[] { Manifest.permission.RECORD_AUDIO }, MIC); }
      }
    });
    web.setDownloadListener((u, ua, cd, mime, len) -> { if (!u.startsWith(Engine.URL + "/api/")) return; saving = u; java.util.regex.Matcher m = java.util.regex.Pattern.compile("filename=\"?([^\";]+)").matcher(cd == null ? "" : cd); try { startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/octet-stream").putExtra(Intent.EXTRA_TITLE, m.find() ? m.group(1) : "stoke-export"), SAVE); } catch (ActivityNotFoundException e) { toast("No app on this phone can save files"); } });
  }

  /* ---- The engine ---- */
  @Override public void ready() {
    if (web == null || isDestroyed()) return; String c = Engine.cookie(); if (c.equals(loadedFor)) { cover.setVisibility(View.GONE); return; }
    if (loadedFor != null) go = at(); loadedFor = c; android.webkit.CookieManager.getInstance().setCookie(Engine.URL, c + "; Path=/; HttpOnly; SameSite=Strict", ok -> { if (web == null) return; String u = Engine.URL + "/" + (go == null ? "" : go); go = null; if (u.split("#")[0].equals(String.valueOf(web.getUrl()).split("#")[0])) { web.loadUrl(u); web.reload(); } else web.loadUrl(u); });
  }
  @Override public void failed(String why) { cover.setVisibility(View.VISIBLE); note.setText("Stoke couldn’t start.\n\n" + (why == null ? "" : why.length() > 500 ? why.substring(why.length() - 500) : why)); again.setVisibility(View.VISIBLE); }
  @Override public void message(JSONObject m) {
    if (m.has("share")) try { Uri u = Share.CARD; Intent i = new Intent(Intent.ACTION_SEND).setType("image/png").putExtra(Intent.EXTRA_STREAM, u).putExtra(Intent.EXTRA_TEXT, m.optString("share")).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION); i.setClipData(ClipData.newRawUri("", u)); startActivity(notUs(Intent.createChooser(i, null))); } catch (ActivityNotFoundException e) { toast("No app on this phone can share pictures"); }
    if (m.has("shareFile")) { Uri u = Share.deck(m.optString("shareFile")); Intent i = new Intent(Intent.ACTION_SEND).setType("application/octet-stream").putExtra(Intent.EXTRA_STREAM, u).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION); i.setClipData(ClipData.newRawUri("", u)); startActivity(notUs(Intent.createChooser(i, null))); }
    if (m.has("shareText")) { shared = false; PendingIntent done = PendingIntent.getBroadcast(this, 2, new Intent(this, Alarm.class).setAction("io.github.stix2023.stoke.SHARED"), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE); startActivity(notUs(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, m.optString("shareText")).putExtra(Intent.EXTRA_SUBJECT, "Try Stoke"), null, done.getIntentSender()))); }
    if ("widget".equals(m.optString("open"))) { AppWidgetManager w = AppWidgetManager.getInstance(this); if (w.getAppWidgetIds(new ComponentName(this, Streak.class)).length > 0) Notes.allowed(this); else if (!w.isRequestPinAppWidgetSupported() || !w.requestPinAppWidget(new ComponentName(this, Streak.class), null, null)) toast("Press and hold your home screen, tap Widgets, then choose Stoke"); }
    if ("backup".equals(m.optString("open"))) try { startActivity(new Intent(Settings.ACTION_PRIVACY_SETTINGS)); } catch (ActivityNotFoundException e) { startActivity(new Intent(Settings.ACTION_SETTINGS)); }
    if (m.has("speak")) speak(m.optJSONObject("speak")); if (m.has("hush") && voice != null) voice.stop();
    if (m.has("dark")) { dark = m.optBoolean("dark"); look(); }
    if ("notifications".equals(m.optString("ask"))) { if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED && !(Notes.prefs(this).getBoolean("asked", false) && !shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS))) { Notes.prefs(this).edit().putBoolean("asked", true).apply(); requestPermissions(new String[] { Manifest.permission.POST_NOTIFICATIONS }, NOTIFY); } else settings(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName())); }
    Uri self = Uri.fromParts("package", getPackageName(), null);
    if ("alarm".equals(m.optString("ask"))) { if (Build.VERSION.SDK_INT >= 31) settings(new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, self)); else answered(); }
    if ("battery".equals(m.optString("ask"))) settings(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, self));
    if ("mic".equals(m.optString("ask"))) { boolean before = Notes.prefs(this).getBoolean("askedmic", false); if (before && !shouldShowRequestPermissionRationale(Manifest.permission.RECORD_AUDIO)) settings(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, self)); else { Notes.prefs(this).edit().putBoolean("askedmic", true).apply(); requestPermissions(new String[] { Manifest.permission.RECORD_AUDIO }, MIC); } }
  }
  private Intent notUs(Intent chooser) { return chooser.putExtra(Intent.EXTRA_EXCLUDE_COMPONENTS, new ComponentName[] { new ComponentName(this, Main.class), new ComponentName(this, Take.class) }); }
  /* Reading cards aloud with the phone's own voice. The voice takes a moment to start, so the first one waits. */
  private android.speech.tts.TextToSpeech voice; private int voiced = 0; private JSONObject waiting;
  private static void spoken(String id, boolean ok) { Engine.send("{\"spoken\":\"" + id + "\",\"ok\":" + ok + "}"); }
  private void speak(JSONObject o) {
    if (o == null) return; String id = o.optString("id"); if (voiced < 0) { spoken(id, false); voice = null; voiced = 0; return; } if (voiced == 0) { if (waiting != null) spoken(waiting.optString("id"), false); waiting = o; if (voice == null) voice = new android.speech.tts.TextToSpeech(this, s -> runOnUiThread(() -> { voiced = s == android.speech.tts.TextToSpeech.SUCCESS ? 1 : -1; JSONObject w = waiting; waiting = null; if (w != null) speak(w); })); return; }
    voice.setOnUtteranceProgressListener(new android.speech.tts.UtteranceProgressListener() { @Override public void onStart(String i) { } @Override public void onDone(String i) { spoken(i, true); } @Override public void onError(String i) { spoken(i, false); } @Override public void onStop(String i, boolean b) { spoken(i, true); } });
    java.util.Locale l = o.optString("lang").isEmpty() ? java.util.Locale.getDefault() : java.util.Locale.forLanguageTag(o.optString("lang").replace('_', '-')); if (voice.setLanguage(l) < android.speech.tts.TextToSpeech.LANG_AVAILABLE) voice.setLanguage(java.util.Locale.getDefault()); if (voice.speak(o.optString("text"), android.speech.tts.TextToSpeech.QUEUE_FLUSH, null, id) != android.speech.tts.TextToSpeech.SUCCESS) spoken(id, false); else Log.i(Engine.TAG, "Reading aloud");
  }
  /** Opens one of the phone's own permission screens, and reports back when the person returns. */
  private void settings(Intent i) { try { startActivityForResult(i, ASKED); } catch (ActivityNotFoundException | SecurityException e) { try { startActivityForResult(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getPackageName(), null)), ASKED); } catch (ActivityNotFoundException x) { answered(); } } }
  private void answered() { Notes.allowed(this); Notes.schedule(this); Engine.send("{\"answered\":true}"); }
  private void look() {
    int c = dark ? 0xff10172a : 0xfff2f4f9; root.setBackgroundColor(c); Window w = getWindow(); if (Build.VERSION.SDK_INT < 35) { w.setStatusBarColor(c); w.setNavigationBarColor(c); }
    if (Build.VERSION.SDK_INT >= 30) { int f = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS; w.getInsetsController().setSystemBarsAppearance(dark ? 0 : f, f); } else w.getDecorView().setSystemUiVisibility(dark ? 0 : View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
  }

  /* ---- Android events ---- */
  private static String route(Intent i) { String g = i == null ? null : i.getStringExtra("go"); return g != null && g.matches("/#/[a-z]*(/\\d+)?") ? g.substring(1) : null; }
  private String at() { String u = web == null ? null : web.getUrl(); int h = u == null ? -1 : u.indexOf('#'); return h < 0 ? null : u.substring(h); }
  private interface Fill { void to(OutputStream o) throws Exception; }
  /** Keeps what another app sent, then opens the Add page, or tells it if it's already open so nothing typed is lost. */
  private void clip(Fill f, String name) {
    final File dir = new File(getApplicationContext().getFilesDir(), "data"); new Thread(() -> { boolean ok = false; File tmp = new File(dir, name + ".new"); dir.mkdirs(); try (OutputStream o = new FileOutputStream(tmp)) { f.to(o); ok = true; } catch (Exception | OutOfMemoryError e) { Log.w(Engine.TAG, "From another app", e); }
      final boolean done = ok && tmp.renameTo(new File(dir, name)); if (!done) tmp.delete(); runOnUiThread(() -> { if (!done) toast("Stoke couldn’t use that"); else if (loadedFor != null && web != null) web.evaluateJavascript("if(location.hash.split('?')[0]==='#/add')dispatchEvent(new Event('clip'));else location.hash='#/add?clip'", null); else go = "#/add?clip"; }); }, "stoke-clip").start();
  }
  /** Photos are made smaller, so a card doesn't carry ten megabytes around. */
  private static void picture(ContentResolver cr, Uri u, OutputStream o) throws Exception {
    if (Build.VERSION.SDK_INT >= 28) { android.graphics.Bitmap b = android.graphics.ImageDecoder.decodeBitmap(android.graphics.ImageDecoder.createSource(cr, u), (d, info, s) -> { d.setAllocator(android.graphics.ImageDecoder.ALLOCATOR_SOFTWARE); int w = info.getSize().getWidth(), h = info.getSize().getHeight(), m = Math.max(w, h); if (m > 1800) d.setTargetSize(Math.max(1, w * 1800 / m), Math.max(1, h * 1800 / m)); }); b.compress(b.hasAlpha() ? android.graphics.Bitmap.CompressFormat.PNG : android.graphics.Bitmap.CompressFormat.JPEG, 88, o); return; }
    try (InputStream in = cr.openInputStream(u)) { byte[] b = new byte[65536]; long all = 0; int n; while ((n = in.read(b)) > 0) { all += n; if (all > 20000000L) throw new IOException("Too big"); o.write(b, 0, n); } }
  }
  /** A deck file opened with Stoke, or shared to it. It is copied first, then Stoke asks whether to add it. */
  private void receive(Intent i) {
    String a = i == null ? null : i.getAction(); String t = i == null || i.getType() == null ? "" : i.getType();
    CharSequence words = Intent.ACTION_PROCESS_TEXT.equals(a) ? i.getCharSequenceExtra(Intent.EXTRA_PROCESS_TEXT) : Intent.ACTION_SEND.equals(a) && t.startsWith("text/") ? i.getCharSequenceExtra(Intent.EXTRA_TEXT) : null;
    if (words != null) { i.setAction(Intent.ACTION_MAIN); final String s = words.length() > 60000 ? words.subSequence(0, 60000).toString() : words.toString(); clip(o -> o.write(new JSONObject().put("text", s).toString().getBytes("UTF-8")), "clip.json"); return; }
    if (Intent.ACTION_SEND.equals(a) && t.startsWith("text/")) { i.setAction(Intent.ACTION_MAIN); toast("To add cards from a file, open Stoke and choose Import"); return; }
    if (Intent.ACTION_SEND.equals(a) && t.startsWith("image/")) { final Uri p = i.getParcelableExtra(Intent.EXTRA_STREAM); i.setAction(Intent.ACTION_MAIN); if (p == null || !"content".equals(p.getScheme()) || getPackageName().concat(".share").equals(p.getAuthority())) return; final ContentResolver cr = getContentResolver(); clip(o -> picture(cr, p, o), "clip.img"); return; }
 Uri u = Intent.ACTION_VIEW.equals(a) ? i.getData() : Intent.ACTION_SEND.equals(a) ? (Uri) i.getParcelableExtra(Intent.EXTRA_STREAM) : null; if (u == null || !"content".equals(u.getScheme()) || getPackageName().concat(".share").equals(u.getAuthority())) return; i.setAction(Intent.ACTION_MAIN);
    final Context c = getApplicationContext(); new Thread(() -> { boolean ok = false; File dir = new File(c.getFilesDir(), "data"), tmp = new File(dir, "incoming.new"); dir.mkdirs();
      try (InputStream in = c.getContentResolver().openInputStream(u); OutputStream o = new FileOutputStream(tmp)) { byte[] b = new byte[65536]; long all = 0; int n; while ((n = in.read(b)) > 0) { all += n; if (all > 200000000L) throw new IOException("Too big"); o.write(b, 0, n); } ok = true; } catch (Exception e) { Log.w(Engine.TAG, "Opening a deck", e); }
      final boolean done = ok && tmp.renameTo(new File(dir, "incoming.apkg")); if (!done) tmp.delete(); runOnUiThread(() -> { if (!done) toast("Stoke couldn’t open that file"); else if (loadedFor != null && web != null) web.evaluateJavascript("if(location.hash==='#/received')location.reload();else location.hash='#/received'", null); else go = "#/received"; }); }, "stoke-deck").start();
  }
  @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); receive(i); String g = route(i); if (g == null) return; if (loadedFor != null && web != null) web.evaluateJavascript("location.hash='" + g + "'", null); else go = g; }
  @Override protected void onStart() { super.onStart(); visible = true; if (web == null) return; web.onResume(); Engine.start(this); Notes.allowed(this); }
  @Override protected void onResume() { super.onResume(); Notes.allowed(this); if (shared && web != null) { shared = false; web.postDelayed(() -> { if (web != null) web.evaluateJavascript("dispatchEvent(new Event('app-shared'))", null); }, 400); } }
  @Override public void onWindowFocusChanged(boolean f) { super.onWindowFocusChanged(f); if (f) look(); }
  @Override protected void onStop() { super.onStop(); visible = false; if (web != null) web.onPause(); if (voice != null) voice.stop(); Engine.send("{\"hidden\":true}"); }
  @Override protected void onSaveInstanceState(Bundle b) { super.onSaveInstanceState(b); b.putString("at", at()); b.putString("saving", saving); }
  @Override protected void onDestroy() { super.onDestroy(); if (voice != null) { voice.shutdown(); voice = null; } if (web != null) { Engine.leave(this); root.removeView(web); web.destroy(); web = null; } }
  /** Back puts away an open window first, so nothing typed there is lost by leaving the page. */
  @Override public void onBackPressed() { if (web == null || loadedFor == null) { back(); return; } web.evaluateJavascript("window.stokeBack?stokeBack():false", r -> { if (!"true".equals(r)) back(); }); }
  private void back() { String a = at(); if (web == null || a == null || a.equals("#/") || a.equals("#")) moveTaskToBack(true); else if (web.canGoBack()) web.goBack(); else web.evaluateJavascript("location.replace('#/')", null); /* opened straight on another page: Decks first */ }
  @Override public void onRequestPermissionsResult(int code, String[] p, int[] r) { boolean ok = r.length > 0 && r[0] == PackageManager.PERMISSION_GRANTED; if (code == NOTIFY || code == MIC) answered(); if (code == MIC && mic != null) { if (ok) mic.grant(mic.getResources()); else mic.deny(); mic = null; } }
  @Override protected void onActivityResult(int code, int result, Intent d) {
    if (code == ASKED) answered();
    if (code == PICK && picking != null) { Uri[] u = null; if (result == RESULT_OK && d != null) { ClipData c = d.getClipData(); if (c != null) { u = new Uri[c.getItemCount()]; for (int i = 0; i < u.length; i++) u[i] = c.getItemAt(i).getUri(); } else if (d.getData() != null) u = new Uri[] { d.getData() }; } picking.onReceiveValue(u); picking = null; }
    if (code == SAVE && saving != null) { String from = saving; saving = null; if (result == RESULT_OK && d != null && d.getData() != null) save(from, d.getData()); }
  }
  private void save(String from, Uri to) {
    final ContentResolver cr = getContentResolver(); toast("Saving…");
    new Thread(() -> { String msg = "Saved"; try { HttpURLConnection h = (HttpURLConnection) new URL(from).openConnection(); h.setRequestProperty("Cookie", Engine.cookie()); if (h.getResponseCode() != 200) throw new IOException("HTTP " + h.getResponseCode()); try (InputStream in = h.getInputStream(); OutputStream o = cr.openOutputStream(to, "wt")) { byte[] b = new byte[65536]; int n; while ((n = in.read(b)) > 0) o.write(b, 0, n); } } catch (Exception e) { Log.e(Engine.TAG, "Save", e); msg = "That file couldn’t be saved"; } final String t = msg; runOnUiThread(() -> toast(t)); }).start();
  }
  private void open(Uri u) { String s = u.getScheme(); if (!"https".equals(s) && !"http".equals(s) && !"mailto".equals(s) && !"market".equals(s)) return; try { startActivity(new Intent(Intent.ACTION_VIEW, u).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); } catch (ActivityNotFoundException e) { toast("No app on this phone can open that link"); } }
  private void toast(String t) { Toast.makeText(this, t, Toast.LENGTH_LONG).show(); }
}
