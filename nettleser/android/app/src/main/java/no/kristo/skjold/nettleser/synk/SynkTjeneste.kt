package no.kristo.skjold.nettleser.synk

import android.os.Build
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import no.kristo.skjold.nettleser.data.Lager
import no.kristo.skjold.nettleser.kjerne.FeilNokkel
import no.kristo.skjold.nettleser.kjerne.Krypto
import no.kristo.skjold.nettleser.kjerne.Sky
import no.kristo.skjold.nettleser.kjerne.SkyFeil
import no.kristo.skjold.nettleser.kjerne.Synk

/**
 * Synk med Skjold Cloud (nettleser/docs/KONTRAKT.md), som bakgrunn.js i skrivebordsutvidelsen:
 *
 * 1. Kobling: koden vises, brukeren godkjenner på /nettleser/koble?kode=…, appen spør etter tokenet hvert 2. sekund.
 * 2. Synkfrase: blir til en nøkkel (PBKDF2, 310 000 runder). Frasen glemmes med en gang; nøkkelen lagres kryptert
 *    med Android Keystore.
 * 3. Synk: ved oppstart, hvert 5. minutt mens appen er åpen, og litt etter at bokmerker eller faner endres.
 */
class SynkTjeneste(private val lager: Lager) {
    data class Status(
        val koblet: Boolean = false,
        val epost: String? = null,
        val harNokkel: Boolean = false,
        val forsteEnhet: Boolean = false,
        val holder: Boolean = false,
        val sist: Long = 0,
        val feil: String? = null,
        /** Koden som vises mens vi venter på godkjenning. */
        val kode: String? = null,
        val koblingsside: String? = null,
        val koblingFeil: String? = null,
    )

    private val omraade = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val laas = Mutex()
    private val _status = MutableStateFlow(Status())
    val status: StateFlow<Status> = _status

    private var kobling: Job? = null
    private var periodisk: Job? = null
    private val planlagt = HashMap<Synk.Hva, Job>()
    @Volatile private var nesteHva: Synk.Hva? = null

    init { oppdaterStatus() }

    private fun oppdaterStatus() = _status.update {
        it.copy(
            koblet = lager.token != null,
            epost = lager.epost,
            harNokkel = lager.synknokkel != null,
            forsteEnhet = lager.forsteEnhet,
            sist = lager.sistSynket,
        )
    }

    /** Navnet de andre enhetene ser, for eksempel «Skjold Bifrost på Pixel 8». */
    fun enhetsnavn(): String = "Skjold Bifrost på " + (Build.MODEL?.takeIf { it.isNotBlank() } ?: "Android")

    // ---------- kobling ----------

    /** Starter koblingen. `aapne` får adressen til koblingssiden (appen åpner den i en ny fane). */
    fun startKobling(aapne: (String) -> Unit) {
        avbrytKobling()
        kobling = omraade.launch {
            try {
                val base = lager.skyBase.ifBlank {
                    val d = lager.deltDomene()
                    if (d.isBlank()) throw SkyFeil(0, "Velg Skjold-domene først.")
                    "https://hjem.$d"
                }
                val navn = enhetsnavn()
                val svar = Sky(base, null).start(navn)
                val side = Sky.koblingsside(base, svar.kode)
                _status.update { it.copy(kode = svar.kode, koblingsside = side, koblingFeil = null) }
                withContext(Dispatchers.Main) { aapne(side) }
                while (isActive) {
                    delay(2000)
                    if (System.currentTimeMillis() > svar.utloper) {
                        _status.update { it.copy(kode = null, koblingsside = null, koblingFeil = "Koden er utløpt. Prøv igjen.") }
                        return@launch
                    }
                    val token = try {
                        Sky(base, null).token(svar.kode, svar.hemmelig)
                    } catch (e: SkyFeil) {
                        if (e.status == 410) {
                            _status.update { it.copy(kode = null, koblingsside = null, koblingFeil = "Koblingen ble avvist eller er utløpt.") }
                            return@launch
                        }
                        null // nettfeil: prøv igjen til koden går ut
                    } ?: continue
                    val blokker = runCatching { Sky(base, token.token).data(bareMeta = true) }.getOrDefault(emptyMap())
                    lager.skyBase = base
                    lager.token = token.token
                    lager.epost = token.epost
                    lager.enhet = token.enhet
                    lager.enhetNavn = navn
                    lager.forsteEnhet = blokker.isEmpty()
                    _status.update { it.copy(kode = null, koblingsside = null, koblingFeil = null, feil = null) }
                    oppdaterStatus()
                    return@launch
                }
            } catch (e: SkyFeil) {
                _status.update { it.copy(kode = null, koblingsside = null, koblingFeil = e.message) }
            } catch (e: Exception) {
                _status.update { it.copy(kode = null, koblingsside = null, koblingFeil = "Koblingen feilet: ${e.message}") }
            }
        }
    }

