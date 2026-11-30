package no.skjold.app

import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager
import androidx.annotation.DrawableRes
import androidx.annotation.StringRes

/**
 * Appikonet brukeren velger i Innstillinger → Appikon.
 *
 * Hvert ikon er en `activity-alias` i AndroidManifest.xml som peker på MainActivity og har sitt eget ikon. Bare én
 * alias er slått på om gangen; den som er på, er den startskjermen viser. Ikonene lages av media/brand/lag-ikoner.mjs.
 */
enum class AppIcon(val alias: String, @StringRes val title: Int, @DrawableRes val preview: Int) {
    Vifte("IkonVifte", R.string.app_icon_vifte, R.drawable.appikon_vifte),
    StorOgLiten("IkonStorOgLiten", R.string.app_icon_stor_og_liten, R.drawable.appikon_stor_og_liten),
    Skjermstabel("IkonSkjermstabel", R.string.app_icon_skjermstabel, R.drawable.appikon_skjermstabel),
    ;

    /** Standardikonet er slått på i manifestet; de andre er av til brukeren velger dem. */
    val enabledByDefault: Boolean get() = this == Vifte

    private fun component(context: Context) =
        ComponentName(context.packageName, "${MainActivity::class.java.name.substringBeforeLast('.')}.$alias")

    companion object {
        /** Ikonet som er i bruk nå, lest fra PackageManager (ikke lagret noe annet sted). */
        fun current(context: Context): AppIcon {
            val pm = context.packageManager
            return entries.firstOrNull { icon ->
                when (pm.getComponentEnabledSetting(icon.component(context))) {
                    PackageManager.COMPONENT_ENABLED_STATE_ENABLED -> true
                    PackageManager.COMPONENT_ENABLED_STATE_DEFAULT -> icon.enabledByDefault
                    else -> false
                }
            } ?: Vifte
        }

        /**
         * Bytter appikon. Slår på det valgte ikonet først og så av de andre, så appen aldri står uten ikon på
         * startskjermen. DONT_KILL_APP gjør at appen fortsetter å kjøre.
         *
         * NB: Startskjermen (launcheren) kan bruke noen sekunder på å vise det nye ikonet, og noen launchere
         * oppdaterer først etter en omstart av seg selv. Snarveier som er lagt på startskjermen, kan bli fjernet.
         */
        fun set(context: Context, icon: AppIcon) {
            val pm = context.packageManager
            pm.setComponentEnabledSetting(
                icon.component(context),
                PackageManager.COMPONENT_ENABLED_STATE_ENABLED,
                PackageManager.DONT_KILL_APP,
            )
            entries.filter { it != icon }.forEach { other ->
                pm.setComponentEnabledSetting(
                    other.component(context),
                    PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
                    PackageManager.DONT_KILL_APP,
                )
            }
        }
    }
}
