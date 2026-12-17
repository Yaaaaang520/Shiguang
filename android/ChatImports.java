package com.shiji.shiguang;

import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import android.webkit.MimeTypeMap;
import android.webkit.WebMessage;
import android.webkit.WebMessagePort;
import android.webkit.WebResourceResponse;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayDeque;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.UUID;
import org.json.JSONArray;
import org.json.JSONObject;

/** Serve a file to the current import dialog only while its share is pending. */
final class ChatImports {
    private final Context context;
    private final ArrayDeque<Batch> queue = new ArrayDeque<>();
    private WebMessagePort delivered;

    private static final class Batch {
        final String id = UUID.randomUUID().toString();
        final Map<String, Uri> streams = new HashMap<>();
        final JSONArray items = new JSONArray();
        String message;
        java.io.File temporary;
    }

    ChatImports(Context context) { this.context = context; }

    synchronized boolean enqueueImages(ClipData clip) {
        if (clip == null || !queue.isEmpty()) return false;
        Batch batch = new Batch();
        try {
            for (int i = 0; i < clip.getItemCount(); i++) {
                Uri uri = clip.getItemAt(i).getUri();
                if (uri == null || !"content".equals(uri.getScheme())) continue;
                String mime = context.getContentResolver().getType(uri);
                if (mime == null || !mime.startsWith("image/")) continue;
                String path = "incoming/" + batch.id + "/" + i;
                batch.streams.put(path, uri);
                batch.items.put(new JSONObject().put("path", path).put("name", displayName(uri, i + 1)));
            }
            if (batch.items.length() == 0) return false;
            batch.message = new JSONObject().put("id", batch.id).put("clipboard", true)
                    .put("files", batch.items).toString();
            queue.add(batch);
            return true;
        } catch (Exception invalid) { return false; }
    }

    synchronized void enqueueAssistant(java.io.File file) {
        Batch batch = new Batch();
        String path = "incoming/" + batch.id + "/0";
        try {
            batch.temporary = file;
            batch.streams.put(path, ResultProvider.uri(context, file));
            batch.items.put(new JSONObject().put("path", path).put("name", file.getName()));
            batch.message = new JSONObject().put("id", batch.id).put("assistant", true)
                    .put("files", batch.items).toString();
            queue.add(batch);
        } catch (org.json.JSONException invalid) { file.delete(); }
    }

    void enqueue(Intent intent) {
        Batch batch = new Batch();
        try {
            CharSequence text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
            LinkedHashSet<Uri> uris = new LinkedHashSet<>();
            if (Intent.ACTION_VIEW.equals(intent.getAction())) uris.add(intent.getData());
            ClipData clip = intent.getClipData();
            if (clip != null) {
                for (int i = 0; i < clip.getItemCount(); i++) {
                    ClipData.Item item = clip.getItemAt(i);
                    if (item.getUri() != null) uris.add(item.getUri());
                    if (text == null) text = item.getText();
                }
            }
            if (Intent.ACTION_SEND_MULTIPLE.equals(intent.getAction())) {
                java.util.ArrayList<Uri> extra = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
                if (extra != null) uris.addAll(extra);
            } else {
                Uri uri = intent.getParcelableExtra(Intent.EXTRA_STREAM);
                if (uri != null) uris.add(uri);
            }
            for (Uri uri : uris) {
                if (uri == null || !"content".equals(uri.getScheme()) || uri.getAuthority() == null ||
                        uri.getAuthority().startsWith(context.getPackageName() + ".")) continue;
                String path = "incoming/" + batch.id + "/" + batch.items.length();
                String name = displayName(uri, batch.items.length() + 1);
                batch.streams.put(path, uri);
                batch.items.put(new JSONObject().put("path", path).put("name", name));
            }
            batch.message = new JSONObject().put("id", batch.id).put("text", text == null ? "" : text.toString())
                .put("files", batch.items).put("skipped", uris.size() - batch.items.length()).toString();
        } catch (Exception invalid) {
            batch.message = "{\"id\":\"" + batch.id + "\",\"files\":[],\"skipped\":1}";
        }
        synchronized (this) { queue.add(batch); }
    }

    private String displayName(Uri uri, int index) {
        String name = null;
        try (Cursor cursor = context.getContentResolver().query(uri,
                new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) name = cursor.getString(0);
        } catch (RuntimeException ignored) { }
        if (name == null || name.trim().isEmpty()) name = "聊天附件-" + index;
        if (!name.contains(".")) {
            try {
                String mime = context.getContentResolver().getType(uri);
                String extension = MimeTypeMap.getSingleton().getExtensionFromMimeType(mime);
                if (extension != null) name += "." + extension;
            } catch (RuntimeException ignored) { }
        }
        return name.replace('/', '_').replace('\\', '_');
    }

    synchronized void deliver(WebMessagePort port) {
        if (port == null || port == delivered || queue.isEmpty()) return;
        port.postMessage(new WebMessage("incoming:" + queue.peek().message));
        delivered = port;
    }

    synchronized void finish(String id, WebMessagePort port) {
        if (queue.isEmpty() || !queue.peek().id.equals(id)) return;
        Batch completed = queue.remove();
        if (completed.temporary != null) completed.temporary.delete();
        delivered = null;
        deliver(port);
    }

    synchronized void clear() {
        for (Batch batch : queue) if (batch.temporary != null) batch.temporary.delete();
        queue.clear();
        delivered = null;
    }

    WebResourceResponse open(String path) {
        Uri uri;
        synchronized (this) { uri = queue.isEmpty() ? null : queue.peek().streams.get(path); }
        Map<String, String> headers = Collections.singletonMap("Cache-Control", "no-store");
        if (uri != null) {
            try {
                String mime = context.getContentResolver().getType(uri);
                InputStream input = context.getContentResolver().openInputStream(uri);
                if (input != null) return new WebResourceResponse(mime == null ? "application/octet-stream" : mime,
                    null, 200, "OK", headers, input);
            } catch (IOException | RuntimeException ignored) { }
        }
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", headers,
            new ByteArrayInputStream(new byte[0]));
    }
}
