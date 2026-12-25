package com.shiji.shiguang;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.HandlerThread;
import android.util.Base64;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.JsResult;
import android.webkit.CookieManager;
import android.webkit.MimeTypeMap;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebMessage;
import android.webkit.WebMessagePort;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;
import android.window.OnBackInvokedDispatcher;
import java.io.BufferedOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

public final class MainActivity extends Activity {
    private static final String BUNDLED_SITE = "https://shiguang.localhost";
    private static final boolean SHARE = BUNDLED_SITE.equals("https://shiguang.localhost");
    private volatile String home = BUNDLED_SITE + "/";

    private static boolean validSpace(String domain) {
        return domain.matches("[a-z0-9][a-z0-9-]{1,54}-[0-9]{5,20}\\.tcloudbaseapp\\.com");
    }
    private static final int OPEN = 101;
    private static final int SAVE = 102;
    private final HandlerThread fileThread = new HandlerThread("ShiguangDocuments");
    private Handler files;
    private WebView web;
    private ValueCallback<Uri[]> pendingChooser;
    private PermissionRequest pendingCamera;
    private static final int CAMERA = 8184;
    private WebMessagePort port;
    private WebMessagePort pendingSave;
    private OutputStream output;
    private File shareFile;
    private String sharePackage;
    private long sharedBytes;
    private String widgetAction;
    private final ChatImports chatImports = new ChatImports(this);
    private Updates updates;
    private boolean checking;
    private String installVersion;

