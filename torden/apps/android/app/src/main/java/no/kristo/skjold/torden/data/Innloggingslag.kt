package no.kristo.skjold.torden.data

import android.content.Context
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import no.kristo.skjold.login.Domene
import no.kristo.skjold.torden.data.InnloggingKontrakt.Feil
import java.io.IOException

/* ---------------- Skjold Torden: innloggingslaget ----------------
   Én inngang for alt skjermene gjør mot Skjold og mot appens egen server (Skjold-OS/Studio/INNLOGGING.md, punkt 2).
   Skjermene kaller bare dette laget. Laget har ingen farger, tekster eller oppsett: det gir en feil fra kontrakten,
   og skjermen velger meldingen (ui/InnloggingTekster.kt). Det som skal skje i appen senere (passnøkkel, QR-kode,
   passord og tofaktor mot Skjold) kobles inn her uten at skjermene endres. Koder, bevis og tilgang logges ikke. */

object Innloggingslag {
    /** Null feil betyr at det gikk. [detalj] er svaret fra serveren når den har sagt noe mer. */
    class Utfall(val feil: Feil?, val detalj: String? = null, val venter: Boolean = false) {
        val ok: Boolean get() = feil == null && !venter
    }

    /** Innloggingsvalgene for Skjold-kontoen i systemvindu (F2, F3, F4 og F7). */
    enum class Metode(internal val hint: String) { VALG("valg"), PASSNOKKEL("passkey"), QR("qr"), PASSORD("passord"), GLEMT("reset") }

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    @Volatile private var venterPaGodkjenning = false

    val tilstand: InnloggingKontrakt.Tilstand
        get() = when {
            venterPaGodkjenning -> InnloggingKontrakt.Tilstand.VENTER_PA_GODKJENNING
            Torden.tilstand == Tilstand.KLAR -> if (Konto.lokal) InnloggingKontrakt.Tilstand.UTLOGGET else InnloggingKontrakt.Tilstand.INNLOGGET
            Torden.tilstand == Tilstand.INNLOGGING || Torden.tilstand == Tilstand.OPPSETT -> InnloggingKontrakt.Tilstand.KLAR
            else -> InnloggingKontrakt.Tilstand.INGEN_SERVER
        }

    private fun fra(e: Throwable): Utfall = when (e) {
        is OsParing.ParingFeil -> Utfall(when (e.fase) {
            OsParing.Fase.START -> InnloggingKontrakt.parstartfeil(e.status)
            OsParing.Fase.HENT -> InnloggingKontrakt.parclaimfeil(e.status)
            OsParing.Fase.TJENESTE -> if (e.status == 401 || e.status == 403) Feil.IKKE_TILGANG else InnloggingKontrakt.serverfeil(e.status)
        })
        is OsParing.UtstederFeil -> Utfall(Feil.UKJENT_UTSTEDER)
        is TordenFeil -> Utfall(InnloggingKontrakt.serverfeil(e.status), e.melding)
        is IOException -> Utfall(Feil.INGEN_KONTAKT)
        else -> Utfall(Feil.UGYLDIG_SVAR)
    }

    // ── F5: Skjold-domenet. Én lagret verdi. Adressene regnes ut fra den i SkjoldPlassholder.kt ──

    private const val LAGER = "skjold-installasjon"
    private const val NOKKEL = "domene"
    /** Lageret den delte innloggingsmodulen (no.kristo.skjold.login.Domene) deler med de andre Skjold-appene. */
    private const val DELT_LAGER = "skjold-domene"
    private val delbart = Regex("([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z]{2,63}")

