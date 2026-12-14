package no.kristo.kalender

/* ---------------- Innlimte meldinger i Kalender («GLIMT FORSTÅR») ----------------
 * En SMS eller e-post om en time blir en kort avtale: «Frisørtime – Påhåret Studio Hoff», 📍 «Hoffsveien 4, Skøyen», dato fra
 * meldingen, klokkeslett bare når meldingen sier det, og telefon, avbestilling og hele meldingen i notatet.
 * Serveren gjør det samme (public/js/innlimt-melding.js). Denne kopien er reserven uten nett og forhåndsvisningen før serveren
 * svarer. Fasit for begge: shared/testvektorer/innlimte-meldinger.json (MeldingTest.kt). Ren Kotlin, ingen Android-klasser.
 */

data class KMelding(
    /** Teksten ser ut som en innlimt melding. */
    val melding: Boolean,
    val type: String,
    val label: String,
    /** «Frisørtime – Påhåret Studio Hoff» (høyst ca. 40 tegn). */
    val title: String,
    val business: String?,
    val address: String?,
    val phone: String?,
    val cancel: String?,
    /** Klokkeslettet i meldingen (minutter), eller null: tiden er ikke oppgitt og skal ikke gjettes. */
    val start: Int?,
    val end: Int?,
    /** Telefon, avbestilling og hele meldingen. */
    val note: String,
)

object Melding {
    private fun ci(p: String) = Regex(p, RegexOption.IGNORE_CASE)

    /** (mønster, type, tittel). Mer spesifikke først. */
    private val TYPES: List<Triple<Regex, String, String>> = listOf(
        Triple(ci("eu-?\\s?kontroll|periodisk\\s+kjøretøykontroll|(?<![a-zæøå])pkk(?![a-zæøå])"), "eu-kontroll", "EU-kontroll"),
        Triple(ci("teoriprøve"), "teoriprøve", "Teoriprøve"),
        Triple(ci("førerprøve|oppkjøring"), "førerprøve", "Førerprøve"),
        Triple(ci("blodprøve"), "blodprøve", "Blodprøve"),
        Triple(ci("tannlege|tannklinikk|tannhelse|tannpleier|tannbehandling|dental|kjeveortoped"), "tannlege", "Tannlegetime"),
        Triple(ci("veterinær|dyrlege|dyreklinikk|dyresykehus"), "veterinær", "Veterinærtime"),
        Triple(ci("fotterapeut|fotpleie|fotklinikk"), "fotterapeut", "Fotterapeut"),
        Triple(ci("fysio|kiropraktor|naprapat|osteopat|manuellterapeut"), "fysio", "Fysioterapi"),
        Triple(ci("psykolog"), "psykolog", "Psykologtime"),
        Triple(ci("optiker|synsam|specsavers|interoptik|brilleland"), "optiker", "Optikertime"),
        Triple(ci("massasje|massør"), "massasje", "Massasje"),
        Triple(ci("hudpleie|hudklinikk|hudterapeut|negl|vippe|bryn|ansiktsbehandling"), "hudpleie", "Hudpleie"),
        Triple(ci("vaksin"), "vaksine", "Vaksinasjon"),
        Triple(ci("fastlege|legetime|legekontor|legesenter|legevakt|helsestasjon|poliklinikk|(?<![a-zæøå])legen?(?![a-zæøå])"), "lege", "Legetime"),
        Triple(ci("verksted|bilverksted|bilservice|dekkskift|dekkhotell|hjulskift|mekaniker|(?<![a-zæøå])service\\s+på\\s+bilen|(?<![a-zæøå])bilen\\s+(?:din|deres)(?![a-zæøå])"), "verksted", "Verkstedtime"),
        Triple(ci("fris(?:ø|o)r|hårsalong|salong|klipp|barber|hair|cutters|(?<![a-zæøå])hår|påhår"), "frisør", "Frisørtime"),
    )

