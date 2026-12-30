package no.kristo.skjold.tillit

import java.io.ByteArrayInputStream
import java.net.Socket
import java.security.KeyStore
import java.security.MessageDigest
import java.security.Provider
import java.security.Security
import java.security.cert.CertificateException
import java.security.cert.CertificateFactory
import java.security.cert.X509Certificate
import javax.net.ssl.ManagerFactoryParameters
import javax.net.ssl.SSLEngine
import javax.net.ssl.SSLSocket
import javax.net.ssl.TrustManager
import javax.net.ssl.TrustManagerFactory
import javax.net.ssl.TrustManagerFactorySpi
import javax.net.ssl.X509ExtendedTrustManager

/**
 * Låser lokale adresser til installasjonens egen sertifikatutsteder. Ingen avhengighet til Expo eller React Native.
 *
 * Systemets kontroll pakkes inn ett sted, så den gjelder alt appen henter (OkHttp, ExoPlayer, bilder og nedlastinger).
 * Bare de låste vertene behandles annerledes, og der godtas bare utstederen. Alle andre går til systemets egen kontroll.
 */
object Tillit {
  private class Laas(val verter: Set<String>, val kontroll: X509ExtendedTrustManager)

  @Volatile private var laas: Laas? = null
  @Volatile private var harAvvist = false
  internal lateinit var system: Provider
    private set

  /** Kalles én gang, før appen lager sin første tilkobling. */
  @Synchronized
  fun installer() {
    if (::system.isInitialized) return
    system = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm()).provider
    Security.insertProviderAt(TillitLeverandor(), 1)
  }

  /** Svarer false, og låser ingenting, når en vert ikke er lokal eller sertifikatet ikke har kjennemerket. */
  @Synchronized
  fun sett(verter: List<String>, der: ByteArray, pin: String): Boolean {
    fjern()
    val nye = verter.map { it.lowercase() }.toSet()
    if (nye.isEmpty() || !nye.all(::erLokal)) return false
    val merke = "sha256:" + MessageDigest.getInstance("SHA-256").digest(der).joinToString("") { "%02x".format(it) }
    if (merke != pin.lowercase()) return false
    val utsteder = try {
      CertificateFactory.getInstance("X.509").generateCertificate(ByteArrayInputStream(der)) as X509Certificate
    } catch (_: CertificateException) {
      return false
    }
    val lager = KeyStore.getInstance(KeyStore.getDefaultType()).apply {
      load(null, null)
      setCertificateEntry("skjold", utsteder)
    }
    laas = Laas(nye, kontroll(lager))
    return true
  }

  @Synchronized
  fun fjern() {
    laas = null
    harAvvist = false
  }

  /** Har en låst adresse svart med et annet sertifikat siden forrige kall? */
  @Synchronized
  fun avvist(): Boolean = harAvvist.also { harAvvist = false }

  internal fun kontroll(lager: KeyStore?): X509ExtendedTrustManager =
    TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm(), system)
      .apply { init(lager) }.trustManagers.filterIsInstance<X509ExtendedTrustManager>().first()

  /** Kontrollen for en låst vert, eller null når systemets egen gjelder. */
  internal fun forVert(vert: String?): X509ExtendedTrustManager? =
    laas?.takeIf { vert != null && vert.lowercase() in it.verter }?.kontroll

  internal inline fun <T> provLaast(gjor: () -> T): T = try {
    gjor()
  } catch (e: CertificateException) {
    harAvvist = true
    throw e
  }

  /** Privat IPv4 eller skjold.local, som i serverens egen regel. Aldri en offentlig adresse. */
  internal fun erLokal(vert: String): Boolean {
    if (vert == "skjold.local") return true
    val deler = vert.split(".")
    if (deler.size != 4 || deler.any { d -> d.length !in 1..3 || d.any { it !in '0'..'9' } || d.toInt() > 255 }) return false
    val (a, b) = deler.map { it.toInt() }
    return a == 10 || (a == 172 && b in 16..31) || (a == 192 && b == 168)
  }
}

class TillitLeverandor : Provider("SkjoldTillit", 1.0, "Skjold: lokale adresser låst til installasjonens utsteder") {
  init {
    put("TrustManagerFactory." + TrustManagerFactory.getDefaultAlgorithm(), TillitFabrikk::class.java.name)
  }
}

class TillitFabrikk : TrustManagerFactorySpi() {
  private val ekte = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm(), Tillit.system)
  private var pakk = false

  // Den som har sitt eget lager med sertifikater, får systemets kontroll urørt.
  override fun engineInit(lager: KeyStore?) { ekte.init(lager); pakk = lager == null }
  override fun engineInit(valg: ManagerFactoryParameters?) { ekte.init(valg); pakk = false }
  override fun engineGetTrustManagers(): Array<TrustManager> =
    ekte.trustManagers.map { if (pakk && it is X509ExtendedTrustManager) TillitKontroll(it) else it }.toTypedArray()
}

class TillitKontroll(private val ekte: X509ExtendedTrustManager) : X509ExtendedTrustManager() {
  override fun checkServerTrusted(kjede: Array<X509Certificate>, type: String, socket: Socket?) {
    val laast = Tillit.forVert((socket as? SSLSocket)?.handshakeSession?.peerHost)
      ?: return ekte.checkServerTrusted(kjede, type, socket)
    Tillit.provLaast { laast.checkServerTrusted(kjede, type, socket) }
  }

  override fun checkServerTrusted(kjede: Array<X509Certificate>, type: String, motor: SSLEngine?) {
    val laast = Tillit.forVert(motor?.handshakeSession?.peerHost ?: motor?.peerHost)
      ?: return ekte.checkServerTrusted(kjede, type, motor)
    Tillit.provLaast { laast.checkServerTrusted(kjede, type, motor) }
  }

  /** Android spør slik gjennom X509TrustManagerExtensions (OkHttp finner metoden ved navn). */
  @Suppress("unused")
  fun checkServerTrusted(kjede: Array<X509Certificate>, type: String, vert: String): List<X509Certificate> =
    android.net.http.X509TrustManagerExtensions(Tillit.forVert(vert) ?: ekte).checkServerTrusted(kjede, type, vert)

  override fun checkServerTrusted(kjede: Array<X509Certificate>, type: String) = ekte.checkServerTrusted(kjede, type)
  override fun checkClientTrusted(kjede: Array<X509Certificate>, type: String) = ekte.checkClientTrusted(kjede, type)
  override fun checkClientTrusted(kjede: Array<X509Certificate>, type: String, socket: Socket?) = ekte.checkClientTrusted(kjede, type, socket)
  override fun checkClientTrusted(kjede: Array<X509Certificate>, type: String, motor: SSLEngine?) = ekte.checkClientTrusted(kjede, type, motor)
  override fun getAcceptedIssuers(): Array<X509Certificate> = ekte.acceptedIssuers
}