    /**
     * Skjold-domenet slik brukeren skrev det, eller tomt. Mangler det, leses først adressen fra en eldre versjon av
     * appen, så domenet de andre Skjold-appene på enheten deler. Da slipper brukeren domenefeltet.
     */
    fun domene(kontekst: Context): String {
        val p = kontekst.getSharedPreferences(LAGER, Context.MODE_PRIVATE)
        p.getString(NOKKEL, null)?.takeIf { it.isNotEmpty() }?.let { return it }
        val gammel = kontekst.getSharedPreferences("torden-velkomst", Context.MODE_PRIVATE).getString("skjold-os-adresse", "").orEmpty()
        val funnet = gammel.ifEmpty { try { Domene.hent(kontekst) } catch (_: RuntimeException) { "" } }
        val ryddet = InnloggingKontrakt.skjoldDomene(funnet) ?: return ""
        p.edit().putString(NOKKEL, ryddet).apply()
        return ryddet
    }

    /** Lagrer Skjold-domenet, også i det delte lageret så de andre Skjold-appene kjenner det. Null når det er ugyldig. */
    fun settDomene(kontekst: Context, inn: String): String? {
        val ryddet = InnloggingKontrakt.skjoldDomene(inn) ?: return null
        kontekst.getSharedPreferences(LAGER, Context.MODE_PRIVATE).edit().putString(NOKKEL, ryddet).apply()
        // Det delte lageret tar bare rene domenenavn. En IP-adresse eller en port blir i appen.
        if (delbart.matches(ryddet)) {
            kontekst.getSharedPreferences(DELT_LAGER, Context.MODE_PRIVATE).edit()
                .putString("domene", ryddet).putLong("tid", System.currentTimeMillis()).apply()
        }
        return ryddet
    }

    /** Ruten hos Skjold Cloud for et innloggingsvalg i systemvindu. Tom betyr at valget mangler. */
    private fun rute(metode: Metode) = when (metode) {
        Metode.PASSNOKKEL, Metode.VALG -> SkjoldPlassholder.RUTE_F2
        Metode.QR -> SkjoldPlassholder.RUTE_F3
        Metode.PASSORD -> SkjoldPlassholder.RUTE_F4
        Metode.GLEMT -> SkjoldPlassholder.RUTE_F7
    }

    /** False når Skjold ikke har en rute for valget ennå. Skjermen viser det da ikke. */
    fun finnes(metode: Metode) = rute(metode).isNotEmpty()

    // ── F1: Logg inn med Skjold, med paring mot Skjold OS på domenet ──

    /** Ber Skjold OS på domenet om en kode. */
    suspend fun startParing(kontekst: Context): Pair<OsParing.Utfordring?, Utfall> {
        val d = domene(kontekst)
        if (d.isEmpty()) return null to Utfall(Feil.UGYLDIG_ADRESSE)
        return try {
            val u = OsParing.start(d)
            venterPaGodkjenning = true
            u to Utfall(null)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            null to fra(e)
        }
    }

    /**
     * Spør én gang om koden er godkjent. [Utfall.venter] betyr «spør igjen». Et nettbrudd teller som å vente.
     * Appen teller de 180 sekundene selv: etter fristen er svaret alltid «utløpt».
     */
    suspend fun hentParing(u: OsParing.Utfordring): Utfall {
        if (u.sekunderIgjen <= 0) { venterPaGodkjenning = false; return Utfall(Feil.UTLOPT) }
        return try {
            if (!OsParing.hent(u)) return Utfall(null, venter = true)
            venterPaGodkjenning = false
            // Innlogget, men tilgangen gjelder bare til appen lukkes når den ikke lot seg lagre sikkert.
            if (OsParing.lagret) Utfall(null) else Utfall(Feil.LAGRING_FEILET)
        } catch (e: CancellationException) {
            throw e
        } catch (_: IOException) {
            Utfall(null, venter = true)
        } catch (e: Exception) {
            venterPaGodkjenning = false
            fra(e)
        }
    }

    fun avbrytParing() { venterPaGodkjenning = false }

    // ── F2, F3, F4 og F7: Skjold-kontoen i systemvindu, til Skjold har ruter for innlogging i appen ──

