package com.shiji.shiguang;

import android.os.Bundle;
import android.webkit.JavascriptInterface;

/** Shares DSH's WebView origin and plugin lifecycle with the complete client. */
public final class DshSessions extends DshClient {
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getBridge().getWebView().addJavascriptInterface(new Navigation(), "ShiguangSession");
    }

    private final class Navigation {
        @JavascriptInterface public boolean manageHosts() {
            return getIntent().getBooleanExtra("manageHosts", false);
        }

        @JavascriptInterface public void close() {
            runOnUiThread(DshSessions.this::finish);
        }
    }
}
