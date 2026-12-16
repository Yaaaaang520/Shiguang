package com.shiji.shiguang;

import android.os.Bundle;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;

/** The bundled DSH client fetches a session attachment through its existing paired connection. */
public class DshClient extends com.dshremote.app.MainActivity {
    private final Export export = new Export();

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getBridge().getWebView().addJavascriptInterface(export, "ShiguangExport");
    }

    @Override public void onDestroy() {
        export.cancel();
        super.onDestroy();
    }

    private final class Export {
        private File file;
        private FileOutputStream out;
        private long size;

        @JavascriptInterface public synchronized boolean begin(String name) {
            if (out != null) return false;
            try {
                file = ResultProvider.create(DshClient.this, name);
                out = new FileOutputStream(file);
                size = 0;
                return true;
            } catch (Exception error) {
                cancel();
                return false;
            }
        }

        @JavascriptInterface public synchronized boolean append(String chunk) {
            if (out == null) return false;
            try {
                byte[] bytes = Base64.decode(chunk, Base64.NO_WRAP);
                size += bytes.length;
                if (size > 512L * 1024 * 1024) throw new IOException();
                out.write(bytes);
                return true;
            } catch (Exception error) {
                cancel();
                return false;
            }
        }

        @JavascriptInterface public synchronized void cancel() {
            try { if (out != null) out.close(); } catch (IOException ignored) { }
            if (file != null) file.delete();
            file = null;
            out = null;
        }

        @JavascriptInterface public synchronized boolean finish(long expected) {
            if (out == null) return false;
            try {
                out.close();
                if (expected >= 0 && size != expected) throw new IOException();
                File ready = file;
                file = null;
                out = null;
                runOnUiThread(() -> RemoteShare.choose(DshClient.this, ready.getName(),
                        ready, null, null, ready::delete));
                return true;
            } catch (IOException error) {
                cancel();
                return false;
            }
        }
    }
}
