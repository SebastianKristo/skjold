package no.kristo.skjold.huske

import android.Manifest
import android.annotation.SuppressLint
import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import androidx.compose.ui.graphics.toArgb
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import no.kristo.felles.nett.HttpFeil
import no.kristo.skjold.huske.ui.designsystem.HuskeTokens
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant
import java.util.concurrent.TimeUnit

/*
 * Påminnelsene på telefonen (kontrakten: «Påminnelsene», «Varselet», «/plan»):
 *  - Køen GET /api/notify/pending?since=<id> (kategori huske) hentes av HuskeArbeider hvert 15. minutt og når appen åpnes,
 *    og med en gang når sanntid sier «notify».
 *  - Lokale varsler fra GET /api/huske/plan planlegges med AlarmManager, så påminnelsen kommer også når nettet er borte.
 *    Planen hentes på nytt hver gang (gamle alarmer fjernes). Samme tag som serveren bruker («huske-42») er varsel-id-en, og et
 *    varsel som allerede er vist (fra køen eller lokalt), vises ikke en gang til.
 *  - Varselet har handlingene «Utsett» (brukerens standardvalg, /snooze) og «Ferdig» (/complete). Uten nett legges de i køen.
 */
object Varsler {
    const val KANAL = "huske"
    private const val PREFS = "huske_varsler"

    fun lagKanal(ctx: Context) {
        if (Build.VERSION.SDK_INT < 26) return
        val nm = ctx.getSystemService(NotificationManager::class.java) ?: return
        nm.createNotificationChannel(NotificationChannel(KANAL, "Påminnelser", NotificationManager.IMPORTANCE_HIGH).apply {
            description = "Påminnelsene fra Skjold Huske, med Utsett og Ferdig"
        })
    }

    fun kanVise(ctx: Context): Boolean = Build.VERSION.SDK_INT < 33 ||
        ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED

    private fun p(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    /** Tagger som er vist de siste 12 timene (tag → tidspunkt), så samme påminnelse ikke kommer to ganger. */
    private fun vist(ctx: Context): JSONObject = runCatching { JSONObject(p(ctx).getString("vist", "{}") ?: "{}") }.getOrDefault(JSONObject())

    @Synchronized
    fun erVist(ctx: Context, tag: String, at: String?): Boolean {
        val v = vist(ctx).optJSONObject(tag) ?: return false
        return at == null || v.optString("a") == at
    }

    @Synchronized
    private fun merkVist(ctx: Context, tag: String, at: String?) {
        val v = vist(ctx)
        val grense = System.currentTimeMillis() - 12 * 3600_000L
        val ut = JSONObject()
        for (k in v.keys()) { val t = v.optJSONObject(k)?.optLong("t") ?: 0L; if (t > grense) ut.put(k, v.get(k)) }
        p(ctx).edit().putString("vist", ut.put(tag, JSONObject().put("a", at ?: "").put("t", System.currentTimeMillis())).toString()).apply()
    }

    /** Viser påminnelsen med Utsett og Ferdig. [tag] erstatter et eldre varsel for samme oppgave. */
    @SuppressLint("MissingPermission") // kanVise() sjekker tillatelsen først
    fun vis(ctx: Context, taskId: Long, title: String, body: String, tag: String, at: String?, snoozeDefault: String?, utsettTekst: String = "Utsett") {
        if (!kanVise(ctx)) return
        lagKanal(ctx)
        merkVist(ctx, tag, at)
        val id = tag.hashCode()
        val open = Intent(Intent.ACTION_VIEW, Uri.parse("huske://oppgave/$taskId"), ctx, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        val imm = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        fun handling(a: String) = PendingIntent.getBroadcast(ctx, (tag + a).hashCode(),
            Intent(ctx, HandlingMottaker::class.java).setAction("no.kristo.skjold.huske.$a")
                .putExtra("taskId", taskId).putExtra("tag", tag).putExtra("preset", snoozeDefault), imm)
        val n = NotificationCompat.Builder(ctx, KANAL)
            .setSmallIcon(R.drawable.ic_huske_varsel)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setColor(HuskeTokens.Felles.now.toArgb())
            .setAutoCancel(true)
            .setContentIntent(PendingIntent.getActivity(ctx, id, open, imm))
            .addAction(0, utsettTekst, handling("utsett"))
            .addAction(0, "Ferdig", handling("ferdig"))
            .build()
        runCatching { NotificationManagerCompat.from(ctx).notify(tag, 1, n) }
    }

    fun fjern(ctx: Context, tag: String) { runCatching { NotificationManagerCompat.from(ctx).cancel(tag, 1) } }

    /* ---------------- Køen fra serveren ---------------- */

    /** Henter nye varsler fra køen og viser Huske-varslene. */
    suspend fun hentVentende(ctx: Context, api: HuskeApi) {
        val pp = p(ctx)
        val nokkel = "since_" + api.okt.konto
        val since = pp.getLong(nokkel, -1L)
        val o = api.ventende(maxOf(0L, since))
        val items = o.optJSONArray("items").objekter()
        val cursor = o.optLong("cursor", since)
        // Første gang: bare merk hvor køen står (gamle varsler vises ikke).
        if (since >= 0) for (x in items) {
            val data = x.optJSONObject("data") ?: JSONObject()
            if (x.optString("category") != "huske" && !data.optString("kind").startsWith("huske")) continue
            val taskId = data.optLong("taskId", 0L)
            val tag = x.str("tag") ?: "huske-$taskId"
            val at = data.str("at")
            Planlegger.avbryt(ctx, tag)
            if (erVist(ctx, tag, at)) continue
            val def = data.optJSONObject("snooze")?.str("default")
            val utsett = data.optJSONArray("actions").objekter().find { it.optString("action") == "snooze" }?.str("title") ?: "Utsett"
            if (taskId > 0) vis(ctx, taskId, x.optString("title"), x.optString("body"), tag, at, def, utsett)
        }
        pp.edit().putLong(nokkel, maxOf(cursor, 0L)).apply()
    }
}

/** «Utsett» og «Ferdig» fra varselet. Uten nett: legges i køen og sendes når nettet er tilbake. */
class HandlingMottaker : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val ctx = context.applicationContext
        val id = intent.getLongExtra("taskId", 0L)
        val tag = intent.getStringExtra("tag") ?: "huske-$id"
        val preset = intent.getStringExtra("preset")
        val utsett = intent.action?.endsWith("utsett") == true
        Varsler.fjern(ctx, tag)
        val okt = Konto.okt(ctx) ?: return
        val ferdig = goAsync()
        CoroutineScope(SupervisorJob() + Dispatchers.IO).launch {
            try {
                val api = HuskeApi(okt)
                if (utsett) api.utsett(id, preset) else api.ferdig(id)
                Synk.snart(ctx)
            } catch (e: HttpFeil) {
                if (e.status == 0) Lager.leggIKo(ctx, okt.konto, JSONObject().put("type", if (utsett) "utsett" else "ferdig").put("id", id).putOpt("preset", preset))
            } catch (_: Exception) {
            } finally {
                ferdig.finish()
            }
        }
    }
}

