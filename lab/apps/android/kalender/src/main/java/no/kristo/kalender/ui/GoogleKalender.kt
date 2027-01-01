package no.kristo.kalender.ui

import android.app.Application
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.launch
import no.kristo.kalender.Hap
import no.kristo.kalender.KalApiException
import no.kristo.kalender.KalAuth
import no.kristo.kalender.KalVm
import no.kristo.kalender.LocalK
import no.kristo.kalender.hexIn
import no.kristo.kalender.str
import no.kristo.kalender.SkjoldGoogle
import no.kristo.kalender.skjoldDomene
import no.kristo.kalender.SkjoldPlassholder
import org.json.JSONArray
import org.json.JSONObject

/*
 * Prompt 36: Google Kalender i «+ Legg til kalender → Konto» (og Innstillinger → Kontoer og synk, som åpner samme fane).
 * GET /api/kalender/calendars/google → {connected, configured, email, main, calendars:[{id, googleId, name, primary, color,
 * writable, access, main, shown, appId}]}. PUT {main?, show?:[googleId…]} → samme (400 ikke skrivbar, 409 uten kobling).
 * Koblet til: e-posten, «Hovedkalender» (radioliste med skrivbare kalendere, primary først) og «Vis også» (brytere for de
 * andre, fargeprikk, «Bare lesing»). Ikke koblet: «Koble til Google» åpner Homelab-appen eller innloggingen i nettleseren.
 * Google Kalender fra Skjold-kontoen (skjoldKonto i GET): «Bruk Google Kalender fra Skjold-kontoen» → POST
 * /api/birthdays/google/skjold-konto {return} → {ok} (koblet med en gang) eller {consent, url} til samtykkesiden i Skjold Cloud,
 * som åpnes i nettleseren slik den vanlige innloggingen gjør («Oppdater» henter statusen etterpå).
 */

data class KGCal36(
    val id: String, val googleId: String, val name: String, val primary: Boolean, val color: Long?,
    val writable: Boolean, val access: String, val main: Boolean, val shown: Boolean, val appId: String?,
)

data class KGoogle36(
    val connected: Boolean = false, val configured: Boolean = false, val email: String? = null,
    val cals: List<KGCal36> = emptyList(), val error: String? = null,
    /** Brukeren kan bruke Google Kalender fra Skjold-kontoen. */
    val skjoldKonto: Boolean = false,
) {
    /** Skrivbare (kan være hovedkalender), primary først. */
    val writable: List<KGCal36> get() = cals.filter { it.writable }.sortedBy { if (it.primary) 0 else 1 }
    /** De andre (ikke hovedkalenderen). */
    val others: List<KGCal36> get() = cals.filter { !it.main }
    val shownIds: List<String> get() = cals.filter { it.shown && !it.main }.map { it.googleId }
}

/** Tilstanden i panelet (ligger i KalVm, så den overlever at panelet lukkes og åpnes). */
class KGoogleUi36 {
    var g by mutableStateOf<KGoogle36?>(null)
    var busy by mutableStateOf(false)
    var err by mutableStateOf<String?>(null)
    var waiting by mutableStateOf(false)
}

object KalGoogle36Repo {
    fun parse(body: String): KGoogle36 {
        val o = JSONObject(body)
        val a = o.optJSONArray("calendars") ?: JSONArray()
        val seen = HashSet<String>()
        val l = (0 until a.length()).mapNotNull { i ->
            val x = a.optJSONObject(i) ?: return@mapNotNull null
            val id = x.str("id") ?: return@mapNotNull null
            if (!seen.add(id)) return@mapNotNull null
            val gid = x.str("googleId") ?: id
            KGCal36(id, gid, x.str("name") ?: gid, x.optBoolean("primary", false), hexIn(x.str("color")),
                x.optBoolean("writable", false), x.str("access") ?: "", x.optBoolean("main", false), x.optBoolean("shown", false), x.str("appId"))
        }
        return KGoogle36(o.optBoolean("connected", false), o.optBoolean("configured", false), x(o, "email"), l, skjoldKonto = o.optBoolean("skjoldKonto", false))
    }

