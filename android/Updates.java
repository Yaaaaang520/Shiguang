package com.shiji.shiguang;

import android.content.Context;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.util.AtomicFile;
import android.util.Base64;
import java.io.*;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.security.spec.X509EncodedKeySpec;
import java.util.zip.GZIPInputStream;
import org.json.JSONObject;

final class Updates {
    private static final String RELEASES = "https://github.com/Yaaaaang520/shiguang-releases/releases/";
    private final Context context;
    private final boolean shared;
    private final String target;
    private final String base;
    private final AtomicFile cache;
    private volatile String active;
    private volatile String[] nativeUpdate;

    Updates(Context context, boolean share) {
        this.context = context.getApplicationContext();
        shared = share;
        target = share ? "android-share" : "android-personal";
        cache = new AtomicFile(new File(context.getFilesDir(), "signed-ui-v1.json"));
        String version;
        try { version = context.getPackageManager().getPackageInfo(context.getPackageName(), 0).versionName; }
        catch (Exception error) { version = "1.3.0"; }
        active = base = version;
    }

    private static int number(String version) {
        int n = 0;
        for (String part : version.split("\\.")) n = n * 1000 + Integer.parseInt(part);
        return n;
    }

    private static byte[] read(InputStream in, int limit) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        copy(in, out, limit);
        return out.toByteArray();
    }

    private static void copy(InputStream in, OutputStream out, int limit) throws IOException {
        byte[] buffer = new byte[16384];
        for (int n; (n = in.read(buffer)) != -1;) {
            limit -= n;
            if (limit < 0) throw new IOException();
            out.write(buffer, 0, n);
        }
    }

    private byte[] download(String site, String name, String version, int limit) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        downloadTo(site, name, version, limit, out);
        return out.toByteArray();
    }

    private void downloadTo(String site, String name, String version, int limit, OutputStream out) throws IOException {
        String release = version == null ? "latest/download/" : "download/v" + version + "/";
        URL url = new URL((shared ? RELEASES + release : site) + name);
        for (int hop = 0; hop <= 4; hop++) {
            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            conn.setUseCaches(false);
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(10000);
            conn.setReadTimeout(18000);
            try {
                int status = conn.getResponseCode();
                if (status == 200) {
                    try (InputStream input = conn.getInputStream()) { copy(input, out, limit); }
                    return;
                }
                String next = conn.getHeaderField("Location");
                if (!shared || next == null || (status != 301 && status != 302 && status != 303 &&
                        status != 307 && status != 308)) throw new IOException();
                url = new URL(url, next);
                String host = url.getHost();
                if (!"https".equals(url.getProtocol()) || url.getUserInfo() != null ||
                        (!"github.com".equals(host) && !host.endsWith(".githubusercontent.com"))) throw new IOException();
            } finally { conn.disconnect(); }
        }
        throw new IOException();
    }

    private String[] inspect(JSONObject record, String format) throws Exception {
        String info = record.getString("info");
        String[] parts = info.split(":", -1);
        if (parts.length != 4 || !format.equals(parts[0]) || !target.equals(parts[1]) ||
                !parts[2].matches("[0-9]{1,3}\\.[0-9]{1,3}\\.[0-9]{1,3}") ||
                !parts[3].matches("[a-f0-9]{64}")) throw new IOException();
        Signature verifier = Signature.getInstance("SHA256withRSA");
        try (InputStream in = context.getAssets().open("public.der")) {
            verifier.initVerify(KeyFactory.getInstance("RSA").generatePublic(new X509EncodedKeySpec(read(in, 4096))));
        }
        verifier.update(info.getBytes(StandardCharsets.UTF_8));
        if (!verifier.verify(Base64.decode(record.getString("signature"), Base64.DEFAULT))) throw new IOException();
        return parts;
    }

    private static void verifyBytes(byte[] data, String hash) throws Exception {
        verifyDigest(MessageDigest.getInstance("SHA-256").digest(data), hash);
    }

    private static void verifyDigest(byte[] digest, String hash) throws IOException {
        for (int i = 0; i < digest.length; i++) {
            if ((digest[i] & 255) != Integer.parseInt(hash.substring(i*2, i*2+2), 16)) throw new IOException();
        }
    }

    private static byte[] decode(JSONObject record, String hash) throws Exception {
        byte[] data = Base64.decode(record.getString("data"), Base64.DEFAULT);
        verifyBytes(data, hash);
        try (GZIPInputStream in = new GZIPInputStream(new ByteArrayInputStream(data))) {
            byte[] page = read(in, 4194304);
            String html = new String(page, StandardCharsets.UTF_8);
            if (!html.contains("id=\"history-dialog\"") || !html.contains("id=\"journal-tab\"")) throw new IOException();
            return page;
        }
    }

    private synchronized JSONObject cached() throws Exception {
        return new JSONObject(new String(cache.readFully(), StandardCharsets.UTF_8));
    }

    InputStream page() throws IOException {
        try {
            JSONObject record = cached();
            String[] parts = inspect(record, "sg1");
            if (number(parts[2]) > number(base)) {
                byte[] page = decode(record, parts[3]);
                active = parts[2];
                return new ByteArrayInputStream(page);
            }
        } catch (Exception ignored) { }
        active = base;
        return context.getAssets().open("index.html");
    }

    private synchronized void save(JSONObject record) throws Exception {
        FileOutputStream out = cache.startWrite();
        try {
            out.write(record.toString().getBytes(StandardCharsets.UTF_8));
            cache.finishWrite(out);
        } catch (Exception error) {
            cache.failWrite(out);
            throw error;
        }
    }

    String prepareInstaller(String site) throws Exception {
        String[] info = nativeUpdate;
        if (info == null) return null;
        File apk = UpdateProvider.packageFile(context);
        AtomicFile file = new AtomicFile(apk);
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        try (InputStream cached = file.openRead()) {
            byte[] block = new byte[32768];
            for (int n; (n = cached.read(block)) != -1;) digest.update(block, 0, n);
            verifyDigest(digest.digest(), info[3]);
        } catch (Exception invalid) {
            String name = shared ? "Shiguang-Share-Android.apk" : "sg-" + info[3] + ".bin";
            digest.reset();
            FileOutputStream out = file.startWrite();
            try {
                downloadTo(site, name, info[2], 128 * 1024 * 1024, new DigestOutputStream(out, digest));
                verifyDigest(digest.digest(), info[3]);
                file.finishWrite(out);
            } catch (Exception error) {
                file.failWrite(out);
                throw error;
            }
        }
        PackageManager pm = context.getPackageManager();
        PackageInfo installed = pm.getPackageInfo(context.getPackageName(), PackageManager.GET_SIGNATURES);
        PackageInfo candidate = pm.getPackageArchiveInfo(apk.getAbsolutePath(), PackageManager.GET_SIGNATURES);
        if (candidate == null || !installed.packageName.equals(candidate.packageName)
                || !info[2].equals(candidate.versionName) || candidate.versionCode <= installed.versionCode
                || installed.signatures == null || installed.signatures.length == 0
                || !java.util.Arrays.equals(installed.signatures, candidate.signatures)) throw new IOException();
        return info[2];
    }

    String check(String site) {
        nativeUpdate = null;
        try {
            byte[] header = download(site, "sg-" + target + ".json", null, 8192);
            JSONObject record = new JSONObject(new String(header, StandardCharsets.UTF_8));
            String[] parts = inspect(record, "sg1");
            if (record.has("native")) {
                String[] info = inspect(record.getJSONObject("native"), "sgpkg1");
                if (number(info[2]) > number(base)) {
                    nativeUpdate = info;
                    return "downloading:" + info[2];
                }
                record.remove("native");
            }
            if (number(parts[2]) <= number(active)) return "current";
            try {
                JSONObject staged = cached();
                String[] old = inspect(staged, "sg1");
                if (number(old[2]) >= number(parts[2])) {
                    decode(staged, old[3]);
                    return old[2];
                }
            } catch (Exception ignored) { }
            byte[] data = download(site, "sg-" + parts[3] + ".bin", parts[2], 2097152);
            record.put("data", Base64.encodeToString(data, Base64.NO_WRAP));
            decode(record, parts[3]);
            save(record);
            return parts[2];
        } catch (Exception ignored) { return "offline"; }
    }
}
