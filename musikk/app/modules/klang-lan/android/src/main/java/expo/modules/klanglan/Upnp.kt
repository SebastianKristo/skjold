package expo.modules.klanglan

import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.InetAddress
import java.net.SocketTimeoutException
import java.net.URI

/** Bare HTTP-beskrivelser fra spilleren som selv svarte på lokalnettet. */
internal fun beskrivelse(svar: String, avsender: String): String? {
  val linjer = svar.lineSequence()
  if (!linjer.first().trim().startsWith("HTTP/1.1 200 ")) return null
  val verdi = linjer.drop(1).takeWhile { it.isNotBlank() }
    .firstOrNull { it.substringBefore(':').trim().equals("location", true) }
    ?.substringAfter(':')?.trim() ?: return null
  val uri = runCatching { URI(verdi) }.getOrNull() ?: return null
  if (!uri.scheme.equals("http", true) || uri.host != avsender || uri.userInfo != null ||
      uri.fragment != null || (uri.port != -1 && uri.port !in 1..65535)) return null
  return verdi
}

/** UPnP MediaRenderer svarer direkte til avsenderporten. Ikke hold en lytter åpen etter søket. */
internal fun finnSpillere(ms: Int): List<String> {
  val funnet = linkedSetOf<String>()
  try {
    DatagramSocket().use { s ->
      val gruppe = "239.255.255.250"
      val adresse = InetAddress.getByName(gruppe)
      fun send() {
        for (type in listOf("device:MediaRenderer:1", "service:AVTransport:1", "device:MediaRenderer:2", "service:AVTransport:2")) {
          val melding = ("M-SEARCH * HTTP/1.1\r\nHOST: $gruppe:1900\r\nMAN: \"ssdp:discover\"\r\n" +
            "MX: 1\r\nST: urn:schemas-upnp-org:$type\r\nUSER-AGENT: Skjold/1.0 UPnP/1.1 SkjoldMusikk/1.0\r\n\r\n").toByteArray(Charsets.US_ASCII)
          s.send(DatagramPacket(melding, melding.size, adresse, 1900))
        }
      }
      send()
      var gjentatt = false
      val start = System.nanoTime()
      val buf = ByteArray(8192)
      while (funnet.size < 48) {
        val igjen = ms - ((System.nanoTime() - start) / 1_000_000).toInt()
        if (igjen <= 0) break
        val tilNy = 550 - (ms - igjen)
        if (!gjentatt && tilNy <= 0) {
          send()
          gjentatt = true
        }
        s.soTimeout = if (gjentatt) igjen else minOf(igjen, tilNy)
        val pakke = DatagramPacket(buf, buf.size)
        try { s.receive(pakke) } catch (_: SocketTimeoutException) { continue }
        if (!pakke.address.isSiteLocalAddress && !pakke.address.isLinkLocalAddress) continue
        val avsender = pakke.address.hostAddress ?: continue
        beskrivelse(String(buf, 0, pakke.length, Charsets.ISO_8859_1), avsender)?.let { funnet.add(it) }
      }
    }
  } catch (_: java.io.IOException) {
    // Nettet kan forsvinne mens vi leter. Behold svarene som kom inn.
  } catch (_: SecurityException) {
    // Telefonen tillater ikke lokal oppdagelse.
  }
  return funnet.toList()
}
