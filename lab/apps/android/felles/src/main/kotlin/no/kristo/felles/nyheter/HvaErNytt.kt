package no.kristo.felles.nyheter

import org.json.JSONArray
import org.json.JSONObject

/*
 * «Hva er nytt»: lista og «sett»-reglene for arket som forteller om nyheter én gang etter en oppdatering (docs/nyheter.md).
 * Samme oppførsel som i Skjold Notat og de andre Skjold-appene:
 * - Lista er shared/hva-er-nytt.json, den samme fila som web og iOS bruker. Gradle bygger den inn i :felles (build.gradle.kts).
 *   Slik legger du til en nyhet: se øverst i den fila.
 * - Ny installasjon (ikke innlogget første gang appen starter med denne koden): alt regnes som sett, så arket ikke vises.
 *   Var appen innlogget fra før, er den oppdatert, og det som ikke er sett vises én gang.
 * - «Sett» lagres per id på enheten (HvaErNyttLager i appene). Arket vises aldri under innlogging eller oppsett.
 * Ren Kotlin, så reglene testes med JUnit (HvaErNyttTest). Arket er HvaErNyttArk.kt i :app og :kalender.
 */
object HvaErNytt {
    const val RESSURS: String = "/no/kristo/felles/nyheter/hva-er-nytt.json"

    data class Nyhet(
        val id: String,
        val versjon: String,
        val tittel: String,
        val tekst: String,
        val illustrasjon: String,
        val apper: List<String>,
        val plattformer: List<String>,
    )

    fun innebygdTekst(): String? = runCatching {
        HvaErNytt::class.java.getResourceAsStream(RESSURS)?.use { s -> String(s.readBytes(), Charsets.UTF_8) }
    }.getOrNull()

    /** Leser {nyheter: [...]}. Nyheter uten id eller tittel hoppes over. */
    fun tolk(tekst: String): List<Nyhet> = runCatching {
        val a = JSONObject(tekst).optJSONArray("nyheter") ?: JSONArray()
        (0 until a.length()).mapNotNull { i ->
            val o = a.optJSONObject(i) ?: return@mapNotNull null
            val id = o.optString("id").trim()
            val tittel = o.optString("tittel").trim()
            if (id.isEmpty() || tittel.isEmpty()) null
            else Nyhet(id, o.optString("versjon"), tittel, o.optString("tekst"), o.optString("illustrasjon"), strenger(o.optJSONArray("apper")), strenger(o.optJSONArray("plattformer")))
        }
    }.getOrDefault(emptyList())

    private fun strenger(a: JSONArray?): List<String> = if (a == null) emptyList() else (0 until a.length()).map { a.optString(it) }.filter { it.isNotBlank() }

    /** Nyhetene for én app (skjoldlab eller kalender) på Android, i rekkefølgen i fila (nyeste først). */
    fun liste(app: String, tekst: String? = innebygdTekst(), plattform: String = "android"): List<Nyhet> =
        (tekst?.let { tolk(it) } ?: emptyList()).filter { n ->
            (n.apper.isEmpty() || app in n.apper) && (n.plattformer.isEmpty() || plattform in n.plattformer)
        }

    /**
     * Første start med denne koden: hva som skal lagres som sett. null = ingenting å endre (valget finnes fra før).
     * Ikke innlogget = ny installasjon: alt regnes som sett. Innlogget = oppdatert app: ingenting er sett.
     */
    fun start(lagret: Set<String>?, innlogget: Boolean, liste: List<Nyhet>): Set<String>? =
        if (lagret != null) null else if (innlogget) emptySet() else liste.map { it.id }.toSet()

    /** Det brukeren ikke har sett. Uten lagret valg regnes alt som sett. */
    fun usette(liste: List<Nyhet>, lagret: Set<String>?): List<Nyhet> {
        val sett = lagret ?: liste.map { it.id }.toSet()
        return liste.filter { it.id !in sett }
    }
}
