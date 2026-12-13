package no.kristo.skjold.huske

import android.Manifest
import android.annotation.SuppressLint
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.ContextCompat
import com.google.android.gms.location.Geofence as GmsGeofence
import com.google.android.gms.location.GeofencingEvent
import com.google.android.gms.location.GeofencingRequest
import com.google.android.gms.location.LocationServices
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

/*
 * Stedsvarsler (kontrakten: «Steder og stedsvarsler»). Serveren sier hvilke oppgaver som har sted (GET /api/huske/geofences,
 * maks 20), appen lager geofencene med Geofencing API fra Google Play-tjenester. På treff meldes det til
 * POST /api/huske/geofences/hit {taskId, on, notify:true}, og appen viser varselet serveren sender (med Utsett og Ferdig).
 * Uten nett vises en kort tekst lokalt. Krever posisjon «Tillat alltid» (bakgrunn); uten det står stedsvarslene av.
 */
object Steder {
    fun harTilgang(ctx: Context): Boolean {
        val fin = ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
        val bak = Build.VERSION.SDK_INT < 29 || ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_BACKGROUND_LOCATION) == PackageManager.PERMISSION_GRANTED
        return fin && bak
    }

    fun harForgrunn(ctx: Context): Boolean = ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED

    private fun intent(ctx: Context): PendingIntent {
        val flagg = PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
        return PendingIntent.getBroadcast(ctx, 7301, Intent(ctx, StedMottaker::class.java).setPackage(ctx.packageName), flagg)
    }

    /** Henter geofencene fra serveren og registrerer dem på nytt (de gamle fjernes). */
    suspend fun oppdater(ctx: Context, api: HuskeApi) {
        if (!harTilgang(ctx)) return
        registrer(ctx, api.geofencer())
    }

    @SuppressLint("MissingPermission")
    fun registrer(ctx: Context, liste: List<Geofence>) {
        val klient = LocationServices.getGeofencingClient(ctx)
        val pi = intent(ctx)
        klient.removeGeofences(pi).addOnCompleteListener {
            if (liste.isEmpty() || !harTilgang(ctx)) return@addOnCompleteListener
            val fences = liste.take(20).map { g ->
                GmsGeofence.Builder()
                    .setRequestId("${g.taskId}|${g.on}|${g.label ?: ""}")
                    .setCircularRegion(g.lat, g.lon, g.radius.coerceIn(50, 5000).toFloat())
                    .setExpirationDuration(GmsGeofence.NEVER_EXPIRE)
                    .setTransitionTypes(if (g.on == "leave") GmsGeofence.GEOFENCE_TRANSITION_EXIT else GmsGeofence.GEOFENCE_TRANSITION_ENTER)
                    .build()
            }
            val req = GeofencingRequest.Builder()
                // Står du allerede på stedet, kommer varselet ikke med en gang (bare når du kommer eller drar).
                .setInitialTrigger(0)
                .addGeofences(fences)
                .build()
            runCatching { klient.addGeofences(req, pi) }
        }
    }

    fun fjernAlle(ctx: Context) { runCatching { LocationServices.getGeofencingClient(ctx).removeGeofences(intent(ctx)) } }
}

class StedMottaker : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val ev = GeofencingEvent.fromIntent(intent) ?: return
        if (ev.hasError()) return
        val ctx = context.applicationContext
        val okt = Konto.okt(ctx) ?: return
        val treff = ev.triggeringGeofences.orEmpty().map { it.requestId }
        if (treff.isEmpty()) return
        val ferdig = goAsync()
        CoroutineScope(SupervisorJob() + Dispatchers.IO).launch {
            try {
                val api = HuskeApi(okt)
                for (r in treff) {
                    val deler = r.split("|")
                    val taskId = deler.getOrNull(0)?.toLongOrNull() ?: continue
                    val on = deler.getOrNull(1) ?: "arrive"
                    val label = deler.getOrNull(2).orEmpty().ifBlank { "stedet" }
                    try {
                        val n = api.treff(taskId, on).optJSONObject("notification")
                        if (n != null) {
                            val utsett = n.optJSONArray("actions").objekter().find { it.optString("action") == "snooze" }?.str("title") ?: "Utsett"
                            Varsler.vis(ctx, taskId, n.optString("title"), n.optString("body"), n.str("tag") ?: "huske-$taskId", null, n.optJSONObject("snooze")?.str("default"), utsett)
                        }
                    } catch (e: Exception) {
                        // Uten nett: vis varselet med tittelen fra hurtiglageret.
                        val tittel = runCatching { Lager.oversikt(ctx, okt.konto)?.let { Oversikt.fra(org.json.JSONObject(it)).items[taskId]?.title } }.getOrNull() ?: "Påminnelse"
                        Varsler.vis(ctx, taskId, tittel, if (on == "leave") "Du drar fra $label" else "Du er ved $label", "huske-$taskId", null, null)
                    }
                }
            } finally {
                ferdig.finish()
            }
        }
    }
}