    private const val PHONE_P = "(?:\\+47[\\s-]?)?(?<![\\d.:])\\d{2}[\\s-]?\\d{2}[\\s-]?\\d{2}[\\s-]?\\d{2}(?![\\d.:])|(?<![\\d.:])\\d{3}[\\s-]\\d{2}[\\s-]\\d{3}(?![\\d.:])"
    private val PHONE = Regex(PHONE_P)
    private const val STREET = "(?:veien|vegen|vei|veg|gata|gate|gaten|plass|plassen|allé|alle|torg|torget|bakken|stien|kaia|brygge|bryggen|løkka|haugen|ringen|svingen|lia)"
    private val NOT_PLACE = ci("^(?:kl|klokka|klokken|i|på|den|og|til|fra|om|for|med|hos|kan|er|ved|etter|før|mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag|neste|tlf|telefon|vi|du|dere|husk|velkommen|avtale|time|timen|hilsen|mvh)$")
    private val NOISE = ci("^(?:nb\\b|nb!|obs\\b|obs!|viktig|husk|merk\\b|ps\\b|unngå gebyr|avbestill|avbestilling|endring|svar\\s+stopp|ring\\s+oss|tlf|telefon)|kan ikke besvares|unngå gebyr|gebyr|(^|[^a-zæøå])avbestill|ikke møtt|svar\\s+(?:stopp|ja|nei)\\b")
    private val KEEP_UPPER = setOf("AS", "ASA", "DA", "ANS", "SA", "BA", "AB", "OUS", "UNN", "NAV", "DNB")

    fun clean(s: String): String = s.replace(Regex("\\s+"), " ").trim()
    private fun cap(s: String) = s.replaceFirstChar { it.uppercase() }
    fun sentences(text: String): List<String> = text.replace("\r\n", "\n").replace(Regex("(?<=[.!?])\\s+"), "\n").split("\n").map(::clean).filter { it.isNotEmpty() }

    /** Hele tolkningen. */
    fun tolk(text: String): KMelding {
        val orig = text.replace("\r\n", "\n").trim()
        val lo = orig.lowercase()
        val business = avsender(orig)
        val kind = business?.let { b -> TYPES.firstOrNull { it.first.containsMatchIn(b.lowercase()) } } ?: TYPES.firstOrNull { it.first.containsMatchIn(lo) }
        val label = kind?.third ?: ""
        val tid = klokkeslett(orig)
        val tlf = telefon(orig)
        val avb = avbestilling(orig)
        val lines = listOfNotNull(tlf?.let { "Tlf: $it" }, avb?.let { "Avbestilling: $it" })
        val note = if (lines.isEmpty()) orig else lines.joinToString("\n") + "\n\n" + orig
        return KMelding(erMelding(orig), kind?.second ?: "annet", label, tittel(label, business), business, adresse(orig), tlf, avb, tid?.first, tid?.second, note)
    }

    /** Ser teksten ut som en innlimt melding (SMS, e-post, påminnelse)? */
    fun erMelding(text: String): Boolean {
        val t = clean(text)
        if (t.length < 50) return false
        val lo = t.lowercase()
        var score = 0
        if (t.length >= 80) score++
        if (sentences(text).size >= 2) score++
        if (ci("(?<![a-zæøå])(hilsen|mvh|m\\.v\\.h)(?![a-zæøå])").containsMatchIn(lo)) score++
        if (ci("(?<![a-zæøå])(tlf|telefon|tel|ring\\s+oss)(?![a-zæøå])").containsMatchIn(lo) || PHONE.containsMatchIn(t)) score++
        if (ci("minner\\s+(?:deg\\s+|dere\\s+)?om|påminnelse|velkommen\\s+til|du\\s+har\\s+(?:en\\s+)?(?:time|avtale)|bekreft(?:else|er)").containsMatchIn(lo)) score++
        if (ci("(?<![a-zæøå])(avtale|avtalen|time|timen|timeavtale|bestilt|booket|booking)(?![a-zæøå])").containsMatchIn(lo)) score++
        if (ci("avbestill|avlys|kan\\s+ikke\\s+besvares|svar\\s+(?:ja|nei|stopp)|gebyr").containsMatchIn(lo)) score++
        if (Regex("(?:(?<![\\p{L}])[A-ZÆØÅ]{2,}(?![\\p{L}])[\\s,.!:]+){3,}").containsMatchIn(t)) score++
        return score >= 3
    }