    /**
     * Logger inn med Skjold-kontoen. Med [finnServer] finner Skjold serveren først, på Skjold-domenet.
     * Null betyr at brukeren avbrøt: det er ikke en feil.
     */
    suspend fun loggInnMedSkjold(kontekst: Context, finnServer: Boolean, metode: Metode): Utfall? {
        val d = if (finnServer) domene(kontekst) else ""
        if (finnServer && (d.isEmpty() || !finnes(metode))) return Utfall(Feil.UGYLDIG_ADRESSE)
        return loggInnMedSkjold(kontekst, finnServer, metode, d)
    }

    private suspend fun loggInnMedSkjold(kontekst: Context, finnServer: Boolean, metode: Metode, d: String): Utfall? = try {
        var ferdig = false
        if (finnServer) {
            val funnet = SkjoldInnlogging.finnServer(kontekst, metode.hint, SkjoldPlassholder.cloudAdresse(d) + rute(metode))
            Torden.koble(funnet, Protokoll.HTTPS, "")?.let { throw TordenFeil(it) }
            ferdig = Torden.tilstand == Tilstand.KLAR
        }
        if (!ferdig) SkjoldInnlogging.loggInn(kontekst, if (finnServer) "" else metode.hint)
        Utfall(null)
    } catch (_: CancellationException) {
        null
    } catch (e: Exception) {
        fra(e)
    }

    // ── V1: appens egen server. En annen adresse enn Skjold-domenet ──

    /** Kobler til egen Torden-server, og logger inn med en gang når brukernavn og passord er fylt ut. */
    suspend fun kobleLokal(adresse: String, protokoll: Protokoll, port: String, brukernavn: String = "", passord: String = ""): Utfall {
        // HTTP bare på lokalnettet. Ellers prøves bare HTTPS.
        val lokalt = InnloggingKontrakt.erLokalnett(InnloggingKontrakt.vert(adresse))
        val http = protokoll == Protokoll.HTTP || adresse.trim().lowercase().startsWith("http://")
        if (http && !lokalt) return Utfall(Feil.UGYLDIG_ADRESSE)
        val valgt = if (protokoll == Protokoll.AUTO && !lokalt) Protokoll.HTTPS else protokoll
        Torden.koble(adresse, valgt, port)?.let { return Utfall(Feil.INGEN_KONTAKT, it) }
        if (Torden.tilstand == Tilstand.INNLOGGING && brukernavn.isNotBlank() && passord.isNotEmpty()) return loggInnLokal(brukernavn, passord)
        return Utfall(null)
    }

    suspend fun loggInnLokal(brukernavn: String, passord: String): Utfall =
        try { Torden.loggInn(brukernavn.trim(), passord); Utfall(null) } catch (e: TordenFeil) { fra(e) }

    /** Lager administratoren på en ny server. */
    suspend fun opprettAdministrator(navn: String, brukernavn: String, passord: String): Utfall =
        try { Torden.settOpp(navn, brukernavn.trim(), passord); Utfall(null) } catch (e: TordenFeil) { fra(e) }

    // ── V2 og F9 ──

    /** Fortsett lokalt: uten konto og uten server. */
    fun fortsettLokalt() = Torden.brukUtenInnlogging()

    /** Trekker tilgangen fra paringen tilbake på Skjold-domenet, og gjør så [etter]. Det lokale slettes uansett svar. */
    private fun trekkTilbake(etter: () -> Unit) {
        venterPaGodkjenning = false
        val tilgang = Konto.studioTilgang()
        val d = Konto.studioDomene
        if (tilgang == null || d.isEmpty()) { etter(); return }
        scope.launch {
            OsParing.trekkTilbake(d, tilgang)
            etter()
        }
    }

    /** Glemmer serveren og går tilbake til innloggingsvalgene. */
    fun byttServer() = trekkTilbake { Torden.byttServer() }

    /** Logger ut: trekker tilgangen tilbake på Skjold-domenet, logger ut av egen server og sletter tilgangen på enheten. */
    fun loggUt() = trekkTilbake { Torden.loggUt() }
}