/** Lokale påminnelser fra /plan (AlarmManager), så de kommer også uten nett. */
object Planlegger {
    private const val PREFS = "huske_plan"
    private fun p(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    private fun intent(ctx: Context, tag: String) = Intent(ctx, PaminnelseMottaker::class.java).setAction("no.kristo.skjold.huske.PAMINNELSE").setData(Uri.parse("huske://alarm/" + Uri.encode(tag)))

    /** Lagrer planen og planlegger alarmene på nytt (de gamle fjernes). */
    @SuppressLint("ScheduleExactAlarm") // canScheduleExactAlarms() sjekkes under; ellers en alarm som kan komme litt senere
    fun planlegg(ctx: Context, items: List<Planlagt>) {
        val am = ctx.getSystemService(AlarmManager::class.java) ?: return
        val gamle = p(ctx).getStringSet("tagger", emptySet()) ?: emptySet()
        for (t in gamle) avbryt(ctx, t)
        val naa = System.currentTimeMillis()
        val lagret = JSONArray()
        val tagger = mutableSetOf<String>()
        for (x in items) {
            val ms = runCatching { Instant.parse(x.at).toEpochMilli() }.getOrNull() ?: continue
            if (ms <= naa) continue
            val pi = PendingIntent.getBroadcast(ctx, x.tag.hashCode(), intent(ctx, x.tag)
                .putExtra("taskId", x.taskId).putExtra("title", x.title).putExtra("body", x.body).putExtra("tag", x.tag).putExtra("at", x.at)
                .putExtra("preset", x.snoozeDefault), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
            val eksakt = Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms()
            runCatching {
                if (eksakt) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, ms, pi) else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, ms, pi)
            }
            tagger += x.tag
            lagret.put(JSONObject().put("taskId", x.taskId).put("at", x.at).put("title", x.title).put("body", x.body).put("tag", x.tag).putOpt("preset", x.snoozeDefault))
        }
        p(ctx).edit().putStringSet("tagger", tagger).putString("plan", lagret.toString()).apply()
    }

