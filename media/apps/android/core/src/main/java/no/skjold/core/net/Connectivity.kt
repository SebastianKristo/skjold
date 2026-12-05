package no.skjold.core.net

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import no.skjold.core.model.UserPreferences

/** Wraps [ConnectivityManager]: online state and metered/cellular detection. */
class Connectivity(context: Context) {
    private val cm = context.getSystemService(ConnectivityManager::class.java)

    private val _online = MutableStateFlow(computeOnline())
    val online: StateFlow<Boolean> = _online.asStateFlow()

    private val onlineListeners = mutableListOf<() -> Unit>()
    private val networkChangeListeners = mutableListOf<() -> Unit>()

    /** Nettet vi står på: nettverket og transportene (Wi-Fi, kabel, mobil). Endres når Wi-Fi byttes eller faller ut. */
    @Volatile private var lastNetwork: Network? = null
    @Volatile private var lastTransports: Set<Int>? = null
    @Volatile private var seenFirst = false

    init {
        runCatching {
            cm.registerDefaultNetworkCallback(object : ConnectivityManager.NetworkCallback() {
                override fun onAvailable(network: Network) {
                    val was = _online.value
                    _online.value = true
                    if (!was) synchronized(onlineListeners) { onlineListeners.toList() }.forEach { it() }
                    // Første nett ved oppstart er ingen endring (oppstarten sjekker rutene selv).
                    val changed = seenFirst && network != lastNetwork
                    seenFirst = true
                    lastNetwork = network
                    if (changed) {
                        lastTransports = null
                        notifyNetworkChanged()
                    }
                }

                override fun onLost(network: Network) {
                    _online.value = computeOnline()
                }

                override fun onCapabilitiesChanged(network: Network, caps: NetworkCapabilities) {
                    _online.value = caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                    val transports = TRANSPORTS.filter { caps.hasTransport(it) }.toSet()
                    val before = lastTransports
                    lastTransports = transports
                    if (before != null && before != transports && network == lastNetwork) notifyNetworkChanged()
                }
            })
        }
    }

    fun addOnlineListener(listener: () -> Unit) {
        synchronized(onlineListeners) { onlineListeners += listener }
    }

    /** Lokal forbindelse (ServerRoutes): kalles når nettet endres – nytt Wi-Fi, kabel inn/ut, over på mobilnett. */
    fun addNetworkChangeListener(listener: () -> Unit) {
        synchronized(networkChangeListeners) { networkChangeListeners += listener }
    }

    private fun notifyNetworkChanged() {
        synchronized(networkChangeListeners) { networkChangeListeners.toList() }.forEach { it() }
    }

    /** Mobilnett uten Wi-Fi og kabel: lokal forbindelse hopper over de lokale adressene. */
    fun isCellularOnly(): Boolean {
        val caps = cm.getNetworkCapabilities(cm.activeNetwork) ?: return false
        if (caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) || caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)) return false
        return caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)
    }

    /** En VPN bærer trafikken. Brukes bare i forklaringen om lokal forbindelse (en VPN kan stenge for hjemmenettet). */
    fun isVpn(): Boolean {
        val caps = cm.getNetworkCapabilities(cm.activeNetwork) ?: return false
        return caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN)
    }

    /** Det lokale IPv4-nettet (Wi-Fi eller kabel) å lete etter serveren i (LocalDiscovery). */
    fun localSubnet(): LocalDiscovery.Subnet? = runCatching { LocalDiscovery.currentSubnet(cm) }.getOrNull()

    private fun computeOnline(): Boolean {
        val caps = cm.getNetworkCapabilities(cm.activeNetwork) ?: return false
        return caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
    }

    val isOnline: Boolean get() = computeOnline()

    /** Cellular or otherwise metered connection → use the "mobile data" quality preference. */
    fun isMetered(): Boolean {
        val caps = cm.getNetworkCapabilities(cm.activeNetwork) ?: return cm.isActiveNetworkMetered
        if (caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)) return true
        if (caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)) return false
        return !caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED)
    }

    private companion object {
        val TRANSPORTS = listOf(
            NetworkCapabilities.TRANSPORT_WIFI,
            NetworkCapabilities.TRANSPORT_ETHERNET,
            NetworkCapabilities.TRANSPORT_CELLULAR,
            NetworkCapabilities.TRANSPORT_VPN,
        )
    }

    /** @param viaInternet server reached via Cloudflare/internet (`isRemote`) → mobile data preference too. */
    fun preferredQuality(prefs: UserPreferences?, viaInternet: Boolean = false): String {
        val p = prefs ?: UserPreferences()
        return if (viaInternet || isMetered()) p.qualityCellular else p.qualityWifi
    }
}
