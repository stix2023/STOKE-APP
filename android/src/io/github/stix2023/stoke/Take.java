package io.github.stix2023.stoke;

import android.app.Activity;
import android.content.*;
import android.net.Uri;
import android.os.Bundle;
import android.util.Log;

/** Takes text or a picture from another app and hands it to the one Stoke window. Without this, Android opens a second copy inside the other app. */
public class Take extends Activity {
  @Override public void onCreate(Bundle b) {
    super.onCreate(b); Intent in = getIntent(); Intent out = new Intent(in.getAction()).setType(in.getType()).setClass(this, Main.class).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK); // only what is needed goes on
    try {
      for (String k : new String[] { Intent.EXTRA_PROCESS_TEXT, Intent.EXTRA_TEXT }) if (in.getCharSequenceExtra(k) != null) out.putExtra(k, in.getCharSequenceExtra(k).toString());
      Uri u = in.getParcelableExtra(Intent.EXTRA_STREAM); if (u != null) { out.putExtra(Intent.EXTRA_STREAM, u).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION); out.setClipData(ClipData.newRawUri("", u)); } startActivity(out);
    } catch (RuntimeException e) { Log.w(Engine.TAG, "From another app", e); }
    finish();
  }
}
