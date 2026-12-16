package com.shiji.shiguang;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;
import java.time.LocalDate;
import org.json.JSONException;
import org.json.JSONObject;

public final class TodayWidget extends AppWidgetProvider {
    static void save(Context context, String snapshot) {
        context.getSharedPreferences("widget", Context.MODE_PRIVATE).edit().putString("days", snapshot).apply();
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, TodayWidget.class));
        if (ids.length > 0) update(context, manager, ids);
    }

    private static PendingIntent launch(Context context, String action) {
        Intent intent = new Intent(context, MainActivity.class).setAction(action)
            .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private static void update(Context context, AppWidgetManager manager, int[] ids) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.today_widget);
        String label = "今日待办";
        String lines = "打开拾光刷新待办";
        try {
            String snapshot = context.getSharedPreferences("widget", Context.MODE_PRIVATE).getString("days", "{}");
            JSONObject day = new JSONObject(snapshot).optJSONObject(LocalDate.now().toString());
            if (day != null) {
                int count = day.optInt("count");
                label += " · " + count;
                lines = count == 0 ? "今天没有未完成的待办" : day.optString("lines");
            }
        } catch (JSONException ignored) { }
        views.setTextViewText(R.id.widget_heading, label);
        views.setTextViewText(R.id.widget_tasks, lines);
        views.setOnClickPendingIntent(R.id.widget_root, launch(context, "shiguang.todo"));
        views.setOnClickPendingIntent(R.id.widget_new, launch(context, "shiguang.journal"));
        manager.updateAppWidget(ids, views);
    }

    @Override public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        update(context, manager, ids);
    }
}
