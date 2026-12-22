package no.skjold.app

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.*
import android.net.Uri
import android.util.TypedValue
import android.view.View
import android.widget.RemoteViews
import org.json.JSONObject
import java.time.*
import java.time.format.DateTimeFormatter
import kotlin.math.*

internal object WidgetLayout {
    private fun poster(bytes: ByteArray, width: Int, height: Int, radius: Float): Bitmap? {
        val image = BitmapFactory.decodeByteArray(bytes, 0, bytes.size) ?: return null
        val result = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        val scale = max(width.toFloat()/image.width, height.toFloat()/image.height)
        val brush = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
        brush.shader = BitmapShader(image, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP).apply {
            setLocalMatrix(Matrix().apply {
                setScale(scale,scale)
                postTranslate((width-image.width*scale)/2,(height-image.height*scale)/2)
            })
        }
        Canvas(result).drawRoundRect(0f,0f,width.toFloat(),height.toFloat(),radius,radius,brush)
        return result
    }

    fun render(c: Context, provider: MediaProvider, data: JSONObject, w: Int, h: Int): RemoteViews {
        val root = RemoteViews(c.packageName, R.layout.media_widget)
        val galaxy = provider.galaxy
        val feed = provider.feed
        val scale = c.resources.configuration.fontScale.coerceAtLeast(1f)
        fun px(dp: Int) = (dp * c.resources.displayMetrics.density).roundToInt()
        fun click(key: String): PendingIntent {
            val intent = Intent(c, MainActivity::class.java).apply {
                setData(Uri.parse("skjold-widget://open/$key"))
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            }
            return PendingIntent.getActivity(c, 0, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        }
        fun entries(f: Feed): List<String> {
            val keys = data.optJSONArray(f.name) ?: return emptyList()
            return (0 until keys.length()).map { keys.getString(it) }.filter {
                val time = data.getJSONObject(it).optLong("time")
                time == 0L || time > System.currentTimeMillis()
            }
        }
        val main = entries(feed)
        val slim = h < 110 * scale
        val compact = w < 245 * scale
        val pad = px(if (slim) 5 else if (compact) 12 else if (galaxy) 19 else 15)
        root.setViewPadding(R.id.widget_root,pad,pad,pad,pad)
        root.setInt(R.id.widget_root, "setBackgroundResource", if (galaxy) R.drawable.widget_galaxy else R.drawable.widget_pixel)
        root.removeAllViews(R.id.widget_rows)
        root.removeAllViews(R.id.widget_side)
        root.setViewVisibility(R.id.widget_small_art, View.GONE)
        root.setViewVisibility(R.id.widget_side, View.GONE)
        root.setOnClickPendingIntent(R.id.widget_root,click(main.firstOrNull() ?: "home"))
        val offline = data.optBoolean("offline")
        val heading = when {
            data.optBoolean("signedOut") -> "Logg inn i Skjold Media"
            main.isEmpty() && offline -> "Frakoblet"
            main.isEmpty() -> "Ingen titler nå"
            offline -> "Lagret · " + feed.label
            else -> feed.label
        }
        root.setTextViewText(R.id.widget_heading,heading)
        root.setViewVisibility(R.id.widget_heading, if (main.isNotEmpty() && (slim || compact && h < 150)) View.GONE else View.VISIBLE)
        val playable = feed == Feed.RESUME || feed == Feed.NEXT
        val extra = if (playable && h >= 244) entries(Feed.CALENDAR) else emptyList()
        val capacity = if (slim || compact) 1 else ((h - 60) / (68 * scale)).toInt().coerceIn(1, 6)
        val wide = w >= 560 && extra.isNotEmpty() && capacity > 1
        val shown = when {
            wide -> main.take(2) + extra.take(capacity.coerceAtMost(4))
            extra.isEmpty() -> main.take(capacity)
            else -> (main.take(1) + extra).take(capacity)
        }
        if (wide) root.setViewVisibility(R.id.widget_side, View.VISIBLE)
        var container = R.id.widget_rows
        if (main.isEmpty()) return root
        for (key in shown) {
            if (key == extra.firstOrNull()) {
                if (wide) container = R.id.widget_side
                root.addView(container, RemoteViews(c.packageName, R.layout.widget_upcoming))
            }
            val item = data.getJSONObject(key)
            val row = RemoteViews(c.packageName, R.layout.widget_row)
            val time = item.optLong("time")
            val date = if (time > 0) Instant.ofEpochMilli(time).atZone(ZoneId.systemDefault())
                .format(DateTimeFormatter.ofPattern(if (item.optBoolean("dateOnly")) "EEE d. MMM" else "EEE d. MMM HH:mm")) else ""
            val details = listOf(date, item.optString("meta"), if (item.has("left")) "${item.getInt("left")} min igjen" else "")
            val single = shown.size == 1 || (wide && main.size == 1 && time == 0L)
            val gap = px(if (slim) 0 else if (single) 10 else 6)
            row.setViewPadding(R.id.widget_row,0,gap,0,if (single) 0 else gap)
            row.setTextViewText(R.id.widget_title,item.optString("title"))
            row.setTextViewTextSize(R.id.widget_title,TypedValue.COMPLEX_UNIT_SP, if (single && !compact && !slim) 18f else 15f)
            row.setInt(R.id.widget_title,"setMaxLines",if (single && h >= 146) 2 else 1)
            row.setTextViewText(R.id.widget_detail,details.filter { it.isNotBlank() }.joinToString(" · "))
            val showArt = !compact && item.has("art")
            row.setViewVisibility(R.id.widget_art, if (showArt) View.VISIBLE else View.GONE)
            if (compact && h >= 156 * scale && item.has("art")) {
                root.setViewVisibility(R.id.widget_heading, View.GONE)
                root.setViewVisibility(R.id.widget_small_art, View.VISIBLE)
                root.setImageViewBitmap(R.id.widget_small_art, poster(android.util.Base64.decode(item.getString("art"),2),
                    px(51),px(62),px(11).toFloat()))
            }
            if (showArt) {
                val height = px(if (slim) 40 else if (!single) 52 else (h - 75).coerceIn(44,108))
                row.setImageViewBitmap(R.id.widget_art, poster(android.util.Base64.decode(item.getString("art"),2),
                    (height * 0.77).toInt(),height,px(if (galaxy) 10 else 17).toFloat()))
            }
            val play = !galaxy && playable && time == 0L && !compact && w >= 288
            row.setViewVisibility(R.id.widget_play, if (play) View.VISIBLE else View.GONE)
            val progress = item.optDouble("progress",0.0).coerceIn(0.0,1.0)
            val showProgress = progress > 0 && h >= 78
            row.setViewVisibility(R.id.widget_progress, if (showProgress) View.VISIBLE else View.GONE)
            if (showProgress) {
                val bar = Bitmap.createBitmap(320,10,Bitmap.Config.ARGB_8888)
                val paint = Paint(Paint.ANTI_ALIAS_FLAG)
                val canvas = Canvas(bar)
                paint.color = 0x55777777
                canvas.drawRoundRect(0f,0f,320f,10f,5f,5f,paint)
                paint.color = if (galaxy) 0xFFF4B13F.toInt() else c.getColor(R.color.widget_accent)
                canvas.drawRoundRect(0f,0f,(320*progress).toFloat(),10f,5f,5f,paint)
                row.setImageViewBitmap(R.id.widget_progress,bar)
            }
            row.setOnClickPendingIntent(R.id.widget_row,click(key))
            root.addView(container,row)
        }
        return root
    }
}
