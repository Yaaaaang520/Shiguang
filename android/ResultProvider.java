package com.shiji.shiguang;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import android.webkit.MimeTypeMap;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

/** Each share grants read access to a single temporary copy, including its display name. */
public final class ResultProvider extends ContentProvider {
    private static final long LIFETIME = 24L * 60 * 60 * 1000;

    private static File root(Context context) {
        return new File(context.getCacheDir(), "shared-results");
    }

    private static boolean validName(String name) {
        return name != null && !name.trim().isEmpty() && !name.startsWith(".")
                && !name.matches(".*[\\\\/:*?\"<>|\\p{Cntrl}].*") && !name.contains("\n") && !name.contains("\r");
    }

    static void cleanup(Context context) {
        File[] dirs = root(context).listFiles();
        if (dirs == null) return;
        for (File dir : dirs) {
            if (System.currentTimeMillis() - dir.lastModified() < LIFETIME) continue;
            File[] children = dir.listFiles();
            if (children != null) for (File f : children) f.delete();
            dir.delete();
        }
    }

    static File create(Context context, String name) throws IOException {
        if (!validName(name)) throw new IOException();
        cleanup(context);
        File dir = new File(root(context), UUID.randomUUID().toString());
        if (!dir.mkdirs()) throw new IOException();
        return new File(dir, name);
    }

    static Uri uri(Context context, File file) {
        return new Uri.Builder().scheme("content").authority(context.getPackageName() + ".results")
                .appendPath(file.getParentFile().getName()).appendPath(file.getName()).build();
    }

    static String mime(String name) {
        String extension = name.substring(name.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT);
        String type = MimeTypeMap.getSingleton().getMimeTypeFromExtension(extension);
        return type == null ? "application/octet-stream" : type;
    }

    private File resolve(Uri uri) {
        List<String> path = uri.getPathSegments();
        if (path.size() != 2 || !path.get(0).matches("[a-f0-9-]{36}") || !validName(path.get(1))) return null;
        File file = new File(new File(root(getContext()), path.get(0)), path.get(1));
        if (!file.isFile() || System.currentTimeMillis() - file.lastModified() >= LIFETIME) return null;
        return file;
    }

    @Override public boolean onCreate() { return true; }
    @Override public String getType(Uri uri) {
        File file = resolve(uri);
        return file == null ? null : mime(file.getName());
    }

    @Override public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        File file = resolve(uri);
        if (!"r".equals(mode) || file == null) throw new FileNotFoundException();
        return ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY);
    }

    @Override public Cursor query(Uri uri, String[] projection, String selection, String[] args, String order) {
        File file = resolve(uri);
        if (file == null) return null;
        String[] columns = projection != null ? projection
                : new String[] { OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE };
        MatrixCursor cursor = new MatrixCursor(columns);
        MatrixCursor.RowBuilder row = cursor.newRow();
        for (String name : columns) {
            if (OpenableColumns.DISPLAY_NAME.equals(name)) row.add(file.getName());
            else if (OpenableColumns.SIZE.equals(name)) row.add(file.length());
            else row.add(null);
        }
        return cursor;
    }

    @Override public Uri insert(Uri uri, ContentValues values) { throw new UnsupportedOperationException(); }
    @Override public int update(Uri uri, ContentValues values, String where, String[] args) { throw new UnsupportedOperationException(); }
    @Override public int delete(Uri uri, String where, String[] args) { throw new UnsupportedOperationException(); }
}
