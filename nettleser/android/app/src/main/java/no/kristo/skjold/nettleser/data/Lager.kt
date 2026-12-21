package no.kristo.skjold.nettleser.data

import android.content.Context
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.addJsonObject
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.put
import no.kristo.skjold.nettleser.kjerne.AndreFaner
import no.kristo.skjold.nettleser.kjerne.Bokmerke
import no.kristo.skjold.nettleser.kjerne.Fane
import no.kristo.skjold.nettleser.kjerne.Flett
import no.kristo.skjold.nettleser.kjerne.Historikkpost
import no.kristo.skjold.nettleser.kjerne.Innhold
import no.kristo.skjold.nettleser.kjerne.Sky
import no.kristo.skjold.nettleser.kjerne.SynkLager
import java.io.File

/** Søkemotorene appen kan bruke. Google er standard (som på startsiden). */
enum class Sokemotor(val navn: String, val adresse: String) {
    GOOGLE("Google", "https://www.google.com/search?q="),
    DUCKDUCKGO("DuckDuckGo", "https://duckduckgo.com/?q="),
}

/** En fane som huskes til neste gang appen starter (private faner huskes aldri). */
data class HusketFane(val url: String, val tittel: String)

/**
 * Alt appen lagrer på telefonen: innstillinger (SharedPreferences), bokmerker, historikk og fanene (JSON-filer i
 * appens private mappe). Token og synknøkkel krypteres med [Hvelv]. Listene er StateFlow, så skjermene følger med.
 */
class Lager(ctx: Context, private val aapneFanerNaa: () -> List<Pair<Fane, Boolean>>) : SynkLager {
    private val prefs = ctx.getSharedPreferences("bifrost", Context.MODE_PRIVATE)
    private val mappe = File(ctx.filesDir, "bifrost").apply { mkdirs() }
    private val skriveomraade = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val ventende = HashMap<String, Job>()

    // ---------- innstillinger ----------

    private val kontekst = ctx.applicationContext
    fun deltDomene() = no.kristo.skjold.login.Domene.hent(kontekst)

    var skyBase: String
        get() = prefs.getString("skyBase", null)?.takeIf { it.isNotBlank() } ?: Sky.STANDARD
        set(v) = prefs.edit().putString("skyBase", v.trim().trimEnd('/').ifEmpty { null }).apply()

    var adressefeltOverst: Boolean
        get() = prefs.getBoolean("adressefeltOverst", false)
        set(v) { prefs.edit().putBoolean("adressefeltOverst", v).apply(); _endret.value++ }

    var sokemotor: Sokemotor
        get() = runCatching { Sokemotor.valueOf(prefs.getString("sokemotor", "GOOGLE")!!) }.getOrDefault(Sokemotor.GOOGLE)
        set(v) { prefs.edit().putString("sokemotor", v.name).apply(); _endret.value++ }

    /** Øker når en innstilling som skjermene viser, endres. */
    private val _endret = MutableStateFlow(0)
    val endret: StateFlow<Int> = _endret

    fun tjenesteadresse(id: String): String? = prefs.getString("tjeneste.$id", null)?.takeIf { it.isNotBlank() }
    fun settTjenesteadresse(id: String, adresse: String) {
        prefs.edit().putString("tjeneste.$id", adresse.trim().trimEnd('/').ifEmpty { null }).apply()
        _endret.value++
    }

    var sistOppdateringssjekk: Long
        get() = prefs.getLong("sistOppdateringssjekk", 0)
        set(v) = prefs.edit().putLong("sistOppdateringssjekk", v).apply()

    // ---------- Skjold Cloud ----------

    var token: String?
        get() = Hvelv.apne(prefs.getString("token", null))?.toString(Charsets.UTF_8)
        set(v) = prefs.edit().putString("token", v?.let { Hvelv.forsegl(it.toByteArray()) }).apply()

    var synknokkel: ByteArray?
        get() = Hvelv.apne(prefs.getString("nokkel", null))
        set(v) = prefs.edit().putString("nokkel", v?.let { Hvelv.forsegl(it) }).apply()

    var epost: String?
        get() = prefs.getString("epost", null)
        set(v) = prefs.edit().putString("epost", v).apply()