    private void openDsh(String address) {
        Uri uri = Uri.parse(address);
        String host = uri.getHost();
        if (host == null || !address.matches("https?://[a-z0-9.-]+(:[0-9]{1,5})?")
                || uri.getPort() > 65535 || uri.getPort() == 0) return;
        if (!host.endsWith(".ts.net") && !host.matches(
                "(10\\.|192\\.168\\.|172\\.(1[6-9]|2[0-9]|3[01])\\.|100\\.(6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])\\.)[0-9.]+")) return;
        // A Custom Tab isolates the upstream client from the app WebView and its file bridge.
        Intent browser = new Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE);
        Bundle extras = new Bundle();
        extras.putBinder("android.support.customtabs.extra.SESSION", null);
        extras.putInt("android.support.customtabs.extra.TOOLBAR_COLOR", Color.rgb(100, 68, 196));
        browser.putExtras(extras);
        try { startActivity(browser); }
        catch (ActivityNotFoundException error) {
            Toast.makeText(this, "请安装或启用浏览器后再打开 DSH Remote。", Toast.LENGTH_LONG).show();
        }
    }

    private void offerInstaller() {
        if (installVersion == null || !hasWindowFocus() || isFinishing() || isDestroyed()) return;
        String version = installVersion;
        new AlertDialog.Builder(this).setTitle("拾光 " + version + " 已下载")
            .setMessage("点击更新后，按安卓系统提示确认安装。也可稍后在更新日志里安装。")
            .setNegativeButton("稍后", null)
            .setPositiveButton("更新", (dialog, which) -> {
                web.evaluateJavascript("window.canApplyUpdate?.() === true", ready -> {
                    if (!"true".equals(ready)) {
                        Toast.makeText(this, "请先完成编辑、同步或账号操作后重试。", Toast.LENGTH_LONG).show();
                        return;
                    }
                    CookieManager.getInstance().flush();
                    Intent install = new Intent(Intent.ACTION_VIEW);
                    install.setDataAndType(UpdateProvider.uri(this), UpdateProvider.TYPE);
                    install.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    try { startActivity(install); }
                    catch (RuntimeException error) { Toast.makeText(this, "请检查系统安装权限后重试。", Toast.LENGTH_LONG).show(); }
                });
            }).show();
    }

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        updates = new Updates(this, SHARE);
        widgetAction = getIntent().getAction();
        fileThread.start();
        files = new Handler(fileThread.getLooper());
        if (state == null) receiveShare(getIntent());
        files.post(() -> ResultProvider.cleanup(this));
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.WHITE);
        web = new WebView(this);
        root.addView(web);
        setContentView(root);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            getWindow().getInsetsController().setSystemBarsAppearance(
                android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS,
                android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS);
            root.setOnApplyWindowInsetsListener((view, windowInsets) -> {
                Insets insets = windowInsets.getInsets(WindowInsets.Type.systemBars()
                    | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(insets.left, insets.top, insets.right, insets.bottom);
                return WindowInsets.CONSUMED;
            });
            root.requestApplyInsets();
        }
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::handleBack);
        }
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setSupportMultipleWindows(false);
        settings.setTextZoom(100);
        web.setWebViewClient(new PageClient());
        web.setWebChromeClient(new PhoneChrome());
        if (SHARE) {
            String domain = getPreferences(MODE_PRIVATE).getString("cloud-domain", "");
            if (validSpace(domain)) home = "https://" + domain + "/";
        }
        web.loadUrl(home);
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        receiveShare(intent);
        widgetAction = intent.getAction();
        openWidgetAction();
    }

    private void receiveShare(Intent intent) {
        File remote = RemoteShare.take(intent);
        if (remote != null) {
            chatImports.enqueueAssistant(remote);
            chatImports.deliver(port);
            return;
        }
        boolean openFile = Intent.ACTION_VIEW.equals(intent.getAction()) && "content".equals(intent.getScheme());
        if (!openFile && !Intent.ACTION_SEND.equals(intent.getAction()) &&
                !Intent.ACTION_SEND_MULTIPLE.equals(intent.getAction())) return;
        files.post(() -> {
            chatImports.enqueue(intent);
            runOnUiThread(() -> chatImports.deliver(port));
        });
    }

    private void launchChat(String platform) {
        String target = "wx".equals(platform) ? "com.tencent.mm" : "com.tencent.mobileqq";
        Intent launch = getPackageManager().getLaunchIntentForPackage(target);
        if (launch != null) {
            try {
                startActivity(launch);
                return;
            } catch (ActivityNotFoundException | SecurityException ignored) { }
        }
        port.postMessage(new WebMessage("chat-unavailable:" + platform));
    }

    private void openWidgetAction() {
        if (port == null || widgetAction == null) return;
        if ("shiguang.todo".equals(widgetAction) || "shiguang.journal".equals(widgetAction)
                || widgetAction.startsWith("shiguang.brief.")) {
            port.postMessage(new WebMessage(widgetAction));
        }
        widgetAction = null;
    }

    private void reportNoticeStatus() {
        if (port == null) return;
        port.postMessage(new WebMessage("notice-status:" + BriefReminder.enabled(this)
                + ":" + BriefReminder.exactAllowed(this)));
    }

    @Override protected void onResume() {
        super.onResume();
        reportNoticeStatus();
    }

    @Override public void onRequestPermissionsResult(int code, String[] names, int[] results) {
        super.onRequestPermissionsResult(code, names, results);
        if (code == CAMERA && pendingCamera != null) {
            PermissionRequest request = pendingCamera;
            pendingCamera = null;
            if (results.length > 0 && results[0] == android.content.pm.PackageManager.PERMISSION_GRANTED
                    && allowsCamera(request)) {
                request.grant(new String[] { PermissionRequest.RESOURCE_VIDEO_CAPTURE });
            } else request.deny();
        }
        if (code == 8183) reportNoticeStatus();
        if (code == 8183 && (results.length == 0 || results[0] != android.content.pm.PackageManager.PERMISSION_GRANTED)) {
            Toast.makeText(this, "请在系统设置中允许拾光通知，才能收到提醒。", Toast.LENGTH_LONG).show();
        }
    }

    private void handleBack() {
        web.evaluateJavascript("window.phoneBack ? window.phoneBack() : false", handled -> {
            if (!"true".equals(handled)) moveTaskToBack(true);
        });
    }

    @Override public void onBackPressed() {
        handleBack();
    }

    private final class PageClient extends WebViewClient {
        @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            String url = request.getUrl().toString();
            if (!request.isForMainFrame()) return !url.startsWith("blob:" + home);
            return !home.equals(url);
        }

        @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            String url = request.getUrl().toString();
            String current = home;
            if (!url.startsWith(current)) return null;
            String name = url.substring(current.length());
            if ("GET".equals(request.getMethod()) && name.startsWith("incoming/")) {
                return chatImports.open(name);
            }
            if (name.isEmpty()) name = "index.html";
            if ("GET".equals(request.getMethod()) && !name.contains("..") &&
                (name.equals("index.html") || name.startsWith("vendor/"))) {
                String mime = name.endsWith(".html") ? "text/html"
                    : name.endsWith(".js") ? "text/javascript"
                    : name.endsWith(".ttf") ? "font/ttf" : "application/octet-stream";
                try {
                    Map<String, String> headers = new HashMap<>();
                    headers.put("Cache-Control", "no-store");
                    headers.put("X-Content-Type-Options", "nosniff");
                    return new WebResourceResponse(mime, mime.startsWith("text/") ? "UTF-8" : null,
                        200, "OK", headers, name.equals("index.html") ? updates.page() : getAssets().open(name));
                } catch (IOException ignored) { }
            }
            return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", null,
                new ByteArrayInputStream(new byte[0]));
        }

        @Override public void onPageFinished(WebView view, String url) {
            if (!home.equals(url) || !home.equals(view.getUrl())) return;
            if (port != null) port.close();
            files.post(MainActivity.this::closeOutput);
            WebMessagePort[] channel = web.createWebMessageChannel();
            port = channel[0];
            port.setWebMessageCallback(new WebMessagePort.WebMessageCallback() {
                @Override public void onMessage(WebMessagePort source, WebMessage message) {
                    if (source != port) return;
                    String data = message.getData();
                    if ("install-update".equals(data)) {
                        offerInstaller();
                    } else if ("check-update".equals(data)) {
                        if (installVersion != null) {
                            reply(source, "update:installer:" + installVersion);
                            return;
                        }
                        if (checking) {
                            reply(source, "update:downloading");
                            return;
                        }
                        checking = true;
                        String origin = home;
                        new Thread(() -> {
                            String result = updates.check(origin);
                            runOnUiThread(() -> {
                                if (port != null && (SHARE || origin.equals(home))) reply(port, "update:" + result);
                            });
                            try {
                                String ready = updates.prepareInstaller(origin);
                                runOnUiThread(() -> {
                                    if (port == null || (!SHARE && !origin.equals(home))) return;
                                    installVersion = ready;
                                    if (ready != null) reply(port, "update:installer:" + ready);
                                });
                            } catch (Exception error) {
                                reply(source, "update:offline");
                            } finally { runOnUiThread(() -> checking = false); }
                        }, "ShiguangUpdate").start();
                    } else if ("open-chat:wx".equals(data) || "open-chat:qq".equals(data)) {
                        launchChat(data.substring(10));
                    } else if (data.startsWith("import-done:")) {
                        chatImports.finish(data.substring(12), port);
                    } else if (data.matches("(sessions|client|hosts):(dsh|codex)")) {
                        String activity = data.endsWith(":dsh")
                            ? "com.shiji.shiguang.DshClient" : "dev.codexremote.codex_remote.MainActivity";
                        if ("sessions:dsh".equals(data) || "hosts:dsh".equals(data)) activity = "com.shiji.shiguang.DshSessions";
                        Intent intent = new Intent().setClassName(MainActivity.this, activity);
                        if ("hosts:dsh".equals(data)) intent.putExtra("manageHosts", true);
                        if ("hosts:codex".equals(data)) intent.putExtra("route", "/hosts");
                        if ("sessions:codex".equals(data)) intent.putExtra("route", "/sessions");
                        try { startActivity(intent); }
                        catch (ActivityNotFoundException error) {
                            Toast.makeText(MainActivity.this, "请在更新日志中完成应用升级。", Toast.LENGTH_LONG).show();
                        }
                    } else if (data.startsWith("dsh:")) {
                        openDsh(data.substring(4));
                    } else if ("notice-status".equals(data)) {
                        reportNoticeStatus();
                    } else if ("notice-settings".equals(data) || "alarm-settings".equals(data)) {
                        Intent settings = new Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                                .putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, getPackageName());
                        if ("alarm-settings".equals(data) && Build.VERSION.SDK_INT >= 31) {
                            settings = new Intent(android.provider.Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
                                    Uri.parse("package:" + getPackageName()));
                        }
                        try { startActivity(settings); }
                        catch (RuntimeException unavailable) {
                            Toast.makeText(MainActivity.this, "请在系统设置中管理拾光的通知和闹钟权限。", Toast.LENGTH_LONG).show();
                        }
                    } else if (data.startsWith("notices:") || data.startsWith("enable-notices:")) {
                        BriefReminder.replace(MainActivity.this, data.substring(data.indexOf(':') + 1));
                        if (data.startsWith("enable-notices:") && Build.VERSION.SDK_INT >= 33 &&
                                checkSelfPermission("android.permission.POST_NOTIFICATIONS") != android.content.pm.PackageManager.PERMISSION_GRANTED) {
                            requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 8183);
                        } else if (data.startsWith("enable-notices:") && !BriefReminder.enabled(MainActivity.this)) {
                            Toast.makeText(MainActivity.this, "请在系统设置中允许拾光发送通知。", Toast.LENGTH_LONG).show();
                        }
                    } else if (data.startsWith("widget:")) {
                        if (data.length() < 32768) TodayWidget.save(MainActivity.this, data.substring(7));
                        openWidgetAction();
                    } else if (SHARE && data.startsWith("space:")) {
                        String domain = data.substring(6);
                        if (!domain.isEmpty() && !validSpace(domain)) return;
                        getPreferences(MODE_PRIVATE).edit().putString("cloud-domain", domain).apply();
                        home = domain.isEmpty() ? BUNDLED_SITE + "/" : "https://" + domain + "/";
                        TodayWidget.save(MainActivity.this, "{}");
                        BriefReminder.replace(MainActivity.this, "[]");
                        web.loadUrl(home);
                    } else if ("paste-picture".equals(data)) {
                        try {
                            ClipData clip = getSystemService(android.content.ClipboardManager.class).getPrimaryClip();
                            if (chatImports.enqueueImages(clip)) chatImports.deliver(source);
                            else reply(source, "no-picture");
                        } catch (RuntimeException denied) { reply(source, "no-picture"); }
                    } else if (data.startsWith("share:")) {
                        if (pendingSave != null) reply(source, "busy");
                        else files.post(() -> startShare(source, data));
                    } else if (data.startsWith("save:")) chooseDestination(source, data.substring(5));
                    else files.post(() -> writePart(source, data));
                }
            });
            web.postWebMessage(new WebMessage("shiguang-files", new WebMessagePort[]{channel[1]}),
                Uri.parse(home));
            port.postMessage(new WebMessage("sharing-ready"));
            port.postMessage(new WebMessage("picture-clipboard-ready"));
            port.postMessage(new WebMessage("dsh-ready"));
            port.postMessage(new WebMessage("clients-ready"));
            port.postMessage(new WebMessage("chat-import-ready"));
            chatImports.deliver(port);
        }
    }

    private boolean allowsCamera(PermissionRequest request) {
        Uri page = Uri.parse(home);
        Uri origin = request.getOrigin();
        String[] resources = request.getResources();
        return home.equals(web.getUrl()) && "https".equals(origin.getScheme())
                && page.getAuthority().equals(origin.getAuthority())
                && resources.length == 1 && PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resources[0]);
    }

    private final class PhoneChrome extends WebChromeClient {
        @Override public void onPermissionRequest(PermissionRequest request) {
            if (pendingCamera != null || !allowsCamera(request)) { request.deny(); return; }
            if (checkSelfPermission(android.Manifest.permission.CAMERA) == android.content.pm.PackageManager.PERMISSION_GRANTED) {
                request.grant(new String[] { PermissionRequest.RESOURCE_VIDEO_CAPTURE });
            } else {
                pendingCamera = request;
                requestPermissions(new String[] { android.Manifest.permission.CAMERA }, CAMERA);
            }
        }
        @Override public void onPermissionRequestCanceled(PermissionRequest request) {
            if (request == pendingCamera) pendingCamera = null;
        }

        @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                                   FileChooserParams params) {
            if (pendingChooser != null) pendingChooser.onReceiveValue(null);
            pendingChooser = callback;
            String[] types = params.getAcceptTypes();
            boolean images = types != null && types.length == 1 && "image/*".equals(types[0]);
            boolean multiple = params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE;
            if (images && Build.VERSION.SDK_INT >= 33) {
                Intent picker = new Intent(android.provider.MediaStore.ACTION_PICK_IMAGES).setType("image/*");
                if (multiple) picker.putExtra(android.provider.MediaStore.EXTRA_PICK_IMAGES_MAX,
                    android.provider.MediaStore.getPickImagesMaxLimit());
                try {
                    startActivityForResult(picker, OPEN);
                    return true;
                } catch (ActivityNotFoundException ignored) { /* Fall back to the system document picker. */ }
            }
            Intent open = new Intent(images ? Intent.ACTION_GET_CONTENT : Intent.ACTION_OPEN_DOCUMENT);
            open.addCategory(Intent.CATEGORY_OPENABLE);
            open.setType(images ? "image/*" : "*/*");
            open.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, multiple);
            try {
                startActivityForResult(open, OPEN);
            } catch (ActivityNotFoundException error) {
                pendingChooser = null;
                callback.onReceiveValue(null);
                Toast.makeText(MainActivity.this, "请先启用系统文件管理器", Toast.LENGTH_SHORT).show();
            }
            return true;
        }

        @Override public boolean onJsConfirm(WebView view, String url, String text, JsResult result) {
            new AlertDialog.Builder(MainActivity.this).setTitle("拾光").setMessage(text)
                .setPositiveButton("确定", (dialog, button) -> result.confirm())
                .setNegativeButton("取消", (dialog, button) -> result.cancel())
                .setOnCancelListener(dialog -> result.cancel()).show();
            return true;
        }
    }

    private void chooseDestination(WebMessagePort source, String name) {
        if (pendingSave != null) {
            reply(source, "busy");
            return;
        }
        pendingSave = source;
        Intent save = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        save.addCategory(Intent.CATEGORY_OPENABLE);
        String extension = name.substring(name.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT);
        String mime = MimeTypeMap.getSingleton().getMimeTypeFromExtension(extension);
        save.setType(mime == null ? "application/octet-stream" : mime);
        save.putExtra(Intent.EXTRA_TITLE, name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_"));
        try {
            startActivityForResult(save, SAVE);
        } catch (ActivityNotFoundException error) {
            pendingSave = null;
            reply(source, "error");
        }
    }

    @Override protected void onActivityResult(int request, int result, Intent intent) {
        super.onActivityResult(request, result, intent);
        Uri selected = result == RESULT_OK && intent != null ? intent.getData() : null;
        if (request == OPEN && pendingChooser != null) {
            ArrayList<Uri> items = new ArrayList<>();
            if (selected != null && "content".equals(selected.getScheme())) items.add(selected);
            ClipData clip = result == RESULT_OK && intent != null ? intent.getClipData() : null;
            for (int i = 0; clip != null && i < clip.getItemCount(); i++) {
                Uri uri = clip.getItemAt(i).getUri();
                if (uri != null && "content".equals(uri.getScheme()) && !items.contains(uri)) items.add(uri);
            }
            pendingChooser.onReceiveValue(items.isEmpty() ? null : items.toArray(new Uri[0]));
            pendingChooser = null;
        } else if (request == SAVE && pendingSave != null) {
            WebMessagePort source = pendingSave;
            pendingSave = null;
            if (source != port) return;
            if (selected == null || !"content".equals(selected.getScheme())) {
                reply(source, "cancel");
                return;
            }
            files.post(() -> {
                try {
                    OutputStream stream = getContentResolver().openOutputStream(selected, "wt");
                    if (stream == null) throw new IOException();
                    output = new BufferedOutputStream(stream);
                    reply(source, "next");
                } catch (IOException | RuntimeException error) { reply(source, "error"); }
            });
        }
    }

    private void startShare(WebMessagePort source, String request) {
        if (output != null) { reply(source, "busy"); return; }
        String[] parts = request.split(":", 3);
        if (parts.length != 3 || !("wx".equals(parts[1]) || "qq".equals(parts[1]) || "picture".equals(parts[1]))) {
            reply(source, "error");
            return;
        }
        try {
            shareFile = ResultProvider.create(this, parts[2]);
            sharePackage = "picture".equals(parts[1]) ? "picture" :
                    "wx".equals(parts[1]) ? "com.tencent.mm" : "com.tencent.mobileqq";
            sharedBytes = 0;
            output = new BufferedOutputStream(new FileOutputStream(shareFile));
            reply(source, "next");
        } catch (IOException | RuntimeException error) {
            closeOutput();
            reply(source, "share-error");
        }
    }

    private void sendFile(WebMessagePort source, File file, String target) {
        if (source != port || isFinishing() || isDestroyed()) { file.delete(); return; }
        Uri uri = ResultProvider.uri(this, file);
        if ("picture".equals(target)) {
            try {
                getSystemService(android.content.ClipboardManager.class).setPrimaryClip(
                        ClipData.newUri(getContentResolver(), "拾光图片", uri));
                reply(source, "copied-picture");
            } catch (RuntimeException error) {
                file.delete();
                reply(source, "share-error");
            }
            return;
        }
        Intent send = new Intent(Intent.ACTION_SEND).setType(ResultProvider.mime(file.getName()))
                .putExtra(Intent.EXTRA_STREAM, uri).putExtra(Intent.EXTRA_TITLE, file.getName())
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION).setPackage(target);
        send.setClipData(ClipData.newRawUri(file.getName(), uri));
        try {
            if (send.resolveActivity(getPackageManager()) == null) send.setType("*/*");
            if (send.resolveActivity(getPackageManager()) == null) {
                file.delete();
                reply(source, target.equals("com.tencent.mm") ? "no-wx" : "no-qq");
                return;
            }
            startActivity(send);
            reply(source, "shared");
        } catch (RuntimeException error) {
            file.delete();
            reply(source, "share-error");
        }
    }

    // Each acknowledgement allows one more block, keeping large backups out of the UI thread.
    private void writePart(WebMessagePort source, String data) {
        try {
            if (output == null) throw new IOException();
            if (data.equals("finish")) {
                output.close();
                output = null;
                if (shareFile == null) reply(source, "done");
                else {
                    File file = shareFile;
                    String target = sharePackage;
                    shareFile = null;
                    runOnUiThread(() -> sendFile(source, file, target));
                }
            } else if (data.equals("abort")) {
                closeOutput();
                reply(source, "error");
            } else {
                byte[] chunk = Base64.decode(data, Base64.NO_WRAP);
                if (shareFile != null) {
                    sharedBytes += chunk.length;
                    if (sharedBytes > 48L * 1024 * 1024) throw new IOException();
                }
                output.write(chunk);
                reply(source, "next");
            }
        } catch (IOException | RuntimeException error) {
            closeOutput();
            reply(source, "error");
        }
    }

    private void closeOutput() {
        if (output != null) try { output.close(); } catch (IOException ignored) { }
        output = null;
        if (shareFile != null) shareFile.delete();
        shareFile = null;
    }

    private void reply(WebMessagePort source, String data) {
        runOnUiThread(() -> {
            if (source == port) source.postMessage(new WebMessage(data));
        });
    }

    @Override protected void onDestroy() {
        if (pendingCamera != null) pendingCamera.deny();
        pendingCamera = null;
        if (pendingChooser != null) pendingChooser.onReceiveValue(null);
        if (port != null) port.close();
        port = null;
        chatImports.clear();
        files.post(this::closeOutput);
        fileThread.quitSafely();
        web.destroy();
        super.onDestroy();
    }
}
