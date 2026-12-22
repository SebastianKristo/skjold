package no.skjold.app

import android.app.PendingIntent
import android.appwidget.*
import android.content.*
import android.graphics.*
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.util.SizeF
import android.util.TypedValue
import android.view.View
import android.widget.RemoteViews
import coil3.SingletonImageLoader
import coil3.request.*
import coil3.toBitmap
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.*
import no.skjold.core.Skjold
import no.skjold.core.model.*
import no.skjold.core.repo.ItemsQuery
import no.skjold.core.session.Session
import org.json.*
import java.time.*
import java.time.format.DateTimeFormatter
import java.util.UUID
import kotlin.math.*

enum class Feed(val label: String) {
    RESUME("Fortsett å se"), NEXT("Neste episode"), FAVORITES("Mine favoritter"), CALENDAR("Kommer snart")
}

class PixelResume : MediaProvider(Feed.RESUME)
class PixelNext : MediaProvider(Feed.NEXT)
class PixelFavorites : MediaProvider(Feed.FAVORITES)
class PixelCalendar : MediaProvider(Feed.CALENDAR)
class GalaxyResume : MediaProvider(Feed.RESUME, true)
class GalaxyNext : MediaProvider(Feed.NEXT, true)
class GalaxyFavorites : MediaProvider(Feed.FAVORITES, true)
class GalaxyCalendar : MediaProvider(Feed.CALENDAR, true)

open class MediaProvider(val feed: Feed, val galaxy: Boolean = false) : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        val pending = goAsync()
        Skjold.graph.appScope.launch {
            try { withTimeoutOrNull(8000) { WidgetStore.refresh(true) } } finally { pending.finish() }
        }
    }
    override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) {
        WidgetStore.draw(context, this, id, manager)
    }
    override fun onDeleted(context: Context, ids: IntArray) = WidgetStore.schedule()
}

internal fun Session.widgetOwner(): String? {
    if (!isLoggedIn || user == null) return null
    val raw = "${serverId ?: enteredUrl ?: serverUrl}|${user?.id}|$token"
    return java.security.MessageDigest.getInstance("SHA-256").digest(raw.toByteArray()).joinToString("") { "%02x".format(it) }
}

object WidgetStore {
    private val providers = listOf(PixelResume(), PixelNext(), PixelFavorites(), PixelCalendar(),
        GalaxyResume(), GalaxyNext(), GalaxyFavorites(), GalaxyCalendar())
    private val graph get() = Skjold.graph
    private val file get() = graph.context.noBackupFilesDir.resolve("widgets.json")
    private val lock = kotlinx.coroutines.sync.Mutex()
    private var job: Job? = null
    val calendarDay = MutableStateFlow<LocalDate?>(null)
    val pending = MutableStateFlow<String?>(null)

    fun accept(intent: Intent?) {
        val uri = intent?.data ?: return
        if (uri.scheme == "skjold-widget") pending.value = uri.lastPathSegment
    }

    fun target(key: String): JSONObject? {
        val owner = graph.session.current.widgetOwner() ?: return null
        return read(owner)?.optJSONObject(key)
    }

    private fun read(owner: String): JSONObject? = runCatching {
        JSONObject(file.readText()).takeIf { it.optString("owner") == owner }
    }.getOrNull()

    fun start() {
        graph.appScope.launch {
            graph.session.state.map { it.widgetOwner() }.distinctUntilChanged().collect { owner ->
                if (owner == null || read(owner) == null) {
                    file.delete()
                    each { p, id, m -> draw(graph.context, p, id, m) }
                }
                schedule()
            }
        }
    }

    @Synchronized fun schedule() {
        job?.cancel()
        job = graph.appScope.launch { delay(450); refresh(false) }
    }

    private fun each(block: (MediaProvider, Int, AppWidgetManager) -> Unit) {
        val c = graph.context
        val m = AppWidgetManager.getInstance(c)
        providers.forEach { p ->
            m.getAppWidgetIds(ComponentName(c, p.javaClass)).forEach { block(p, it, m) }
        }
    }