    /** Klokkeslettet meldingen faktisk sier, som (start, slutt) i minutter. Telefonnumre teller ikke. */
    fun klokkeslett(text: String): Pair<Int, Int?>? {
        val t = " " + clean(text.replace(PHONE, " ")) + " "
        fun ok(h: Int, m: Int) = h in 0..23 && m in 0..59
        ci("(?:kl\\.?|klokka|klokken)?\\s*(?<![\\d.:])(\\d{1,2})[:.](\\d{2})\\s*(?:-|–|—|til)\\s*(\\d{1,2})[:.](\\d{2})(?![\\d.:])").find(t)?.let { m ->
            val (a, b, c, d) = m.destructured
            if (ok(a.toInt(), b.toInt()) && ok(c.toInt(), d.toInt()) && (m.value.contains(':') || ci("kl|klokk").containsMatchIn(m.value) || b.toInt() > 12))
                return a.toInt() * 60 + b.toInt() to c.toInt() * 60 + d.toInt()
        }
        ci("(?<![a-zæøå])(?:kl\\.?|klokka|klokken)\\s*(\\d{1,2})(?:[:.](\\d{2}))?(?!\\d)").find(t)?.let { m ->
            val a = m.groupValues[1].toInt(); val b = m.groupValues[2].ifEmpty { "0" }.toInt()
            if (ok(a, b)) return a * 60 + b to null
        }
        Regex("(?<![\\d.:])(\\d{1,2}):(\\d{2})(?![\\d:])").find(t)?.let { m ->
            val a = m.groupValues[1].toInt(); val b = m.groupValues[2].toInt()
            if (ok(a, b)) return a * 60 + b to null
        }
        for (m in Regex("(?<![\\d.:])(\\d{1,2})\\.(\\d{2})(?![\\d.:]|\\.\\d)").findAll(t)) {
            val a = m.groupValues[1].toInt(); val b = m.groupValues[2].toInt()
            if (b > 12 && ok(a, b)) return a * 60 + b to null
        }
        return null
    }

    /** Adressen i meldingen («Hoffsveien 4, Skøyen»), eller null. */
    fun adresse(text: String): String? {
        val one = text.replace("\r\n", "\n").replace(Regex("[ \\t]+"), " ")
        ci("(?:^|[^\\p{L}])(?:ny\\s+)?(?:adresse|adressen|oppmøtested|oppmøte|møtested)(?:\\s+er|\\s+blir|\\s*:)\\s*([^\\n;!?]+?)(?=\\s*(?:\\n|;|[.!?](?:\\s|$)|$))").find(one)?.let { m ->
            val a = tidy(m.groupValues[1])
            if (a != null && !PHONE.containsMatchIn(a)) return a
        }
        val st = ci("(?<![\\p{L}])([\\p{L}][\\p{L}.-]*$STREET(?:\\s+[\\p{L}]+)?)\\s+(\\d{1,4}(?:\\s?[A-Za-z](?![\\p{L}]))?)(?![\\d:]|\\.\\d)(?:\\s*,?\\s*(\\d{4}\\s+)?([\\p{L}][\\p{L}-]+)(?=\\s*(?:[.,;!?\\n]|$)))?").find(one) ?: return null
        val g = st.groupValues
        val city = if (g[4].isNotEmpty() && !NOT_PLACE.matches(g[4])) ", " + (if (g[3].isEmpty()) "" else g[3].trim() + " ") + g[4] else ""
        return tidy(g[1] + " " + g[2] + city)
    }

    private fun tidy(s: String): String? {
        var a = clean(s).replace(Regex("[\\s,.:;–-]+$"), "")
        if (a.isEmpty()) return null
        Regex("^(.+?\\s\\d{1,4}(?:\\s?[A-Za-z](?![\\p{L}]))?)(?:\\s*,\\s*|\\s+)(?:(\\d{4})\\s+)?([\\p{L}][\\p{L}-]+(?:\\s[\\p{L}][\\p{L}-]+)?)$").find(a)?.let { m ->
            if (!NOT_PLACE.matches(m.groupValues[3].split(" ").first())) a = m.groupValues[1].trim() + ", " + (if (m.groupValues[2].isEmpty()) "" else m.groupValues[2] + " ") + m.groupValues[3]
        }
        a = a.split(",").map { it.trim() }.filter { it.isNotEmpty() }
            .joinToString(", ") { p -> if (p == p.uppercase() && Regex("[A-ZÆØÅ]{2}").containsMatchIn(p)) niceCase(p) else cap(p) }
        return if (a.length > 80) a.take(80).trim() else a
    }

    /** Telefonnummeret («22 49 01 73»), eller null. */
    fun telefon(text: String): String? = PHONE.find(text)?.value?.let(::clean)

