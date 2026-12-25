package io.github.nonegustavo.nonecash

import android.annotation.SuppressLint
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import androidx.activity.result.ActivityResult
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * What the phone does to the app to save battery (src/features/notify/battery.ts). A phone that holds
 * the app back holds its alarms too, exact ones included: on a Xiaomi, a bill's 9h reminder comes hours
 * later. Ajustes > Lembretes asks for the app to be left out of it.
 */
@CapacitorPlugin(name = "BatterySaver")
class BatterySaverPlugin : Plugin() {
    @PluginMethod
    fun status(call: PluginCall) = call.resolve(status())

    /**
     * Android's own question: "let the app run in the background without restrictions?". Answers once
     * the question is closed, with what the phone says then.
     */
    @SuppressLint("BatteryLife")
    @PluginMethod
    fun ask(call: PluginCall) {
        val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:${context.packageName}"))
        try {
            startActivityForResult(call, intent, "answered")
        } catch (error: RuntimeException) {
            // A phone without that question: the app's page in the settings has the choice.
            open(appSettings())
            call.resolve(status())
        }
    }

    @ActivityCallback
    private fun answered(call: PluginCall?, result: ActivityResult) {
        call?.resolve(status())
    }

    /** The app's page in the phone's settings: on a Xiaomi, Início automático and Economia de bateria are there. */
    @PluginMethod
    fun openAppSettings(call: PluginCall) {
        open(appSettings())
        call.resolve()
    }

    private fun appSettings() = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${context.packageName}"))

    private fun open(intent: Intent): Boolean = try {
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(intent)
        true
    } catch (error: RuntimeException) {
        false
    }

    private fun status(): JSObject {
        val power = context.getSystemService(PowerManager::class.java)
        val maker = Build.MANUFACTURER.lowercase()
        return JSObject()
            .put("unrestricted", power.isIgnoringBatteryOptimizations(context.packageName))
            .put("xiaomi", maker.contains("xiaomi") || maker.contains("redmi") || maker.contains("poco"))
    }
}
