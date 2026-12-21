package no.skjold.core.download

import android.content.Context
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer
import no.skjold.core.api.SkjoldJson
import no.skjold.core.model.ItemDetail
import no.skjold.core.model.ItemSummary
import java.io.File
import java.util.concurrent.CountDownLatch
import kotlin.concurrent.thread

object OfflineStatus {
    const val QUEUED = "queued"
    const val PREPARING = "preparing" // server is converting
    const val DOWNLOADING = "downloading"
    const val COMPLETED = "completed"
    const val FAILED = "failed"
}

@Serializable
data class OfflineSubtitle(
    val id: String,
    val language: String? = null,
    val title: String? = null,
    val forced: Boolean = false,
    val vttFile: String? = null,
    val srtFile: String? = null,
)

@Serializable
data class OfflineItem(
    val itemId: String,
    val jobId: String? = null,
    val quality: String = "original",
    val status: String = OfflineStatus.QUEUED,
    /** 0..1 – server conversion progress while preparing, file progress while downloading. */
    val progress: Double = 0.0,
    val bytesDownloaded: Long = 0,
    val totalBytes: Long? = null,
    val error: String? = null,
    val item: ItemSummary,
    val createdAt: Long = System.currentTimeMillis(),
    val videoFile: String? = null,
    val posterFile: String? = null,
    val thumbFile: String? = null,
    val itemJsonFile: String? = null,
    val subtitles: List<OfflineSubtitle> = emptyList(),
    /** Local resume position (seconds), also queued to the server. */
    val position: Double = 0.0,
    /** «Slett etter sett»: den lokale kopien slettes når tittelen er sett ferdig */
    val deleteWatched: Boolean = false,
) {
    val isCompleted: Boolean get() = status == OfflineStatus.COMPLETED && videoFile != null
    val isActive: Boolean get() = status == OfflineStatus.QUEUED || status == OfflineStatus.PREPARING || status == OfflineStatus.DOWNLOADING
}

/**
 * Local index of offline items (`<external files>/downloads/index.json`) with one directory
 * per item containing `video.mp4`, `item.json`, `poster.jpg`, `thumb.jpg` and subtitles.
 */
class DownloadStore(context: Context, val owner: no.skjold.core.OfflineOwner) {
    private val appContext = context.applicationContext

    // Mappen og index.json leses i bakgrunnen når appen starter, ikke på hovedtråden. [items] starter tom og fylles
    // når indeksen er lest; alt som slår opp eller endrer en nedlasting venter på lesingen først (se [awaitLoaded]),
    // så ingen svar blir feil og ingen lagring overskriver indeksen med en halvtom liste.
    val root: File by lazy {
        val parent = appContext.getExternalFilesDir("downloads") ?: File(appContext.filesDir, "downloads")
        File(parent, "konto-${owner.key}").apply { mkdirs() }
    }
    private val indexFile by lazy { File(root, "index.json") }
    private val serializer = ListSerializer(OfflineItem.serializer())
    private val lock = Any()
    private val loaded = CountDownLatch(1)

    private val _items = MutableStateFlow<List<OfflineItem>>(emptyList())
    val items: StateFlow<List<OfflineItem>> = _items.asStateFlow()

    init {
        thread(name = "skjold-nedlastinger", isDaemon = true) {
            try {
                val list = load()
                synchronized(lock) { _items.value = list }
            } finally {
                loaded.countDown()
            }
        }
    }

    /** Venter til indeksen er lest (vanligvis ferdig lenge før noen spør; høyst noen millisekunder ved kald start). */
    private fun awaitLoaded() {
        if (loaded.count > 0L) loaded.await()
    }

    fun dirFor(itemId: String): File = File(root, "media-" + itemId.replace(Regex("[^A-Za-z0-9_.-]"), "_")).apply { mkdirs() }

    fun get(itemId: String): OfflineItem? {
        awaitLoaded()
        return _items.value.firstOrNull { it.itemId == itemId }
    }

    fun completed(itemId: String): OfflineItem? = get(itemId)?.takeIf { it.isCompleted && File(it.videoFile!!).exists() }

    fun upsert(item: OfflineItem) = mutate(persist = true) { list ->
        list.filterNot { it.itemId == item.itemId } + item
    }

    /** Updates an item. [persist] = false for frequent progress ticks (kept in memory only). */
    fun update(itemId: String, persist: Boolean = true, transform: (OfflineItem) -> OfflineItem) = mutate(persist) { list ->
        list.map { if (it.itemId == itemId) transform(it) else it }
    }

    fun remove(itemId: String) {
        mutate(persist = true) { list -> list.filterNot { it.itemId == itemId } }
        File(root, "media-" + itemId.replace(Regex("[^A-Za-z0-9_.-]"), "_")).deleteRecursively()
    }

    fun readDetail(itemId: String): ItemDetail? {
        val path = get(itemId)?.itemJsonFile ?: return null
        return runCatching { SkjoldJson.decodeFromString(ItemDetail.serializer(), File(path).readText()) }.getOrNull()
    }

    fun usedBytes(): Long = root.walkTopDown().filter { it.isFile }.sumOf { it.length() }

    private fun mutate(persist: Boolean, block: (List<OfflineItem>) -> List<OfflineItem>) {
        awaitLoaded()
        synchronized(lock) {
            val next = block(_items.value)
            _items.value = next
            if (persist) save(next)
        }
    }

    private fun load(): List<OfflineItem> = runCatching {
        if (!indexFile.exists()) emptyList()
        else SkjoldJson.decodeFromString(serializer, indexFile.readText()).map {
            // A process death interrupts work; WorkManager resumes it, but show it as queued until then.
            if (it.status == OfflineStatus.DOWNLOADING || it.status == OfflineStatus.PREPARING) it.copy(status = OfflineStatus.QUEUED) else it
        }
    }.getOrDefault(emptyList())

    private fun save(list: List<OfflineItem>) {
        runCatching {
            val tmp = File(root, "index.json.tmp")
            tmp.writeText(SkjoldJson.encodeToString(serializer, list))
            tmp.renameTo(indexFile)
        }
    }
}
