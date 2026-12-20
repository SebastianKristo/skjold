package no.kristo.skjold.login;

import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "SkjoldPasskey")
public class PasskeyPlugin extends Plugin {
    @PluginMethod public void login(PluginCall call) {
        String url = call.getString("url", "");
        String scheme = getContext().getPackageName().equals("no.kristo.skjold.notat") ? "skjoldnotat" : "skjoldskriv";
        String callback = scheme + (url.startsWith("https://hjem.skjold-lab.com/finn-tjeneste?") ? "://finn" : "://innlogget");
        getActivity().runOnUiThread(() -> SkjoldLogin.login(getActivity(),url,callback, result -> {
            JSObject data = new JSObject();
            if (result != null) data.put("url", result);
            call.resolve(data);
        }));
    }
}
