package expo.modules.klanglan

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.net.wifi.WifiNetworkSpecifier
import android.os.Build
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.os.Handler
import android.os.Looper
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.InetAddress
import java.net.SocketTimeoutException
import kotlin.concurrent.thread

/**
 * Finn Skjold-enhetene og Lyrion på nettet appen er på (som Cast og Spotify Connect), ikke bare på serverens nett.
 * - NsdManager (mDNS): Skjold-enhetene annonserer _kipultamp._tcp (port 8765), Lyrion _slimhttp._tcp når den har mDNS.
 * - Lyrions egen UDP-oppdagelse: kringkast «eIPAD\0NAME\0JSON\0» på port 3483 og les TLV-svaret (NAME og JSON-port).
 */
class KlangLanModule : Module() {
  private var frigjor: (() -> Unit)? = null

  override fun definition() = ModuleDefinition {
    Name("KlangLan")

    AsyncFunction("bliMed") { ssid: String, passord: String, promise: Promise ->
      val cm = appContext.reactContext?.getSystemService(ConnectivityManager::class.java)
      if (cm == null || Build.VERSION.SDK_INT < 29 || !ssid.startsWith("Skjold-oppsett-")) {
        promise.reject("NETT", "Velg oppsettnettet i Wi-Fi-innstillingene.", null)
      } else {
        val main = Handler(Looper.getMainLooper())
        main.post {
          frigjor?.invoke()
          var aktiv = true
          var svart = false
          val cb = object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(network: Network) {
              if (!aktiv || svart) return
              if (!runCatching { cm.bindProcessToNetwork(network) }.getOrDefault(false)) {
                frigjor?.invoke()
                return
              }
              svart = true
              promise.resolve(true)
            }
            override fun onLost(network: Network) { if (aktiv) frigjor?.invoke() }
            override fun onUnavailable() { if (aktiv) frigjor?.invoke() }
          }
          frigjor = {
            aktiv = false
            frigjor = null
            runCatching { cm.unregisterNetworkCallback(cb) }
            if (svart) runCatching { cm.bindProcessToNetwork(null) }
            else promise.reject("NETT", "Kunne ikke koble til oppsettnettet.", null)
            Unit
          }
          try {
            val spec = WifiNetworkSpecifier.Builder().setWpa2Passphrase(passord)
            if (ssid == "Skjold-oppsett-") {
              spec.setSsidPattern(android.os.PatternMatcher(ssid, android.os.PatternMatcher.PATTERN_PREFIX))
            } else spec.setSsid(ssid)
            val wifi = spec.build()
            val request = NetworkRequest.Builder().addTransportType(NetworkCapabilities.TRANSPORT_WIFI)
              .removeCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET).setNetworkSpecifier(wifi).build()
            cm.requestNetwork(request, cb, main, 45000)
          } catch (_: Exception) { frigjor?.invoke() }
        }
      }
    }
    AsyncFunction("forlat") { promise: Promise ->
      Handler(Looper.getMainLooper()).post { frigjor?.invoke(); promise.resolve(true) }
      Unit
    }
    OnDestroy { Handler(Looper.getMainLooper()).post { frigjor?.invoke() }; Unit }

    AsyncFunction("browse") { types: List<String>, ms: Int, promise: Promise ->
      val ctx = appContext.reactContext
      if (ctx == null) {
        promise.resolve(emptyList<Map<String, Any>>())
      } else {
        NsdSok(ctx, types, ms.coerceIn(500, 10_000).toLong()) { promise.resolve(it) }.start()
      }
    }

    AsyncFunction("ssdp") { ms: Int, promise: Promise ->
      thread(name = "skjold-upnp") { promise.resolve(finnSpillere(ms.coerceIn(500, 5000))) }
    }

    AsyncFunction("udpLyrion") { ms: Int, promise: Promise ->
      thread(name = "skjold-lyrion-udp") { promise.resolve(udpLyrion(ms.coerceIn(300, 5_000))) }
    }
  }
}

/** Ett søk: én NSD-søker per type, og oppslag (resolve) ett om gangen (eldre Android takler ikke flere samtidig). */
private class NsdSok(ctx: Context, private val types: List<String>, private val ms: Long, private val ferdig: (List<Map<String, Any>>) -> Unit) {
  private val nsd = ctx.getSystemService(Context.NSD_SERVICE) as NsdManager
  private val lock = Any()
  private val lyttere = mutableListOf<NsdManager.DiscoveryListener>()
  private val ko = ArrayDeque<NsdServiceInfo>()
  private val sett = mutableSetOf<String>()
  private val funnet = mutableListOf<Map<String, Any>>()
  private var slaarOpp = false
  private var slutt = false

