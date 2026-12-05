package no.skjold.core.net

import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.cancelChildren
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.joinAll
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit
import no.skjold.core.model.SystemInfo
import java.net.Inet4Address

/**
 * Finner serveren på hjemmenettet når serveren selv ikke kjenner sin lokale adresse. Det skjer typisk i Docker på
 * Unraid (bridge-modus): containeren ser bare 172.17.x, og lærer LAN-adressen først når noen åpner Skjold på
 * http://<lan-ip>:<port>. Brukes alltid domenet, får appen ingen lokal adresse fra `/api/system/endpoints`.
 *
 * Da spør appen hver adresse i sitt eget /24-nett på serverporten (7979 og portene den kjenner fra før) om
 * `/api/system/info`, uten token, og godtar bare et svar med samme `serverId` som serveren den er logget inn på. Når
 * appen deretter bruker adressen, lærer serveren den også (Host-headeren), så web og de andre klientene får den.
 * Samme løsning som på Apple (LocalDiscovery.swift).
 */
object LocalDiscovery {
    /**
     * @param key navnet på nettet (for å huske at vi alt har lett her), f.eks. «wlan0 192.168.1.0/24».
     * @param hosts adressene å spørre (uten vår egen), i rekkefølge.
     */
    data class Subnet(val key: String, val hosts: List<String>)

    /** Standardporten til Skjold Media. */
    const val DEFAULT_PORT = 7979

    /** Høyst så mange spørsmål samtidig. */
    const val WIDTH = 48

    /**
     * Det lokale IPv4-nettet appen står på: Wi-Fi eller kabel med privat adresse. Ikke mobilnett og ikke VPN-grensesnitt
     * (med VPN på letes det likevel på Wi-Fi-nettet under). Større nett enn /24 begrenses til vår egen /24.
     */
    fun currentSubnet(cm: ConnectivityManager): Subnet? {
        // Det aktive nettet først; er det en VPN, finnes Wi-Fi/kabel blant de andre.
        @Suppress("DEPRECATION")
        val networks = (listOfNotNull(cm.activeNetwork) + cm.allNetworks.toList()).distinct()
        for (network in networks) {
            val caps = cm.getNetworkCapabilities(network) ?: continue
            if (caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) continue
            if (caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)) continue
            if (!caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) &&
                !caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)
            ) continue
            val props = cm.getLinkProperties(network) ?: continue
            val name = props.interfaceName ?: "lan"
            for (link in props.linkAddresses) {
                val address = link.address as? Inet4Address ?: continue
                if (address.isLoopbackAddress || address.isLinkLocalAddress) continue
                val text = address.hostAddress ?: continue
                val value = parseIpv4(text) ?: continue
                if (!isPrivate(value)) continue
                subnet(name, text, link.prefixLength)?.let { return it }
            }
        }
        return null
    }

    /** Ren hjelper (testbar): adressene i nettet til [address] med [prefixLength], høyst /24, uten [address] selv. */
    fun subnet(name: String, address: String, prefixLength: Int): Subnet? {
        val ip = parseIpv4(address) ?: return null
        val prefix = prefixLength.coerceIn(24, 32)
        val mask = (0xFFFF_FFFFL shl (32 - prefix)) and 0xFFFF_FFFFL
        val network = ip and mask
        val broadcast = network or (mask.inv() and 0xFFFF_FFFFL)
        if (broadcast <= network + 1) return null
        val hosts = ((network + 1) until broadcast).filter { it != ip }.map { text(it) }
        return Subnet("$name ${text(network)}/$prefix", hosts)
    }

    /** Portene å prøve: 7979 og portene i adressene appen kjenner (innskrevet eller lokale). Ikke 80/443, høyst 3. */
    fun ports(urls: List<String?>): List<Int> {
        val ports = mutableListOf(DEFAULT_PORT)
        for (url in urls.filterNotNull()) {
            val port = runCatching { java.net.URI(url).port }.getOrNull() ?: continue
            if (port <= 0 || port == 80 || port == 443 || port in ports) continue
            ports += port
        }
        return ports.take(3)
    }

    /**
     * Spør adressene (høyst [width] samtidig) og gir den første som svarer med riktig [serverId]. Resten avbrytes.
     * [probe] gir `/api/system/info` fra en adresse, eller null.
     */
    suspend fun scan(
        hosts: List<String>,
        ports: List<Int>,
        serverId: String,
        width: Int = WIDTH,
        probe: suspend (String) -> SystemInfo?,
    ): Pair<String, SystemInfo>? {
        val targets = ports.flatMap { port -> hosts.map { "http://$it:$port" } }
        if (targets.isEmpty()) return null
        return coroutineScope {
            val hit = CompletableDeferred<Pair<String, SystemInfo>?>()
            val gate = Semaphore(width)
            val jobs = targets.map { url ->
                launch(Dispatchers.IO) {
                    gate.withPermit {
                        // Treff alt: ikke spør flere.
                        if (!hit.isCompleted) {
                            val info = probe(url)
                            if (info != null && info.serverId == serverId) hit.complete(url to info)
                        }
                    }
                }
            }
            // Alle svarte uten treff.
            launch {
                jobs.joinAll()
                hit.complete(null)
            }
            val result = hit.await()
            coroutineContext.cancelChildren()
            result
        }
    }

    /** 10/8, 172.16/12 og 192.168/16. */
    fun isPrivate(address: Long): Boolean {
        val a = (address shr 24) and 0xFF
        val b = (address shr 16) and 0xFF
        return a == 10L || (a == 172L && b in 16L..31L) || (a == 192L && b == 168L)
    }

    /** «192.168.1.20» → tall, eller null. */
    fun parseIpv4(text: String): Long? {
        val parts = text.trim().split('.')
        if (parts.size != 4) return null
        var value = 0L
        for (part in parts) {
            val n = part.toIntOrNull() ?: return null
            if (n !in 0..255) return null
            value = (value shl 8) or n.toLong()
        }
        return value
    }

    fun text(address: Long): String =
        "${(address shr 24) and 0xFF}.${(address shr 16) and 0xFF}.${(address shr 8) and 0xFF}.${address and 0xFF}"
}
