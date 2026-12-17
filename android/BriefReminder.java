package com.shiji.shiguang;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import org.json.JSONArray;

public final class BriefReminder extends BroadcastReceiver {
    private static final String CHANNEL = "assistant-reminders";
    private static final String EVENTS = "schedule-reminders";

    private static SharedPreferences state(Context context) {
        return context.getSharedPreferences(CHANNEL, Context.MODE_PRIVATE);
    }

    static boolean exactAllowed(Context context) {
        return Build.VERSION.SDK_INT < 31 || context.getSystemService(AlarmManager.class).canScheduleExactAlarms();
    }

    static boolean enabled(Context context) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        NotificationChannel channel = manager.getNotificationChannel(EVENTS);
        return manager.areNotificationsEnabled() &&
                (channel == null || channel.getImportance() != NotificationManager.IMPORTANCE_NONE);
    }

    static void replace(Context context, String json) {
        try {
            JSONArray items = new JSONArray(json);
            schedule(context, items);
        } catch (org.json.JSONException invalid) { }
    }

    private static void schedule(Context context, JSONArray items) {
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        PendingIntent trigger = PendingIntent.getBroadcast(context, 0, new Intent(context, BriefReminder.class),
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        alarms.cancel(trigger);
        long now = System.currentTimeMillis();
        long next = Long.MAX_VALUE;
        JSONArray remaining = new JSONArray();
        for (int i = 0; i < items.length(); i++) {
            JSONArray item = items.optJSONArray(i);
            if (item == null) continue;
            long at = item.optLong(0, 0);
            if (at > now) {
                next = Math.min(at, next);
                remaining.put(item);
            } else if (now - at < 30 * 60000L) {
                notifyItem(context, item, i);
            }
        }
        state(context).edit().putString("items", remaining.toString()).apply();
        if (next == Long.MAX_VALUE) return;
        if (exactAllowed(context)) {
            try {
                alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, trigger);
                return;
            } catch (SecurityException changed) { /* Permission changed during scheduling. */ }
        }
        alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, trigger);
    }

    public static void codexCompleted(Context context, String title) {
        long now = System.currentTimeMillis();
        notifyItem(context, new JSONArray().put(now).put("codex").put(title).put("任务已完成"),
                (int) System.nanoTime());
    }

    private static void notifyItem(Context context, JSONArray item, int index) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (!manager.areNotificationsEnabled()) return;
        String kind = item.optString(1);
        boolean task = "task".equals(kind);
        boolean codex = "codex".equals(kind);
        boolean event = task || "course".equals(kind) || codex;
        String channel = event ? EVENTS : CHANNEL;
        manager.createNotificationChannel(new NotificationChannel(channel, event ? "待办、课程与远程任务" : "拾光助手",
                event ? NotificationManager.IMPORTANCE_HIGH : NotificationManager.IMPORTANCE_DEFAULT));
        String title = codex ? "Codex Remote" : event ? (task ? "待办提醒" : "课程提醒") : "拾光助手";
        String message = event ? item.optString(2) + " · " + item.optString(3) :
                "week".equals(kind) ? "本周总结可以查看了" :
                "day".equals(kind) ? "查看今天的简报" : "你有即将开始的安排";
        Intent open = new Intent(context, MainActivity.class).setAction("shiguang.brief." + kind);
        if (codex) {
            open.setClassName(context, "dev.codexremote.codex_remote.MainActivity")
                    .putExtra("route", "/sessions").addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
        }
        PendingIntent tap = PendingIntent.getActivity(context, 0, open,
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification note = new Notification.Builder(context, channel)
                .setSmallIcon(context.getApplicationInfo().icon).setContentTitle(title)
                .setContentText(message).setStyle(new Notification.BigTextStyle().bigText(message))
                .setContentIntent(tap).setAutoCancel(true).build();
        try { manager.notify(kind + item.optLong(0), index, note); } catch (SecurityException denied) { }
    }

    @Override public void onReceive(Context context, Intent intent) {
        replace(context, state(context).getString("items", "[]"));
    }
}