    suspend fun refresh(force: Boolean) {
        lock.lock()
        try {
            val feeds = mutableSetOf<Feed>()
            each { p, id, manager ->
                feeds.add(p.feed)
                if (manager.getAppWidgetOptions(id).getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT) >= 244 &&
                    p.feed in listOf(Feed.RESUME, Feed.NEXT)) feeds.add(Feed.CALENDAR)
                if (force) draw(graph.context, p, id, manager)
            }
            if (feeds.isEmpty()) { file.delete(); return }
            val owner = graph.session.current.widgetOwner() ?: return
            val old = read(owner)
            if (!force && old != null && System.currentTimeMillis() - old.optLong("updated") in 0..15000) return
            val result = JSONObject().put("owner", owner).put("updated", System.currentTimeMillis())
            suspend fun store(feed: Feed, items: List<Pair<ItemSummary, Long>>) {
                val keys = JSONArray()
                for ((item, time) in items.take(8)) {
                    val id = item.id
                    val key = old?.optJSONArray(feed.name)?.let { list ->
                        (0 until list.length()).map { list.getString(it) }.firstOrNull {
                            val prev = old.optJSONObject(it)
                            prev?.optString("id") == id && prev.optLong("time") == time && prev.optString("title") == (item.showTitle ?: item.title)
                        }
                    } ?: UUID.randomUUID().toString()
                    val meta = item.episodeNumber?.let { "S${item.seasonNumber ?: 1} E$it" } ?: item.year?.toString().orEmpty()
                    val row = JSONObject().put("id", id).put("feed", feed.name).put("time", time)
                        .put("title", item.showTitle ?: item.title).put("meta", meta)
                        .put("progress", item.userData.progress).put("position", item.userData.position)
                    if (feed == Feed.RESUME) item.runtime?.let {
                        row.put("left", ceil((it - item.userData.position) / 60).toInt().coerceAtLeast(1))
                    }
                    if (time == 0L && keys.length() < 4) {
                        val url = graph.urls.image(item.posterUrl ?: item.thumbUrl, 180)
                        val prior = old?.optJSONObject(key)?.optString("art")
                        if (!prior.isNullOrBlank()) row.put("art", prior)
                        else if (url != null) {
                            val c = graph.context
                            val req = ImageRequest.Builder(c).data(url).size(180,240).allowHardware(false).build()
                            val image = (SingletonImageLoader.get(c).execute(req) as? SuccessResult)?.image
                            image?.let {
                                val out = java.io.ByteArrayOutputStream()
                                it.toBitmap().compress(Bitmap.CompressFormat.JPEG, 82, out)
                                row.put("art", android.util.Base64.encodeToString(out.toByteArray(), 2))
                            }
                        }
                    }
                    result.put(key, row)
                    keys.put(key)
                }
                result.put(feed.name, keys)
            }
            try {
                if (Feed.RESUME in feeds || Feed.NEXT in feeds) {
                    val home = graph.repo.home()
                    if (Feed.RESUME in feeds) store(Feed.RESUME, home.continueWatching.map { it to 0L })
                    if (Feed.NEXT in feeds) store(Feed.NEXT, home.nextUp.map { it to 0L })
                }
                if (Feed.FAVORITES in feeds) store(Feed.FAVORITES, graph.repo.items(ItemsQuery(favorite = true, limit = 8)).items.map { it to 0L })
                if (Feed.CALENDAR in feeds) {
                    val today = LocalDate.now()
                    val days = graph.repo.calendar(today.toString(), today.plusDays(14).toString(), CalendarScope.MINE)
                    val dateOnly = mutableSetOf<Long>()
                    val entries = days.days.flatMap { it.items }.mapNotNull { e ->
                        val start = e.airMillis ?: return@mapNotNull null
                        val time = if (e.hasAirTime) start else Instant.ofEpochMilli(start)
                            .atZone(ZoneId.systemDefault()).toLocalDate().plusDays(1)
                            .atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli() - 1
                        if (!e.hasAirTime) dateOnly.add(time)
                        if (time <= System.currentTimeMillis()) return@mapNotNull null
                        ItemSummary(id = e.openItemId.orEmpty(), title = e.title, showTitle = e.showTitle,
                            episodeNumber = e.episodeNumber, seasonNumber = e.seasonNumber) to time
                    }
                    store(Feed.CALENDAR, entries.sortedBy { it.second })
                    val keys = result.getJSONArray(Feed.CALENDAR.name)
                    for (i in 0 until keys.length()) {
                        val row = result.getJSONObject(keys.getString(i))
                        if (row.getLong("time") in dateOnly) row.put("dateOnly",true)
                    }
                }
            } catch (e: CancellationException) { throw e }
            catch (_: Exception) {
                result.put("offline", true)
                old?.keys()?.forEach { if (!result.has(it)) result.put(it, old.get(it)) }
            }
            if (owner != graph.session.current.widgetOwner()) return
            val temp = file.resolveSibling("widgets.tmp")
            temp.writeText(result.toString())
            if (owner == graph.session.current.widgetOwner()) temp.renameTo(file)
            each { p, id, m -> draw(graph.context, p, id, m) }
        } finally { lock.unlock() }
    }

    fun draw(c: Context, provider: MediaProvider, id: Int, m: AppWidgetManager) {
        val opts = m.getAppWidgetOptions(id)
        val owner = graph.session.current.widgetOwner()
        val data = owner?.let { read(it) } ?: JSONObject().put("signedOut", owner == null)
        fun layout(w: Int, h: Int) = WidgetLayout.render(c, provider, data, w, h)
        if (Build.VERSION.SDK_INT >= 31) {
            val sizes = opts.getParcelableArrayList<SizeF>(AppWidgetManager.OPTION_APPWIDGET_SIZES)
            if (!sizes.isNullOrEmpty()) {
                m.updateAppWidget(id, RemoteViews(sizes.distinct().take(4).associateWith { layout(it.width.toInt(), it.height.toInt()) }))
                return
            }
        }
        val w = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 300)
        val h = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 160)
        m.updateAppWidget(id, RemoteViews(layout(opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, w),
            opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, h)), layout(w,h)))
    }
}
