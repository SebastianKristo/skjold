package no.kristo.drivewidget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.util.SizeF
import android.view.View
import android.widget.RemoteViews
import org.json.JSONObject
import java.io.File

internal fun cache(context: Context) = File(context.noBackupFilesDir, "drive-widget.json")

class GoogleDrive : DriveProvider(true)
class SamsungDrive : DriveProvider(false)

open class DriveProvider(private val google: Boolean) : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        ids.forEach { onAppWidgetOptionsChanged(context, manager, it, manager.getAppWidgetOptions(it)) }
    }

    override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) {
        val data = runCatching { JSONObject(cache(context).readText()) }.getOrDefault(JSONObject())
        fun render(w: Int, h: Int) = layout(context, data, w, h)
        if (Build.VERSION.SDK_INT >= 31) {
            val sizes = options.getParcelableArrayList<SizeF>(AppWidgetManager.OPTION_APPWIDGET_SIZES)
            if (!sizes.isNullOrEmpty()) {
                manager.updateAppWidget(id, RemoteViews(sizes.take(16).associateWith { render(it.width.toInt(), it.height.toInt()) }))
                return
            }
        }
        val minW = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 310)
        val maxH = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 160)
        manager.updateAppWidget(id, RemoteViews(render(options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, minW),
            options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, maxH)), render(minW, maxH)))
    }

    internal fun layout(context: Context, data: JSONObject, w: Int, h: Int): RemoteViews {
        val state = data.optString("state","login")
        val compact = w < 248 && h >= 115
        val actions = compact || h < 115 || state == "private"
        val res = when {
            compact -> if (google) R.layout.dw_pixel_compact else R.layout.dw_galaxy_compact
            actions -> if (google) R.layout.dw_pixel_bar else R.layout.dw_galaxy_bar
            google -> R.layout.dw_pixel
            else -> R.layout.dw_galaxy
        }
        val result = RemoteViews(context.packageName, res)
        fun tap(views: RemoteViews, view: Int, action: String, id: String = "") {
            val uri = Uri.Builder().scheme("skjolddrive").authority("widget")
                .appendQueryParameter("action", action).appendQueryParameter("scope", data.optString("scope"))
                .appendQueryParameter("id", id).build()
            val intent = Intent(Intent.ACTION_VIEW, uri).setClassName(context.packageName, context.packageName + ".MainActivity")
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            views.setOnClickPendingIntent(view, PendingIntent.getActivity(context, 0, intent,
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
        }
        tap(result, R.id.dw_root, "home")
        tap(result, R.id.dw_search, "search")
        if (google || actions) tap(result, R.id.dw_upload, "upload")
        if (actions) {
            tap(result, R.id.dw_scan, "scan")
            if (google || compact) tap(result, R.id.dw_add, "add")
            return result
        }
        result.removeAllViews(R.id.dw_list)
        val files = data.optJSONArray("files")
        val count = if (state == "ready" || state == "offline") files?.length() ?: 0 else 0
        val status = when {
            state == "login" -> "Logg inn i Drive"
            state == "loading" -> "Henter filer …"
            state == "offline" -> "Uten nett"
            count == 0 -> "Ingen nylige filer"
            else -> ""
        }
        result.setViewVisibility(R.id.dw_status, if (status.isEmpty()) View.GONE else View.VISIBLE)
        result.setTextViewText(R.id.dw_status, status)
        val available = h - 64 - if (status.isEmpty()) 0 else 24
        val line = if (google) 49 else 55
        val limit = (available / (line * context.resources.configuration.fontScale.coerceAtLeast(1f))).toInt().coerceIn(1, 5)
        for (index in 0 until minOf(count, limit)) {
            val file = files!!.getJSONObject(index)
            val row = RemoteViews(context.packageName, if (google) R.layout.dw_pixel_row else R.layout.dw_galaxy_row)
            row.setTextViewText(R.id.dw_name, file.getString("name"))
            row.setTextViewText(R.id.dw_detail, file.getString("detail"))
            if (available < 45) row.setViewVisibility(R.id.dw_detail, View.GONE)
            row.setImageViewResource(R.id.dw_icon, when (file.optString("kind")) {
                "sheet" -> R.drawable.dw_sheet
                "pdf" -> R.drawable.dw_pdf
                "photo" -> R.drawable.dw_photo
                "slides" -> R.drawable.dw_slides
                else -> R.drawable.dw_doc
            })
            tap(row, R.id.dw_entry, "open", file.getString("id"))
            result.addView(R.id.dw_list, row)
        }
        return result
    }
}