  fun start() {
    for (t in types) {
      val l = object : NsdManager.DiscoveryListener {
        override fun onDiscoveryStarted(serviceType: String) {}
        override fun onDiscoveryStopped(serviceType: String) {}
        override fun onStartDiscoveryFailed(serviceType: String, errorCode: Int) {}
        override fun onStopDiscoveryFailed(serviceType: String, errorCode: Int) {}
        override fun onServiceLost(serviceInfo: NsdServiceInfo) {}
        override fun onServiceFound(serviceInfo: NsdServiceInfo) {
          synchronized(lock) {
            val key = "${serviceInfo.serviceType}|${serviceInfo.serviceName}"
            if (slutt || !sett.add(key)) return
            ko.addLast(serviceInfo)
          }
          nesteOppslag()
        }
      }
      try {
        nsd.discoverServices(t, NsdManager.PROTOCOL_DNS_SD, l)
        lyttere.add(l)
      } catch (e: Exception) {
        // typen er ugyldig eller NSD er ikke tilgjengelig
      }
    }
    Handler(Looper.getMainLooper()).postDelayed({ avslutt() }, ms)
  }

  @Suppress("DEPRECATION")
  private fun nesteOppslag() {
    val info: NsdServiceInfo
    synchronized(lock) {
      if (slutt || slaarOpp || ko.isEmpty()) return
      slaarOpp = true
      info = ko.removeFirst()
    }
    try {
      nsd.resolveService(info, object : NsdManager.ResolveListener {
        override fun onResolveFailed(serviceInfo: NsdServiceInfo, errorCode: Int) {
          synchronized(lock) { slaarOpp = false }
          nesteOppslag()
        }
        override fun onServiceResolved(serviceInfo: NsdServiceInfo) {
          val host = serviceInfo.host?.hostAddress
          if (host != null) {
            val txt = mutableMapOf<String, String>()
            for ((k, v) in serviceInfo.attributes) txt[k] = v?.toString(Charsets.UTF_8) ?: ""
            val type = serviceInfo.serviceType.trim('.').removeSuffix(".local")
            synchronized(lock) {
              funnet.add(mapOf("type" to type, "name" to serviceInfo.serviceName, "host" to host, "port" to serviceInfo.port, "txt" to txt))
            }
          }
          synchronized(lock) { slaarOpp = false }
          nesteOppslag()
        }
      })
    } catch (e: Exception) {
      synchronized(lock) { slaarOpp = false }
    }
  }

  private fun avslutt() {
    val ut: List<Map<String, Any>>
    synchronized(lock) {
      if (slutt) return
      slutt = true
      ut = funnet.toList()
    }
    for (l in lyttere) {
      try { nsd.stopServiceDiscovery(l) } catch (e: Exception) {}
    }
    ferdig(ut)
  }
}

/** Lyrions UDP-oppdagelse (samme som pi/ensure_lyrion.sh og musikk/server/src/lyrionFinn.ts). */
private fun udpLyrion(ms: Int): List<Map<String, Any>> {
  val ut = linkedMapOf<String, Map<String, Any>>()
  try {
    DatagramSocket().use { s ->
      s.broadcast = true
      s.soTimeout = 250
      val msg = "eIPAD\u0000NAME\u0000JSON\u0000".toByteArray(Charsets.ISO_8859_1)
      val sok = DatagramPacket(msg, msg.size, InetAddress.getByName("255.255.255.255"), 3483)
      s.send(sok)
      var gjentatt = false
      val buf = ByteArray(1024)
      val stopp = System.currentTimeMillis() + ms
      while (System.currentTimeMillis() < stopp) {
        if (!gjentatt && stopp - System.currentTimeMillis() <= ms - 500) {
          s.send(sok)
          gjentatt = true
        }
        val p = DatagramPacket(buf, buf.size)
        try {
          s.receive(p)
        } catch (e: SocketTimeoutException) {
          continue
        }
        if (!p.address.isSiteLocalAddress && !p.address.isLinkLocalAddress) continue
        val data = p.data.copyOf(p.length)
        if (data.isEmpty() || data[0] != 'E'.code.toByte()) continue
        var i = 1
        var port = 9000
        var navn = ""
        while (i + 5 <= data.size) {
          val tag = String(data, i, 4, Charsets.ISO_8859_1)
          val len = data[i + 4].toInt() and 0xff
          val til = minOf(data.size, i + 5 + len)
          val v = String(data, i + 5, til - (i + 5), Charsets.UTF_8)
          i += 5 + len
          if (tag == "JSON") v.toIntOrNull()?.let { port = it }
          if (tag == "NAME") navn = v
        }
        if (port !in 1..65535) continue
        val host = p.address?.hostAddress ?: continue
        ut["$host:$port"] = mapOf("host" to host, "port" to port, "name" to navn)
      }
    }
  } catch (e: Exception) {
    // kringkasting ikke tillatt eller ikke noe nett
  }
  return ut.values.toList()
}