    private fun x(o: JSONObject, k: String): String? = o.str(k)

    suspend fun fetch(vm: KalVm): KGoogle36 {
        val s = vm.session ?: return KGoogle36(error = "Ikke logget inn")
        return try {
            parse(s.api.get("/api/kalender/calendars/google", timeout = 15_000))
        } catch (e: KalApiException) {
            KGoogle36(error = if (e.status == 404) "Serveren støtter ikke Google-kalendere ennå. Oppdater Skjold OS." else (e.message ?: "Kunne ikke hente Google-kalendere"))
        } catch (e: Exception) {
            KGoogle36(error = "Uventet svar fra serveren")
        }
    }

    suspend fun put(vm: KalVm, main: String?, show: List<String>?): KGoogle36 {
        val s = vm.session ?: throw KalApiException("Ikke logget inn")
        val b = JSONObject()
        if (main != null) b.put("main", main)
        if (show != null) b.put("show", JSONArray(show))
        return parse(s.api.request("PUT", "/api/kalender/calendars/google", b))
    }

    /** Engangs-URL (2 min) til Google-innloggingen i Homelab: POST /api/birthdays/google/start. */
    suspend fun loginUrl(vm: KalVm): String? {
        val s = vm.session ?: return null
        val root = s.server.trimEnd('/')
        return try {
            val u = JSONObject(s.api.post("/api/birthdays/google/start", JSONObject().put("return", "/"))).str("url") ?: return root
            if (u.startsWith("http")) u else root + u
        } catch (e: Exception) {
            root
        }
    }
}

/** «Bruk Google Kalender fra Skjold-kontoen»: ett klikk, eller samtykkesiden i Skjold Cloud i nettleseren første gang. */
fun KalVm.googleKonto() {
    val st = g36
    if (st.busy) return
    Hap.tick()
    val s = session ?: return
    val c = getApplication<Application>()
    st.busy = true
    st.err = null
    viewModelScope.launch {
        try {
            val o = JSONObject(s.api.post("/api/birthdays/google/skjold-konto", JSONObject().put("return", "/")))
            val url = o.str("url")
            if (o.optBoolean("consent", false)) {
                if (url == null || !url.startsWith("https://")) { st.err = "Fikk ikke åpnet samtykkesiden i Skjold Cloud."; return@launch }
                st.waiting = true
                if (runCatching { c.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }.isFailure) st.err = "Fikk ikke åpnet nettleseren."
            } else {
                showToast("Bruker Google Kalender fra Skjold-kontoen")
                st.g = KalGoogle36Repo.fetch(this@googleKonto)
                refresh()
            }
        } catch (e: KalApiException) {
            st.err = if (e.status == 404) "Serveren støtter ikke Google Kalender fra Skjold-kontoen ennå. Oppdater Skjold OS." else (e.message ?: "Kunne ikke koble til")
        } catch (e: Exception) {
            st.err = "Uventet svar fra serveren"
        } finally {
            st.busy = false
        }
    }
}

fun KalVm.googleLoad(force: Boolean = false) {
    val st = g36
    if (st.g != null && !force) return
    viewModelScope.launch { st.g = KalGoogle36Repo.fetch(this@googleLoad) }
}

private fun KalVm.googleSave(main: String?, show: List<String>?) {
    val st = g36
    if (st.busy) return
    st.busy = true
    st.err = null
    viewModelScope.launch {
        try {
            st.g = KalGoogle36Repo.put(this@googleSave, main, show)
            refresh()
        } catch (e: KalApiException) {
            st.err = e.message ?: "Kunne ikke lagre"
        } catch (e: Exception) {
            st.err = "Uventet svar fra serveren"
        } finally {
            st.busy = false
        }
    }
}

fun KalVm.googleMain(c: KGCal36) {
    if (c.main || !c.writable) return
    Hap.tick()
    googleSave(c.id, null)
}

