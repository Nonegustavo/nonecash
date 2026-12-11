package io.github.nonegustavo.nonecash;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.widget.RemoteViews;
import java.time.YearMonth;

/**
 * Home-screen widget: what was spent in the month, as the app last sent it through WidgetPlugin, and a
 * button that opens the app on the form to log an expense.
 */
public class QuickWidget extends AppWidgetProvider {
    static final String PREFS = "widget";
    static final String[] KEYS = {"month", "spent", "detail"};

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] widgetIds) {
        RemoteViews views = build(context);
        for (int id : widgetIds) manager.updateAppWidget(id, views);
    }

    /** Redraws every copy of the widget on the home screen, after the app sends new numbers. */
    static void refreshAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, QuickWidget.class));
        if (ids.length == 0) return;
        RemoteViews views = build(context);
        for (int id : ids) manager.updateAppWidget(id, views);
    }

    private static RemoteViews build(Context context) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.quick_widget);
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        // Last month's total would be wrong in a new month: dashes until the app opens.
        boolean fresh = YearMonth.now().toString().equals(prefs.getString("month", ""));
        views.setTextViewText(R.id.widget_spent, fresh ? prefs.getString("spent", "—") : "—");
        views.setTextViewText(R.id.widget_detail, fresh ? prefs.getString("detail", "") : "abra o app para atualizar");
        views.setOnClickPendingIntent(R.id.widget_root, open(context, "", 0));
        views.setOnClickPendingIntent(R.id.widget_add, open(context, "gastos?novo=1", 1));
        return views;
    }

    private static PendingIntent open(Context context, String route, int request) {
        Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse("nonecash://app/" + route), context, MainActivity.class);
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(context, request, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}
