package com.shiji.shiguang;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.Intent;
import android.net.Uri;
import android.widget.Toast;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/** A remote file enters the assistant as an unsent attachment, or goes to a contact picker. */
public final class RemoteShare {
    private static final String ACTION = "com.shiji.shiguang.OPEN_ASSISTANT_FILE";
    private static final ConcurrentHashMap<String, File> pending = new ConcurrentHashMap<>();

    static File take(Intent intent) {
        if (!ACTION.equals(intent.getAction())) return null;
        String id = intent.getStringExtra("attachment");
        return id == null ? null : pending.remove(id);
    }

    public static void choose(Activity owner, String name, File source, byte[] data,
                              Runnable save, Runnable finished) {
        if (owner.isFinishing() || owner.isDestroyed()) {
            finished.run();
            return;
        }
        String[] options = save == null ? new String[]{"微信", "QQ", "拾光 AI"}
                : new String[]{"微信", "QQ", "拾光 AI", "保存到手机"};
        new AlertDialog.Builder(owner).setTitle(name)
            .setItems(options, (dialog, which) -> {
                if (which == 3) {
                    save.run();
                    return;
                }
                Toast.makeText(owner, "正在准备分享…", Toast.LENGTH_SHORT).show();
                new Thread(() -> {
                    File copy = null;
                    try {
                        copy = ResultProvider.create(owner, name);
                        try (FileOutputStream out = new FileOutputStream(copy)) {
                            if (source != null) {
                                try (FileInputStream in = new FileInputStream(source)) {
                                    byte[] buffer = new byte[65536];
                                    for (int count; (count = in.read(buffer)) != -1;) out.write(buffer, 0, count);
                                }
                            } else out.write(data);
                        }
                        File ready = copy;
                        owner.runOnUiThread(() -> {
                            if (owner.isDestroyed() || owner.isFinishing()) ready.delete();
                            else deliver(owner, ready, which);
                            finished.run();
                        });
                    } catch (IOException | RuntimeException error) {
                        if (copy != null) copy.delete();
                        owner.runOnUiThread(() -> {
                            Toast.makeText(owner, "无法准备文件，请检查存储空间。", Toast.LENGTH_LONG).show();
                            finished.run();
                        });
                    }
                }, "Remote file export").start();
            })
            .setNegativeButton("取消", (dialog, which) -> finished.run())
            .setOnCancelListener(dialog -> finished.run()).show();
    }

    private static void deliver(Activity owner, File file, int which) {
        String id = UUID.randomUUID().toString();
        try {
            if (which == 2) {
                if (file.length() > 48L * 1024 * 1024) {
                    file.delete();
                    Toast.makeText(owner, "文件超过 48 MB，请拆分后再添加到 AI。", Toast.LENGTH_LONG).show();
                    return;
                }
                pending.put(id, file);
                owner.startActivity(new Intent(owner, MainActivity.class).setAction(ACTION)
                        .putExtra("attachment", id).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP));
                return;
            }
            Uri uri = ResultProvider.uri(owner, file);
            Intent send = new Intent(Intent.ACTION_SEND).setType(ResultProvider.mime(file.getName()))
                    .putExtra(Intent.EXTRA_STREAM, uri).putExtra(Intent.EXTRA_TITLE, file.getName())
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    .setPackage(which == 0 ? "com.tencent.mm" : "com.tencent.mobileqq");
            send.setClipData(ClipData.newRawUri(file.getName(), uri));
            if (send.resolveActivity(owner.getPackageManager()) == null) send.setType("*/*");
            owner.startActivity(send);
        } catch (RuntimeException error) {
            pending.remove(id);
            file.delete();
            Toast.makeText(owner, "无法打开分享目标，请确认应用已安装并支持该格式。", Toast.LENGTH_LONG).show();
        }
    }
}
