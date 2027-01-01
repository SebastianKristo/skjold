package no.kristo.finanshub

import android.content.Context
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import no.kristo.felles.android.Installasjon
import no.kristo.felles.nett.DeltDomene
import no.kristo.felles.nett.Domenebok

/*
 * Skjold-domenet skrives én gang per enhet (DeltDomene.kt i :felles). Appen husker serveradressen (AccountStore), og domenet i den
 * er delen etter «os.». Andre adresser (egen vert, port, lokalt nett) kan ikke deles og blir i appen.
 */

@Volatile private var bok: Domenebok? = null

/** Kallene på boka skal gå utenfor hovedtråden. */
internal fun domenebok(ctx: Context): Domenebok = bok ?: synchronized(SkjoldLogin) {
    bok ?: AccountStore(ctx.applicationContext).let { lager ->
        Installasjon.bok(ctx, object : Domenebok.Lager {
            override var eget: String
                get() = lager.lastServer()
                set(v) = lager.rememberServer(v)
            override var sett: String?
                get() = lager.deltSett()
                set(v) = lager.rememberDeltSett(v)
        }, Installasjon::domeneI, Installasjon::adresse)
    }.also { bok = it }
}

/** Leser det delte domenet, høyst to sekunder. En innlogging som pågår, og kontoer som er innlogget, beholder serveren sin. */
internal fun AppViewModel.lesDomene(ferdig: () -> Unit = {}) {
    viewModelScope.launch {
        withContext(Dispatchers.IO) { runCatching { domenebok(getApplication()).oppdater { loggedIn || busy || pending != null || SkjoldLogin.busy } } }
        ferdig()
    }
}

/** Brukeren skrev en serveradresse på innloggingen. Den lagres før [neste]. */
internal fun AppViewModel.skrivServer(server: String, neste: () -> Unit) {
    viewModelScope.launch {
        withContext(Dispatchers.IO) { runCatching { domenebok(getApplication()).skriv(server) } }
        neste()
    }
}

/** Det brukeren skrev i domenefeltet, som serveradresse. Null når det verken er et domene eller en IP-adresse eller vert med port. */
internal fun serverFraDomene(tekst: String): String? {
    DeltDomene.delbart(tekst)?.let { return Installasjon.adresse(it) }
    val t = tekst.trim()
    val vert = t.lowercase().removePrefix("https://").removePrefix("http://").removeSuffix("/")
    val ip = Regex("[0-9]{1,3}(\\.[0-9]{1,3}){3}(:[0-9]{1,5})?")
    val medPort = Regex("[a-z0-9]([a-z0-9.-]*[a-z0-9])?:[0-9]{1,5}")
    return if (ip.matches(vert) || medPort.matches(vert)) Api.normalizeServer(t) else null
}
