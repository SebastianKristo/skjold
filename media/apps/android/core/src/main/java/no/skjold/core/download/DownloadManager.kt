package no.skjold.core.download

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.workDataOf
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.JsonArray
import no.skjold.core.SkjoldGraph
import no.skjold.core.api.SkjoldJson
import no.skjold.core.model.BaseItem
import no.skjold.core.model.DownloadJob
import no.skjold.core.model.DownloadRequest
import java.util.concurrent.TimeUnit

/**
 * Offline downloads: `POST /api/downloads` creates one job per movie/episode on the server;
 * each job is then handled by a [DownloadWorker] (poll until ready → download file, subtitles,
 * metadata and artwork with a progress notification).
 */
class DownloadManager(private val context: Context, private val graph: SkjoldGraph) {
    private val store get() = graph.downloads
    private val workManager get() = WorkManager.getInstance(context)

    /** @return number of jobs created (a show/season gives one per episode). */
    suspend fun download(item: BaseItem, quality: String, audioIndex: Int? = null, deleteWatched: Boolean? = null): Int {
        val element = graph.api.createDownload(DownloadRequest(item.id, quality, audioIndex, deleteWatched))
        val jobs: List<DownloadJob> = if (element is JsonArray) {
            SkjoldJson.decodeFromJsonElement(ListSerializer(DownloadJob.serializer()), element)
        } else {
            listOf(SkjoldJson.decodeFromJsonElement(DownloadJob.serializer(), element))
        }
        jobs.forEach { job ->
            store.upsert(
                OfflineItem(
                    itemId = job.item.id.ifBlank { job.itemId },
                    jobId = job.id,
                    quality = job.quality,
                    status = OfflineStatus.QUEUED,
                    item = job.item,
                    deleteWatched = job.deleteWatched ?: (deleteWatched ?: false),
                ),
            )
            enqueue(job.id, job.item.id.ifBlank { job.itemId })
        }
        return jobs.size
    }

    fun retry(itemId: String) {
        val offline = store.get(itemId) ?: return
        val jobId = offline.jobId ?: return
        store.update(itemId) { it.copy(status = OfflineStatus.QUEUED, error = null) }
        enqueue(jobId, itemId)
    }

    suspend fun delete(itemId: String) {
        val offline = store.get(itemId)
        workManager.cancelUniqueWork(workName(itemId))
        store.remove(itemId)
        offline?.jobId?.let { jobId -> runCatching { graph.api.deleteDownload(jobId) } }
    }

    /**
     * «Slett etter sett»: tittelen er sett ferdig. Den lokale kopien slettes hvis den er merket for det (serveren
     * rydder sin egen kopi). @return true når noe ble slettet.
     */
    suspend fun watchedToEnd(itemId: String): Boolean {
        val offline = store.get(itemId) ?: return false
        if (!offline.deleteWatched) return false
        delete(itemId)
        return true
    }

    private fun enqueue(jobId: String, itemId: String) {
        val request = OneTimeWorkRequestBuilder<DownloadWorker>()
            .setInputData(workDataOf(DownloadWorker.KEY_JOB_ID to jobId, DownloadWorker.KEY_ITEM_ID to itemId))
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
            .addTag(TAG)
            .build()
        workManager.enqueueUniqueWork(workName(itemId), ExistingWorkPolicy.REPLACE, request)
    }

    private fun workName(itemId: String) = "skjold-download-$itemId"

    companion object {
        const val TAG = "skjold-download"
    }
}