fun KalVm.googleShow(c: KGCal36) {
    val g = g36.g ?: return
    Hap.tick()
    val ids = g.shownIds.toMutableList()
    if (c.shown) ids.remove(c.googleId) else ids.add(c.googleId)
    googleSave(null, ids)
}

fun KalVm.googleLogin() {
    Hap.tick()
    val c = getApplication<Application>()
    g36.waiting = true
    viewModelScope.launch {
        val u = KalGoogle36Repo.loginUrl(this@googleLogin)
        val ok = u != null && runCatching { c.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(u)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }.isSuccess
        if (!ok) g36.err = "Fikk ikke åpnet innloggingen. Logg inn med Google i Skjold OS → Innstillinger → Tilkoblinger → Kalender og gjøremål."
    }
}

private fun accessText(c: KGCal36): String = when {
    !c.writable -> "Bare lesing"
    c.access == "owner" -> "Eier"
    else -> "Kan redigere"
}

/** Google-kortet i Konto-fanen. */
@Composable
fun Google36Panel(vm: KalVm) {
    val k = LocalK.current
    val st = vm.g36
    LaunchedEffect(Unit) { vm.googleLoad() }
    Column(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(k.card).border(1.dp, k.line, RoundedCornerShape(14.dp)).padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Tx("Google Kalender", man(KType.callout, FontWeight.Bold, k.ink), Modifier.weight(1f))
            if (st.busy) Tx("Lagrer …", man(KType.footnote, FontWeight.Medium, k.mut))
        }
        val g = st.g
        when {
            g == null -> Tx("Henter Google-kalendere …", man(KType.footnote, FontWeight.Medium, k.mut))
            !g.connected -> GoogleNotConnected36(vm, g)
            else -> GoogleConnected36(vm, g)
        }
        st.err?.let { Tx(it, man(KType.footnote, FontWeight.Medium, k.acc), maxLines = 4) }
    }
}

@Composable
private fun GoogleNotConnected36(vm: KalVm, g: KGoogle36) {
    val k = LocalK.current
    g.error?.let { Tx(it, man(KType.footnote, FontWeight.Medium, k.acc), maxLines = 4) }
    Tx(
        if (g.configured || g.error != null) "Logg inn med Google i Skjold OS. Deretter velger du hovedkalenderen her."
        else "Google Kalender er ikke satt opp på serveren ennå (Skjold OS → Innstillinger → Tilkoblinger).",
        man(KType.footnote, FontWeight.Medium, k.mut, 16.sp), maxLines = 4,
    )
    if (g.skjoldKonto) {
        InkPill("Bruk Google Kalender fra Skjold-kontoen", { vm.googleKonto() }, padH = 16.dp, fs = KType.subheadline)
        Tx("Koblet én gang på Skjold-kontoen, brukt i alle Skjold-tjenestene du velger.", man(KType.footnote, FontWeight.Medium, k.mut, 16.sp), maxLines = 3)
    }
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        if (g.skjoldKonto) LinePill("Koble til Google", { vm.googleLogin() }) else InkPill("Koble til Google", { vm.googleLogin() }, padH = 16.dp, fs = KType.subheadline)
        if (vm.g36.waiting) LinePill("Oppdater", { Hap.tick(); vm.g36.waiting = false; vm.googleLoad(force = true) })
    }
}

@Composable
private fun GoogleConnected36(vm: KalVm, g: KGoogle36) {
    val k = LocalK.current
    g.email?.let { Tx(it, mono(KType.caption, k.mut)) }
    Tx("HOVEDKALENDER", mono(KType.caption, k.mut, 1.2f))
    g.writable.forEach { c -> GoogleMainRow36(vm, c) }
    val rest = g.others
    if (rest.isNotEmpty()) {
        Tx("VIS OGSÅ", mono(KType.caption, k.mut, 1.2f), Modifier.padding(top = 4.dp))
        rest.forEach { c -> GoogleShowRow36(vm, c) }
    }
}

