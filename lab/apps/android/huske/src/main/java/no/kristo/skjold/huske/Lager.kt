package no.kristo.skjold.huske

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/*
 * Hurtiglager og kø uten nett. Siste oversikt, steder og innstillinger ligger i appens private filer (per konto), så appen
 * kan vise listene og tolke tekst uten nett. Det brukeren gjør uten nett (ny oppgave, Ferdig, Utsett), legges i køen og sendes
 * i samme rekkefølge når nettet er tilbake. Ny oppgave sendes som tekst til /add, så serveren tolker den på nytt.
 */
object Lager {
    private fun dir(ctx: Context, konto: String): File =
        File(ctx.filesDir, "huske/" + konto.replace(Regex("[^A-Za-z0-9@._-]"), "_")).apply { mkdirs() }

    private fun les(ctx: Context, konto: String, navn: String): String? = runCatching { File(dir(ctx, konto), navn).takeIf { it.isFile }?.readText() }.getOrNull()
    private fun skriv(ctx: Context, konto: String, navn: String, tekst: String) {
        runCatching {
            val f = File(dir(ctx, konto), navn)
            val tmp = File(f.path + ".tmp")
            tmp.writeText(tekst)
            tmp.renameTo(f)
        }
    }

    fun oversikt(ctx: Context, konto: String): String? = les(ctx, konto, "oversikt.json")
    fun lagreOversikt(ctx: Context, konto: String, raa: String) = skriv(ctx, konto, "oversikt.json", raa)
    fun steder(ctx: Context, konto: String): String? = les(ctx, konto, "steder.json")
    fun lagreSteder(ctx: Context, konto: String, raa: String) = skriv(ctx, konto, "steder.json", raa)
    fun innstillinger(ctx: Context, konto: String): String? = les(ctx, konto, "innstillinger.json")
    fun lagreInnstillinger(ctx: Context, konto: String, raa: String) = skriv(ctx, konto, "innstillinger.json", raa)

    /* ---------------- Køen ---------------- */

    @Synchronized
    fun ko(ctx: Context, konto: String): List<JSONObject> = runCatching { JSONArray(les(ctx, konto, "ko.json") ?: "[]").objekter() }.getOrDefault(emptyList())

    @Synchronized
    fun leggIKo(ctx: Context, konto: String, o: JSONObject) {
        val a = ko(ctx, konto) + o.put("t", System.currentTimeMillis())
        skriv(ctx, konto, "ko.json", JSONArray(a.takeLast(200)).toString())
    }

    @Synchronized
    fun fjernForste(ctx: Context, konto: String) {
        skriv(ctx, konto, "ko.json", JSONArray(ko(ctx, konto).drop(1)).toString())
    }

    fun slettAlt(ctx: Context) { runCatching { File(ctx.filesDir, "huske").deleteRecursively() } }
}
