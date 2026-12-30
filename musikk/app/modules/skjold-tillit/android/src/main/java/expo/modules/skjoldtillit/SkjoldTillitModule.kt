package expo.modules.skjoldtillit

import android.util.Base64
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import no.kristo.skjold.tillit.Tillit

class SkjoldTillitModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("SkjoldTillit")

    Function("sett") { verter: List<String>, der: String, pin: String ->
      val data = try { Base64.decode(der, Base64.DEFAULT) } catch (_: IllegalArgumentException) { ByteArray(0) }
      Tillit.sett(verter, data, pin)
    }

    Function("fjern") { Tillit.fjern() }

    Function("avvist") { Tillit.avvist() }
  }
}