    var enhet: String?
        get() = prefs.getString("enhet", null)
        set(v) = prefs.edit().putString("enhet", v).apply()

    var enhetNavn: String?
        get() = prefs.getString("enhetNavn", null)
        set(v) = prefs.edit().putString("enhetNavn", v).apply()

    var forsteEnhet: Boolean
        get() = prefs.getBoolean("forsteEnhet", false)
        set(v) = prefs.edit().putBoolean("forsteEnhet", v).apply()

    var sistSynket: Long
        get() = prefs.getLong("sistSynket", 0)
        set(v) = prefs.edit().putLong("sistSynket", v).apply()

    /** Kobler fra lokalt: token, nøkkel og alt som hører til synken. Bokmerker og historikk blir liggende. */
    fun glemSkyen() {
        prefs.edit().remove("token").remove("nokkel").remove("epost").remove("enhet").remove("enhetNavn")
            .remove("forsteEnhet").remove("sistSynket").remove("fanerSist").apply()
        File(mappe, "bokmerke-base.json").delete()
        File(mappe, "andre-faner.json").delete()
        _andreFaner.value = emptyList()
    }

    // ---------- filer ----------

    private fun les(navn: String): String? = File(mappe, navn).takeIf { it.exists() }?.readText()

    /** Skriver litt etter siste endring, i bakgrunnen, og atomisk (via en midlertidig fil). */
    private fun skrivSnart(navn: String, ms: Long = 400, innhold: () -> String) {
        synchronized(ventende) {
            ventende[navn]?.cancel()
            ventende[navn] = skriveomraade.launch {
                delay(ms)
                val tmp = File(mappe, "$navn.tmp")
                tmp.writeText(innhold())
                tmp.renameTo(File(mappe, navn))
            }
        }
    }

    // ---------- bokmerker ----------

    private val _bokmerker = MutableStateFlow(les("bokmerker.json")?.let { runCatching { Innhold.bokmerkelisteFraJson(it) }.getOrNull() } ?: emptyList())
    val bokmerkerFlyt: StateFlow<List<Bokmerke>> = _bokmerker

    /** Kalles når brukeren endrer bokmerker, så synken kan planlegges. */
    var vedBokmerkeEndring: () -> Unit = {}

    override fun bokmerker(): List<Bokmerke> = _bokmerker.value
    override fun settBokmerker(liste: List<Bokmerke>) {
        _bokmerker.value = liste
        skrivSnart("bokmerker.json") { Innhold.bokmerkelisteTilJson(_bokmerker.value) }
    }

    fun erBokmerket(url: String) = _bokmerker.value.any { it.url == url }

    fun leggTilBokmerke(url: String, tittel: String, sti: List<String> = listOf(Innhold.STANDARD_ROT)) {
        if (_bokmerker.value.any { it.url == url && it.sti == sti }) return
        settBokmerker(_bokmerker.value + Bokmerke(sti, tittel.ifBlank { url }, url, System.currentTimeMillis()))
        vedBokmerkeEndring()
    }

    fun fjernBokmerke(b: Bokmerke) {
        settBokmerker(_bokmerker.value.filterNot { it.url == b.url && it.sti == b.sti })
        vedBokmerkeEndring()
    }

    fun fjernBokmerkerFor(url: String) {
        settBokmerker(_bokmerker.value.filterNot { it.url == url })
        vedBokmerkeEndring()
    }

    override fun bokmerkeBase(): List<Bokmerke> =
        les("bokmerke-base.json")?.let { runCatching { Innhold.bokmerkelisteFraJson(it) }.getOrNull() } ?: emptyList()

    override fun settBokmerkeBase(liste: List<Bokmerke>) {
        val tekst = Innhold.bokmerkelisteTilJson(liste)
        File(mappe, "bokmerke-base.json").writeText(tekst)
    }

    // ---------- historikk ----------

    private val _historikk = MutableStateFlow(
        les("historikk.json")?.let { runCatching { Innhold.historikkFraJson(it) }.getOrNull() } ?: emptyList(),
    )
    val historikkFlyt: StateFlow<List<Historikkpost>> = _historikk

    private fun lagreHistorikk() = skrivSnart("historikk.json", 2000) { Innhold.historikkTilJson(_historikk.value) }

