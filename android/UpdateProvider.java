package com.shiji.shiguang;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.File;
import java.io.FileNotFoundException;

/** Grant the Android package installer read access to just the verified release. */
public final class UpdateProvider extends ContentProvider {
    static final String TYPE = "application/vnd.android.package-archive";

    static File packageFile(Context context) {
        return new File(context.getCacheDir(), "release.apk");
    }

    static Uri uri(Context context) {
        return Uri.parse("content://" + context.getPackageName() + ".updates/release.apk");
    }

    @Override public boolean onCreate() { return true; }
    @Override public String getType(Uri uri) { return uri(getContext()).equals(uri) ? TYPE : null; }

    @Override public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        if (!"r".equals(mode) || getType(uri) == null) throw new FileNotFoundException();
        return ParcelFileDescriptor.open(packageFile(getContext()), ParcelFileDescriptor.MODE_READ_ONLY);
    }

    @Override public Cursor query(Uri uri, String[] projection, String selection, String[] args, String order) {
        if (getType(uri) == null) return null;
        String[] columns = projection != null ? projection
                : new String[] { OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE };
        MatrixCursor cursor = new MatrixCursor(columns);
        MatrixCursor.RowBuilder row = cursor.newRow();
        File file = packageFile(getContext());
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