@Composable
private fun GoogleMainRow36(vm: KalVm, c: KGCal36) {
    val k = LocalK.current
    Row(
        Modifier.fillMaxWidth().heightIn(min = 44.dp).tap(c.name, Role.RadioButton) { vm.googleMain(c) },
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Box(Modifier.size(20.dp).clip(CircleShape).border(2.dp, if (c.main) k.acc else k.line, CircleShape), contentAlignment = Alignment.Center) {
            if (c.main) Box(Modifier.size(10.dp).clip(CircleShape).background(k.acc))
        }
        Column(Modifier.weight(1f)) {
            Tx(c.name, man(KType.subheadline, FontWeight.Bold, k.ink))
            Tx(if (c.main) "Personlig · nye hendelser lagres her" else accessText(c), man(KType.caption, FontWeight.Medium, k.mut))
        }
    }
}

@Composable
private fun GoogleShowRow36(vm: KalVm, c: KGCal36) {
    val k = LocalK.current
    Row(
        Modifier.fillMaxWidth().heightIn(min = 44.dp).tap(c.name, Role.Switch) { vm.googleShow(c) },
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Box(Modifier.size(20.dp), contentAlignment = Alignment.Center) {
            Box(Modifier.size(12.dp).clip(CircleShape).background(c.color?.let { Color(it) } ?: k.mut))
        }
        Column(Modifier.weight(1f)) {
            Tx(c.name, man(KType.subheadline, FontWeight.Bold, k.ink))
            Tx(accessText(c), man(KType.caption, FontWeight.Medium, k.mut))
        }
        Toggle(c.shown)
    }
}

/** Google-kortet når brukeren er logget inn med Skjold: koblingen ligger hos Skjold OS, så her vises bare statusen. */
@Composable
fun SkjoldGooglePanel(vm: KalVm) {
    val k = LocalK.current
    val st by SkjoldGoogle.status.collectAsState()
    LaunchedEffect(Unit) { if (st.tilstand != SkjoldGoogle.Tilstand.Koblet) vm.refresh() }
    val mine = vm.cals.filter { SkjoldGoogle.er(it) }
    Column(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(k.card).border(1.dp, k.line, RoundedCornerShape(14.dp)).padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Tx("Google Kalender", man(KType.callout, FontWeight.Bold, k.ink))
        Tx(
            when (st.tilstand) {
                SkjoldGoogle.Tilstand.Koblet -> "Koblet til i Skjold OS · " + if (mine.size == 1) "1 kalender" else "${mine.size} kalendere"
                SkjoldGoogle.Tilstand.IkkeKoblet -> "Ikke koblet til i Skjold OS. Åpne Kalendere der og koble til Google, så kommer kalenderne hit."
                SkjoldGoogle.Tilstand.Feil -> st.feil.ifBlank { "Fikk ikke hentet fra Skjold OS." }
                SkjoldGoogle.Tilstand.Ukjent -> if (vm.syncing) "Henter fra Skjold OS …" else "Ikke hentet ennå."
            },
            man(KType.footnote, FontWeight.Medium, if (st.tilstand == SkjoldGoogle.Tilstand.Feil) k.acc else k.mut, 16.sp), maxLines = 4,
        )
        mine.forEach { c ->
            Row(Modifier.fillMaxWidth().heightIn(min = 32.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Box(Modifier.size(12.dp).clip(CircleShape).background(Color(c.c)))
                Tx(c.n, man(KType.subheadline, FontWeight.Bold, k.ink), Modifier.weight(1f))
                Tx(if (c.writable) "Kan redigere" else "Bare lesing", man(KType.caption, FontWeight.Medium, k.mut))
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            LinePill("Åpne Skjold OS", { vm.apneSkjoldOs() })
            LinePill(if (vm.syncing) "Henter …" else "Oppdater", { Hap.tick(); vm.refresh() })
        }
    }
}

private fun KalVm.apneSkjoldOs() {
    Hap.tick()
    val c = getApplication<Application>()
    val ok = runCatching { c.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(SkjoldPlassholder.skjoldOs(skjoldDomene(c)))).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }.isSuccess
    if (!ok) showToast("Fikk ikke åpnet nettleseren.")
}