    fun avbryt(ctx: Context, tag: String) {
        val am = ctx.getSystemService(AlarmManager::class.java) ?: return
        val pi = PendingIntent.getBroadcast(ctx, tag.hashCode(), intent(ctx, tag), PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE)
        if (pi != null) { am.cancel(pi); pi.cancel() }
    }

    /** Etter omstart: planlegg den lagrede planen på nytt. */
    fun gjenopprett(ctx: Context) {
        val a = runCatching { JSONArray(p(ctx).getString("plan", "[]")) }.getOrDefault(JSONArray())
        planlegg(ctx, a.objekter().map { Planlagt(it.optLong("taskId"), it.optString("at"), it.optString("title"), it.optString("body"), it.optString("tag"), null, it.str("preset")) })
    }

    fun tom(ctx: Context) { planlegg(ctx, emptyList()) }
}

class PaminnelseMottaker : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val tag = intent.getStringExtra("tag") ?: return
        val at = intent.getStringExtra("at")
        if (Varsler.erVist(context, tag, at)) return
        Varsler.vis(context, intent.getLongExtra("taskId", 0L), intent.getStringExtra("title") ?: "Påminnelse", intent.getStringExtra("body") ?: "", tag, at, intent.getStringExtra("preset"))
    }
}

/** Etter omstart og oppdatering: alarmene og geofencene settes opp på nytt. */
class OppstartMottaker : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        Planlegger.gjenopprett(context)
        Synk.planlegg(context)
        Synk.snart(context)
    }
}

/** Sender køen, henter varslene, planen og geofencene. Går hvert 15. minutt og når appen ber om det. */
object Synk {
    private const val PERIODISK = "huske-synk"
    private const val NAA = "huske-synk-naa"

    fun planlegg(ctx: Context) {
        val c = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()
        runCatching {
            WorkManager.getInstance(ctx).enqueueUniquePeriodicWork(PERIODISK, ExistingPeriodicWorkPolicy.KEEP,
                PeriodicWorkRequestBuilder<HuskeArbeider>(15, TimeUnit.MINUTES).setConstraints(c).build())
        }
    }

    /** Én kjøring så snart det er nett. */
    fun snart(ctx: Context) {
        val c = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()
        runCatching { WorkManager.getInstance(ctx).enqueueUniqueWork(NAA, ExistingWorkPolicy.REPLACE, OneTimeWorkRequestBuilder<HuskeArbeider>().setConstraints(c).build()) }
    }

    fun stopp(ctx: Context) {
        runCatching { WorkManager.getInstance(ctx).cancelUniqueWork(PERIODISK); WorkManager.getInstance(ctx).cancelUniqueWork(NAA) }
    }

    /** Sender det som ble gjort uten nett, i samme rekkefølge. Stopper ved nettfeil (resten venter). */
    suspend fun sendKo(ctx: Context, api: HuskeApi): Int {
        var sendt = 0
        while (true) {
            val x = Lager.ko(ctx, api.okt.konto).firstOrNull() ?: break
            try {
                when (x.optString("type")) {
                    "add" -> api.add(x.optString("text"), x.str("list"), x.str("view"), null)
                    "ferdig" -> api.ferdig(x.optLong("id"))
                    "utsett" -> api.utsett(x.optLong("id"), x.str("preset"))
                }
                sendt++
            } catch (e: HttpFeil) {
                if (e.status == 0) break // fortsatt uten nett
                // Serveren sa nei (slettet oppgave, ugyldig tekst): hopp over, ellers stopper køen for alltid.
            }
            Lager.fjernForste(ctx, api.okt.konto)
        }
        return sendt
    }

    suspend fun alt(ctx: Context) {
        val okt = Konto.okt(ctx) ?: return
        val api = HuskeApi(okt)
        runCatching { sendKo(ctx, api) }
        runCatching { Varsler.hentVentende(ctx, api) }
        runCatching { Planlegger.planlegg(ctx, api.plan(7)) }
        runCatching { Steder.oppdater(ctx, api) }
        runCatching { Lager.lagreOversikt(ctx, okt.konto, api.oversiktRaa()) }
        runCatching { Widget.oppdater(ctx) }
    }
}

class HuskeArbeider(ctx: Context, params: WorkerParameters) : CoroutineWorker(ctx, params) {
    override suspend fun doWork(): Result {
        Synk.alt(applicationContext)
        return Result.success()
    }
}