    /** Setningene om avbestilling eller gebyr, eller null. */
    fun avbestilling(text: String): String? {
        val s = sentences(text).filter { ci("avbestill|avlys|gebyr|ikke\\s+møtt").containsMatchIn(it) }
        if (s.isEmpty()) return null
        val out = s.map { clean(it.replace(PHONE, "").replace(ci("(?:^|\\s)(?:på\\s+)?(?:tlf|telefon)\\.?\\s*$"), "")) }.filter { it.isNotEmpty() }.joinToString(" ")
        if (out.isEmpty()) return null
        return cap(if (Regex("[.!?]$").containsMatchIn(out)) out else "$out.")
    }

    /** Navnet på stedet: signaturen («Hilsen X», «Mvh X»), «fra X» eller «hos X». */
    fun avsender(text: String): String? {
        val orig = text.replace("\r\n", "\n")
        var found: String? = null
        for (m in ci("(?:^|[\\s.!?,;])(med\\s+vennlig\\s+hilsen|vennlig\\s+hilsen|beste\\s+hilsen|hilsen\\s+fra|hilsen|mvh|m\\.v\\.h\\.?)(?![a-zæøå])\\.?[\\s,:]*").findAll(orig)) {
            cleanName(orig.substring(m.range.last + 1))?.let { found = it }
        }
        if (found == null) ci("(?:påminnelse|melding|sms|varsel|beskjed|hilsen|time|timebekreftelse|bekreftelse)\\s+fra\\s+([^\\n:,!?()]{2,50})").find(orig)?.let { m ->
            found = cleanName(m.groupValues[1].replace(ci("\\s+(?:kl|på|den|om|i|til|for)(?![a-zæøå]).*$"), ""))
        }
        if (found == null) Regex("(?<![\\p{L}])hos\\s+([A-ZÆØÅ][\\p{L}.&'-]*(?:\\s+[A-ZÆØÅ][\\p{L}.&'-]*){0,4})").find(orig)?.let { m ->
            found = m.groupValues[1].replace(Regex("[.,]+$"), "")
        }
        return found?.takeIf { it.isNotEmpty() }?.let(::niceCase)
    }

    private fun cleanName(s: String): String? {
        val first = s.split(ci("\\n|[.!?](?:\\s|$)|\\s(?:tlf|telefon|tel|ring)\\b|\\s+-\\s+|[,;]")).firstOrNull() ?: ""
        val n = clean(first.replace(PHONE, "")).replace(Regex("[\\s,.:;–-]+$"), "").trim()
        if (n.length < 2 || n.length > 50 || n.split(" ").size > 6) return null
        if (!Regex("^[A-ZÆØÅ0-9]").containsMatchIn(n) || ci("^(?:oss|meg|deg|dere|seg|vi|dem)$").matches(n) || Regex("^\\d+$").matches(n)) return null
        if (NOISE.containsMatchIn(n) || PHONE.containsMatchIn(n) || ci("^(?:ny\\s+)?adresse\\b").containsMatchIn(n)) return null
        return n
    }

    /** «PÅHÅRET Studio Hoff» → «Påhåret Studio Hoff». */
    fun niceCase(name: String): String {
        val out = Regex("[\\p{L}0-9]+").replace(clean(name)) { m ->
            val w = m.value
            val letters = w.filter { it.isLetter() }
            if (letters.length < 2 || letters != letters.uppercase() || w in KEEP_UPPER) w else w.take(1) + w.drop(1).lowercase()
        }
        return cap(out)
    }

    /** «Frisørtime» + «Påhåret Studio Hoff» → «Frisørtime – Påhåret Studio Hoff», høyst ca. 40 tegn. */
    fun tittel(label: String, business: String?): String {
        if (business.isNullOrBlank()) return label.ifEmpty { "Avtale" }
        if (label.isEmpty()) return kort(business, 40)
        return label + " – " + kort(business, maxOf(12, 40 - label.length - 3))
    }

    private fun kort(s: String, max: Int): String {
        val t = clean(s)
        if (t.length <= max) return t
        var out = ""
        for (w in t.split(" ")) { val next = if (out.isEmpty()) w else "$out $w"; if (next.length > max - 1) break; out = next }
        return out.ifEmpty { t.take(max - 1) } + "…"
    }

    fun hm(m: Int): String = "%02d:%02d".format(m / 60, m % 60)
}
