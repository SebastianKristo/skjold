package no.kristo.skjold.nettleser.motor

import android.content.Context
import android.util.Log
import org.mozilla.geckoview.ContentBlocking
import org.mozilla.geckoview.GeckoRuntime
import org.mozilla.geckoview.GeckoRuntimeSettings

/**
 * Motoren: GeckoView fra Mozilla (Firefox-motoren). Det finnes én GeckoRuntime per prosess.
 *
 * Personvernet følger skrivebordsversjonen (nettleser/firefox/skjold.cfg og policies.json):
 * streng sporingsbeskyttelse, oppdelte informasjonskapsler, fjerning av sporingsparametre, Global Privacy Control,
 * beskyttelse mot fingeravtrykk (FPP) med de samme unntakene, bare HTTPS, kryptert DNS via Quad9 og mørkt innhold.
 *
 * GeckoView endrer API-et sitt litt fra versjon til versjon. Det som er nytt eller har skiftet navn, settes derfor
 * med refleksjon: finnes ikke innstillingen i GeckoView-versjonen appen er bygget med, hoppes den over, og
 * Innstillinger → Personvern viser hva som faktisk er slått på ([aktivt]).
 */
object Motor {
    private const val LOGG = "Bifrost"

    /** Samme unntak som skjold.cfg: tema, tidssone, språk og spørsmålet om canvas. */
    const val FPP_UNNTAK = "+AllTargets,-CSSPrefersColorScheme,-JSDateTimeUTC,-JSLocale,-CanvasImageExtractionPrompt"
    const val DNS = "https://dns.quad9.net/dns-query"

    @Volatile private var runtime: GeckoRuntime? = null

    /** Hva som ble slått på i motoren (vises i Innstillinger). Nøkkel = det brukeren ser, verdi = om det virket. */
    val aktivt = linkedMapOf<String, Boolean>()

    fun hent(ctx: Context): GeckoRuntime =
        runtime ?: synchronized(this) { runtime ?: lag(ctx.applicationContext).also { runtime = it } }

    private fun lag(ctx: Context): GeckoRuntime {
        aktivt.clear()

        // ---------- sporing og informasjonskapsler ----------
        val blokkering = ContentBlocking.Settings.Builder()
        val streng = konstant(ContentBlocking.AntiTracking::class.java, "STRICT")
            ?: (ContentBlocking.AntiTracking.DEFAULT or ContentBlocking.AntiTracking.FINGERPRINTING or ContentBlocking.AntiTracking.CRYPTOMINING)
        val epost = konstant(ContentBlocking.AntiTracking::class.java, "EMAIL") ?: 0
        blokkering.antiTracking(streng or epost)
        aktivt["Streng sporingsbeskyttelse"] = true
        aktivt["Blokkerer sporing i e-post"] = epost != 0
        // 5 = avvis sporere og del opp tredjeparts informasjonskapsler (Total Cookie Protection), som på Mac/PC.
        blokkering.cookieBehavior(ContentBlocking.CookieBehavior.ACCEPT_FIRST_PARTY_AND_ISOLATE_OTHERS)
        sett(blokkering, "cookieBehaviorPrivateMode", ContentBlocking.CookieBehavior.ACCEPT_FIRST_PARTY_AND_ISOLATE_OTHERS)
        aktivt["Informasjonskapsler delt opp per nettsted"] = true
        konstant(ContentBlocking.EtpLevel::class.java, "STRICT")?.let { sett(blokkering, "enhancedTrackingProtectionLevel", it) }
        sett(blokkering, "strictSocialTrackingProtection", true)
        aktivt["Fjerner sporingsparametre fra adresser"] =
            sett(blokkering, "queryParameterStrippingEnabled", true) and
            sett(blokkering, "queryParameterStrippingPrivateBrowsingEnabled", true)
        sett(blokkering, "emailTrackerBlockingPrivateMode", true)

        // ---------- motoren ----------
        val b = GeckoRuntimeSettings.Builder()
            .contentBlocking(blokkering.build())
            .javaScriptEnabled(true)
            .remoteDebuggingEnabled(false)
            .consoleOutput(false)
            .aboutConfigEnabled(false)
            .locales(arrayOf("nb-NO", "nb", "no", "nn-NO", "en-US", "en"))

        // Bare HTTPS (sider uten kryptering må godkjennes først).
        aktivt["Bare HTTPS"] = konstant(GeckoRuntimeSettings::class.java, "HTTPS_ONLY")?.let { sett(b, "allowInsecureConnections", it) } ?: false

        // Beskyttelse mot fingeravtrykk (FPP): tilfeldig støy i canvas og mer, også i private faner.
        aktivt["Beskyttelse mot fingeravtrykk"] =
            sett(b, "fingerprintingProtection", true) and sett(b, "fingerprintingProtectionPrivateBrowsing", true)
        sett(b, "fingerprintingProtectionOverrides", FPP_UNNTAK)

        aktivt["Global Privacy Control"] = sett(b, "globalPrivacyControlEnabled", true) or sett(b, "globalPrivacyControl", true)

        // Kryptert DNS (Quad9), med vanlig DNS som reserve hvis Quad9 ikke svarer (TRR_MODE_FIRST).
        aktivt["Kryptert DNS (Quad9)"] =
            sett(b, "trustedRecursiveResolverUri", DNS) and
            sett(b, "trustedRecursiveResolverMode", konstant(GeckoRuntimeSettings::class.java, "TRR_MODE_FIRST") ?: 2)

        // Mørkt tema for nettsidene, som skrivebordsversjonen.
        konstant(GeckoRuntimeSettings::class.java, "COLOR_SCHEME_DARK")?.let { sett(b, "preferredColorScheme", it) }

        // Ingen innebygd lagring av passord (det gjøres i passordbehandleren din).
        sett(b, "loginAutofillEnabled", false)

        Log.i(LOGG, "Motoren: $aktivt")
        return GeckoRuntime.create(ctx, b.build())
    }

    /** Leser en int-konstant (public static final int) med refleksjon, eller null hvis den ikke finnes. */
    private fun konstant(klasse: Class<*>, navn: String): Int? =
        try { klasse.getField(navn).getInt(null) } catch (e: Exception) { null }

    /** Kaller `byggeren.navn(verdi)` hvis metoden finnes. Gir true når det gikk. */
    private fun sett(byggeren: Any, navn: String, verdi: Any): Boolean {
        val type: Class<*> = when (verdi) {
            is Boolean -> java.lang.Boolean.TYPE
            is Int -> Integer.TYPE
            else -> verdi.javaClass
        }
        return try {
            byggeren.javaClass.getMethod(navn, type).invoke(byggeren, verdi)
            true
        } catch (e: Exception) {
            Log.w(LOGG, "GeckoView har ikke $navn – hoppes over")
            false
        }
    }
}
