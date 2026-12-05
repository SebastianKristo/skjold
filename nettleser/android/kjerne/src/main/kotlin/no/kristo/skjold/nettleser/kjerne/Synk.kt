package no.kristo.skjold.nettleser.kjerne

/**
 * Det appen må ha lokalt for synken. Android-appen lagrer det i filer (se app/…/data/Lager.kt);
 * testene bruker en liste i minnet.
 */
interface SynkLager {
    fun bokmerker(): List<Bokmerke>
    fun settBokmerker(liste: List<Bokmerke>)
    /** Bokmerkene slik de var etter forrige synk (basen i treveis-flettingen). */
    fun bokmerkeBase(): List<Bokmerke>
    fun settBokmerkeBase(liste: List<Bokmerke>)

    fun historikk(): List<Historikkpost>
    fun leggTilHistorikk(poster: List<Historikkpost>)

    /** Åpne faner på denne enheten. `second` = privat fane (synkes aldri). */
    fun aapneFaner(): List<Pair<Fane, Boolean>>
    fun fanerSist(): String?
    fun settFanerSist(signatur: String)
    fun settAndreFaner(liste: List<AndreFaner>)
}

/**
 * Én synkrunde, som `kjorSynk` i nettleser/utvidelse/bakgrunn.js.
 * Kalles fra en bakgrunnstråd. Kaster [SkyFeil] eller [FeilNokkel] videre.
 */
class Synk(
    private val sky: Sky,
    private val nokkel: ByteArray,
    private val enhet: String,
    private val enhetNavn: String,
    private val lager: SynkLager,
    private val naa: () -> Long = System::currentTimeMillis,
) {
    enum class Hva { ALT, FANER }

    fun kjor(hva: Hva = Hva.ALT) {
        var blokker = sky.data()
        if (hva == Hva.ALT) {
            blokker = bokmerker(blokker)
            blokker = historikk(blokker)
        }
        faner(blokker)
        lesAndreFaner(blokker)
    }

    /** Bokmerker: tre veier med forrige synk som base. Ved 409: hent, flett og prøv én gang til. */
    private fun bokmerker(start: Map<String, SkyBlokk>): Map<String, SkyBlokk> {
        var blokker = start
        repeat(2) {
            val blk = blokker["bokmerker"]
            val fraSky = blk?.data?.let { Innhold.bokmerkerFraJson(Krypto.dekodBlokk(it, nokkel)) }
            // Er blokken borte i Cloud, starter vi på nytt (union), så ingenting slettes lokalt.
            val base = if (fraSky != null) lager.bokmerkeBase() else emptyList()
            val lokal = lager.bokmerker()
            val flettet = Flett.flettBokmerker(lokal, fraSky ?: emptyList(), base)
            if (!Flett.sammeBokmerker(lokal, flettet)) lager.settBokmerker(flettet)

            if (fraSky == null || !Flett.sammeBokmerker(flettet, fraSky)) {
                val data = Krypto.kodBlokk(Innhold.bokmerkerTilJson(flettet), nokkel)
                when (sky.lagre("bokmerker", data, blk?.t)) {
                    is Sky.Lagret.Konflikt -> { blokker = sky.data(); return@repeat }
                    is Sky.Lagret.Ok -> Unit
                }
            }
            lager.settBokmerkeBase(flettet)
            return blokker
        }
        return blokker // fortsatt konflikt: neste runde tar det
    }

    /** Historikk: union etter url, høyst 3000, nyeste først. */
    private fun historikk(start: Map<String, SkyBlokk>): Map<String, SkyBlokk> {
        var blokker = start
        repeat(2) {
            val blk = blokker["historikk"]
            val fraSky = blk?.data?.let { Innhold.historikkFraJson(Krypto.dekodBlokk(it, nokkel)) }
            val lokal = lager.historikk()
            val flettet = Flett.flettHistorikk(lokal, fraSky ?: emptyList())
            val nye = Flett.nyHistorikk(lokal, flettet)
            if (nye.isNotEmpty()) lager.leggTilHistorikk(nye)
            if (fraSky == null || !Flett.sammeHistorikk(flettet, fraSky)) {
                val (data, _) = Flett.kodInnenforGrense({ n -> Innhold.historikkTilJson(flettet.take(n)) }, flettet.size, nokkel)
                when (sky.lagre("historikk", data, blk?.t)) {
                    is Sky.Lagret.Konflikt -> { blokker = sky.data(); return@repeat }
                    is Sky.Lagret.Ok -> Unit
                }
            }
            return blokker
        }
        return blokker
    }

    /** Faner: bare denne enheten skriver sin egen blokk. */
    private fun faner(blokker: Map<String, SkyBlokk>) {
        if (enhet.isEmpty()) return
        val navn = "faner-$enhet"
        val innhold = Flett.lagFaner(lager.aapneFaner(), enhetNavn, naa())
        val signatur = innhold.faner.joinToString("\u0000") { it.tittel + "\u0001" + it.url }
        if (signatur == lager.fanerSist() && blokker[navn] != null) return
        val data = Krypto.kodBlokk(Innhold.fanerTilJson(innhold), nokkel)
        var r = sky.lagre(navn, data, blokker[navn]?.t)
        if (r is Sky.Lagret.Konflikt) r = sky.lagre(navn, data, r.t)
        if (r is Sky.Lagret.Konflikt) return
        lager.settFanerSist(signatur)
    }

    private fun lesAndreFaner(blokker: Map<String, SkyBlokk>) {
        val andre = blokker.mapNotNull { (navn, blk) ->
            if (!navn.startsWith("faner-") || navn == "faner-$enhet" || blk.data == null) return@mapNotNull null
            try {
                val f = Innhold.fanerFraJson(Krypto.dekodBlokk(blk.data, nokkel))
                AndreFaner(navn.removePrefix("faner-"), f.navn.ifEmpty { "Annen enhet" }, if (f.t > 0) f.t else blk.t, f.faner)
            } catch (e: Exception) {
                null // hopp over det vi ikke kan lese
            }
        }.sortedByDescending { it.t }
        lager.settAndreFaner(andre)
    }

    companion object {
        /**
         * Sjekker at nøkkelen kan lese det som allerede ligger i Cloud (samme frase som på de andre enhetene).
         * Kaster [FeilNokkel] hvis ikke. Tom konto = første enhet, alt er lov.
         */
        fun sjekkNokkel(blokker: Map<String, SkyBlokk>, nokkel: ByteArray) {
            val navn = (listOf("bokmerker", "historikk") + blokker.keys.filter { it.startsWith("faner-") })
                .firstOrNull { blokker[it]?.data != null } ?: return
            try {
                Krypto.dekodBlokk(blokker[navn]!!.data!!, nokkel)
            } catch (e: FeilNokkel) {
                throw FeilNokkel("Feil synkfrase. Bruk den samme som på de andre enhetene.")
            }
        }
    }
}
