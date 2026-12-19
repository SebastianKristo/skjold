package no.kristo.skjold.brett;

import android.content.pm.PackageManager;
import android.content.res.Configuration;
import androidx.core.content.ContextCompat;
import androidx.core.util.Consumer;
import androidx.window.java.layout.WindowInfoTrackerCallbackAdapter;
import androidx.window.layout.DisplayFeature;
import androidx.window.layout.FoldingFeature;
import androidx.window.layout.WindowInfoTracker;
import androidx.window.layout.WindowLayoutInfo;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

// En telefon kan ha hengselsensor selv når bare ytterskjermen er i bruk.
// WindowManager forteller om det finnes en brett i selve appvinduet.
@CapacitorPlugin(name = "Brettstatus")
public class BrettPlugin extends Plugin {
    private WindowInfoTrackerCallbackAdapter tracker;
    private boolean hengsel;
    private boolean brett;
    private final Consumer<WindowLayoutInfo> listener = info -> {
        brett = false;
        for (DisplayFeature feature : info.getDisplayFeatures()) {
            if (feature instanceof FoldingFeature) {
                brett = true;
                break;
            }
        }
        notifyListeners("endret", status());
    };

    @Override public void load() {
        hengsel = getContext().getPackageManager().hasSystemFeature(PackageManager.FEATURE_SENSOR_HINGE_ANGLE);
        tracker = new WindowInfoTrackerCallbackAdapter(WindowInfoTracker.getOrCreate(getActivity()));
        tracker.addWindowLayoutInfoListener(getActivity(), ContextCompat.getMainExecutor(getContext()), listener);
    }

    private JSObject status() {
        JSObject data = new JSObject();
        data.put("hengsel", hengsel);
        data.put("brett", brett);
        data.put("kortside", getActivity().getResources().getConfiguration().smallestScreenWidthDp);
        return data;
    }

    @PluginMethod public void les(PluginCall call) {
        getActivity().runOnUiThread(() -> call.resolve(status()));
    }

    @Override protected void handleOnConfigurationChanged(Configuration config) {
        notifyListeners("endret", status());
    }

    @Override protected void handleOnResume() {
        notifyListeners("endret", status());
    }

    @Override protected void handleOnDestroy() {
        if (tracker != null) tracker.removeWindowLayoutInfoListener(listener);
    }
}
