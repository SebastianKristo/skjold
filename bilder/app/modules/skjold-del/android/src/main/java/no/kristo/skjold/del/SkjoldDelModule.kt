package no.kristo.skjold.del

import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import androidx.core.content.FileProvider
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

// «Del» i Skjold Bilder: velgeren med selve filene (ACTION_SEND for én, ACTION_SEND_MULTIPLE for flere).
// Filene ligger i appens hurtigbuffer (cache/del/…) og deles gjennom FileProvider-en som expo-sharing legger inn
// (${applicationId}.SharingFileProvider, med cache-path «.»), så appen trenger ingen egen provider.
class SkjoldDelModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()
  private var venter: Promise? = null

  override fun definition() = ModuleDefinition {
    Name("SkjoldDel")
    AsyncFunction("widgetWrite") { key: String, value: String ->
      BilderWidget.write(context, key, value)
    }

    AsyncFunction("nettTransport") {
      val manager = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
      val caps = manager.activeNetwork?.let { manager.getNetworkCapabilities(it) }
      when {
        caps == null -> "NONE"
        caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> "WIFI"
        caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) -> "ETHERNET"
        caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> "CELLULAR"
        else -> "UNKNOWN"
      }
    }

    AsyncFunction("delFiler") { stier: List<String>, typer: List<String>, tittel: String?, promise: Promise ->
      // En deling som aldri fikk svar (velgeren ble borte uten resultat): la den gå.
      venter?.resolve(null)
      venter = null

      val buffer = context.cacheDir.canonicalPath
      val autoritet = context.packageName + ".SharingFileProvider"
      val filer = stier.map { File(Uri.parse(it).path ?: "") }
        .filter { it.isFile && it.canonicalPath.startsWith(buffer) }
      if (filer.isEmpty()) {
        throw CodedException("E_INGEN_FILER", "Fant ingen filer å dele.", null)
      }
      val uris = ArrayList<Uri>(filer.map { FileProvider.getUriForFile(context, autoritet, it) })
      val type = fellesType(typer)

      val send = if (uris.size == 1) {
        Intent(Intent.ACTION_SEND).apply { putExtra(Intent.EXTRA_STREAM, uris[0]) }
      } else {
        Intent(Intent.ACTION_SEND_MULTIPLE).apply { putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris) }
      }
      send.type = type
      // ClipData gjør at lesetilgangen gjelder alle filene, også gjennom velgeren.
      val klipp = ClipData.newUri(context.contentResolver, tittel ?: "Bilder", uris[0])
      uris.drop(1).forEach { klipp.addItem(ClipData.Item(it)) }
      send.clipData = klipp
      send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)

      val velger = Intent.createChooser(send, tittel)
      velger.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      venter = promise
      try {
        appContext.throwingActivity.startActivityForResult(velger, KODE)
      } catch (e: Exception) {
        venter = null
        throw CodedException("E_DELING", "Klarte ikke å åpne delingen: ${e.message}", e)
      }
    }

    OnActivityResult { _, (requestCode) ->
      if (requestCode == KODE) {
        venter?.resolve(null)
        venter = null
      }
    }
  }

  // Samme type for alle (image/jpeg), samme hovedtype (image og stjerne), ellers alle typer.
  private fun fellesType(typer: List<String>): String {
    val rene = typer.map { it.substringBefore(';').trim().lowercase() }
    if (rene.isEmpty() || rene.any { !it.contains('/') || it == "*/*" }) return "*/*"
    if (rene.all { it == rene[0] }) return rene[0]
    val hoved = rene.map { it.substringBefore('/') }
    return if (hoved.all { it == hoved[0] }) "${hoved[0]}/*" else "*/*"
  }

  companion object {
    private const val KODE = 8731
  }
}