    fun avbrytKobling() {
        kobling?.cancel()
        kobling = null
        _status.update { it.copy(kode = null, koblingsside = null) }
    }

    // ---------- synkfrase ----------

    /** Gir null når det gikk, ellers en feilmelding på norsk. Frasen holdes bare i minnet mens nøkkelen lages. */
    suspend fun settFrase(frase: String): String? = withContext(Dispatchers.Default) {
        val token = lager.token ?: return@withContext "Koble til Skjold Cloud først"
        val epost = lager.epost ?: return@withContext "Koble til Skjold Cloud først"
        if (frase.length < 8) return@withContext "Synkfrasen må ha minst 8 tegn"
        try {
            val nokkel = Krypto.utledNokkel(frase, epost)
            // Finnes det data fra før, må frasen kunne lese den.
            Synk.sjekkNokkel(Sky(lager.skyBase, token).data(), nokkel)
            lager.synknokkel = nokkel
            lager.forsteEnhet = false
            oppdaterStatus()
            synk()
            null
        } catch (e: FeilNokkel) {
            e.message
        } catch (e: SkyFeil) {
            e.message
        }
    }

    // ---------- synk ----------

    fun synk(hva: Synk.Hva = Synk.Hva.ALT) {
        // Kommer det flere ønsker mens en synk pågår, kjøres én til etterpå («alt» vinner over «faner»).
        if (laas.isLocked) {
            nesteHva = if (nesteHva == Synk.Hva.ALT || hva == Synk.Hva.ALT) Synk.Hva.ALT else Synk.Hva.FANER
            return
        }
        omraade.launch {
            laas.withLock { kjor(hva) }
            nesteHva?.let { neste -> nesteHva = null; synk(neste) }
        }
    }

    fun planlegg(hva: Synk.Hva, ms: Long) {
        synchronized(planlagt) {
            planlagt[hva]?.cancel()
            planlagt[hva] = omraade.launch { delay(ms); synk(hva) }
        }
    }

    /** Mens appen er åpen: synk nå og hvert 5. minutt. */
    fun startPeriodisk() {
        if (periodisk?.isActive == true) return
        periodisk = omraade.launch {
            while (isActive) {
                synk()
                delay(5 * 60_000L)
            }
        }
    }

    fun stoppPeriodisk() {
        periodisk?.cancel()
        periodisk = null
    }

    private fun kjor(hva: Synk.Hva) {
        val token = lager.token ?: return
        val nokkel = lager.synknokkel ?: return
        _status.update { it.copy(holder = true) }
        try {
            Synk(Sky(lager.skyBase, token), nokkel, lager.enhet ?: "", lager.enhetNavn ?: enhetsnavn(), lager).kjor(hva)
            lager.sistSynket = System.currentTimeMillis()
            _status.update { it.copy(holder = false, feil = null, sist = lager.sistSynket) }
        } catch (e: SkyFeil) {
            val feil = if (e.status == 401) {
                lager.token = null
                "Enheten er koblet fra Skjold Cloud. Koble til på nytt."
            } else e.message
            _status.update { it.copy(holder = false, feil = feil) }
            oppdaterStatus()
        } catch (e: FeilNokkel) {
            _status.update { it.copy(holder = false, feil = "Kan ikke lese dataene i Skjold Cloud. Er synkfrasen riktig?") }
        } catch (e: Exception) {
            _status.update { it.copy(holder = false, feil = e.message ?: "Synken feilet") }
        }
    }

    // ---------- koble fra ----------

    fun kobleFra() {
        avbrytKobling()
        val token = lager.token
        lager.glemSkyen()
        oppdaterStatus()
        _status.update { it.copy(feil = null, koblingFeil = null) }
        val base = lager.skyBase
        if (token != null) omraade.launch { runCatching { Sky(base, token).kobleFra() } }
    }
}