    /** Et besøk i en vanlig fane (aldri private). Nyeste først, høyst 3000. */
    fun besok(url: String, tittel: String?) {
        if (!Flett.erWeb(url)) return
        _historikk.update { liste ->
            val gammel = liste.firstOrNull { it.url == url }
            listOf(Historikkpost(url, tittel?.takeIf { it.isNotBlank() } ?: gammel?.tittel ?: "", System.currentTimeMillis())) +
                liste.filter { it.url != url }.take(Flett.MAKS_HISTORIKK - 1)
        }
        lagreHistorikk()
    }

    fun settTittel(url: String, tittel: String) {
        if (tittel.isBlank()) return
        _historikk.update { liste -> liste.map { if (it.url == url && it.tittel != tittel) it.copy(tittel = tittel) else it } }
        lagreHistorikk()
    }

    fun fjernHistorikk(url: String) {
        _historikk.update { liste -> liste.filter { it.url != url } }
        lagreHistorikk()
    }

    fun tomHistorikk() {
        _historikk.value = emptyList()
        lagreHistorikk()
    }

    override fun historikk(): List<Historikkpost> = _historikk.value

    override fun leggTilHistorikk(poster: List<Historikkpost>) {
        _historikk.update { liste -> Flett.flettHistorikk(liste, poster) }
        lagreHistorikk()
    }

    // ---------- faner ----------

    override fun aapneFaner(): List<Pair<Fane, Boolean>> = aapneFanerNaa()
    override fun fanerSist(): String? = prefs.getString("fanerSist", null)
    override fun settFanerSist(signatur: String) = prefs.edit().putString("fanerSist", signatur).apply()

    private val _andreFaner = MutableStateFlow(les("andre-faner.json")?.let { runCatching { andreFanerFraJson(it) }.getOrNull() } ?: emptyList())
    val andreFanerFlyt: StateFlow<List<AndreFaner>> = _andreFaner

    override fun settAndreFaner(liste: List<AndreFaner>) {
        _andreFaner.value = liste
        skrivSnart("andre-faner.json") { andreFanerTilJson(liste) }
    }

    fun huskedeFaner(): Pair<List<HusketFane>, Int> {
        val tekst = les("faner.json") ?: return emptyList<HusketFane>() to 0
        return runCatching {
            val o = Innhold.json.parseToJsonElement(tekst).jsonObject
            val faner = o["faner"]!!.jsonArray.map {
                val f = it.jsonObject
                HusketFane((f["url"] as JsonPrimitive).content, (f["tittel"] as? JsonPrimitive)?.contentOrNull ?: "")
            }
            faner to ((o["valgt"] as? JsonPrimitive)?.longOrNull?.toInt() ?: 0)
        }.getOrDefault(emptyList<HusketFane>() to 0)
    }

    fun huskFaner(faner: List<HusketFane>, valgt: Int) = skrivSnart("faner.json", 800) {
        buildJsonObject {
            put("valgt", valgt)
            put("faner", buildJsonArray { faner.forEach { f -> addJsonObject { put("url", f.url); put("tittel", f.tittel) } } })
        }.toString()
    }

    private fun andreFanerTilJson(liste: List<AndreFaner>) = JsonArray(liste.map { a ->
        buildJsonObject {
            put("enhet", a.enhet); put("navn", a.navn); put("t", a.t)
            put("faner", buildJsonArray { a.faner.forEach { f -> addJsonObject { put("tittel", f.tittel); put("url", f.url) } } })
        }
    }).toString()

    private fun andreFanerFraJson(tekst: String): List<AndreFaner> =
        Innhold.json.parseToJsonElement(tekst).jsonArray.map { e ->
            val o = e as JsonObject
            AndreFaner(
                (o["enhet"] as JsonPrimitive).content,
                (o["navn"] as JsonPrimitive).content,
                (o["t"] as JsonPrimitive).longOrNull ?: 0,
                o["faner"]!!.jsonArray.map { f ->
                    val fo = f.jsonObject
                    Fane((fo["tittel"] as JsonPrimitive).content, (fo["url"] as JsonPrimitive).content)
                },
            )
        }
}
