package no.kristo.drivewidget

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class DriveWidgetModule : Module() {
    override fun definition() = ModuleDefinition {
        Name("DriveWidget")
        Function("save") { raw: String ->
            val context = appContext.reactContext ?: return@Function
            val file = cache(context)
            if (file.exists() && file.readText() == raw) return@Function
            file.writeText(raw)
            val manager = AppWidgetManager.getInstance(context)
            for (provider in listOf(GoogleDrive(), SamsungDrive())) {
                provider.onUpdate(context, manager, manager.getAppWidgetIds(ComponentName(context, provider.javaClass)))
            }
        }
    }
}
