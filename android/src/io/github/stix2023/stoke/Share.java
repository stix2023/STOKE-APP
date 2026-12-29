package io.github.stix2023.stoke;

import android.content.*;
import android.database.*;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.*;

/** Lends the streak card, and nothing else, to the app the person chooses in the share menu. */
public class Share extends ContentProvider {
  static final Uri CARD = Uri.parse("content://io.github.stix2023.stoke.share/streak.png");
  private File file(Uri u) throws FileNotFoundException { if (!CARD.equals(u)) throw new FileNotFoundException(); return new File(getContext().getFilesDir(), "data/share.png"); }
  @Override public ParcelFileDescriptor openFile(Uri u, String mode) throws FileNotFoundException { if (!"r".equals(mode)) throw new FileNotFoundException("Read only"); return ParcelFileDescriptor.open(file(u), ParcelFileDescriptor.MODE_READ_ONLY); }
  @Override public Cursor query(Uri u, String[] want, String s, String[] a, String o) { MatrixCursor c = new MatrixCursor(new String[] { OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE }); try { c.addRow(new Object[] { "stoke-streak.png", file(u).length() }); } catch (FileNotFoundException e) { /* no rows */ } return c; }
  @Override public String getType(Uri u) { return "image/png"; }
  @Override public boolean onCreate() { return true; }
  @Override public Uri insert(Uri u, ContentValues v) { return null; }
  @Override public int delete(Uri u, String s, String[] a) { return 0; }
  @Override public int update(Uri u, ContentValues v, String s, String[] a) { return 0; }
}
