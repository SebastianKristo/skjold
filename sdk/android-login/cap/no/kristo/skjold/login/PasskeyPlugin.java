package no.kristo.skjold.login;

import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "SkjoldPasskey")
public class PasskeyPlugin extends Plugin {
    @PluginMethod public void domene(PluginCall call) {
        String d = Domene.hent(getContext());
        SkjoldLogin.Result ferdig = verdi -> {
            JSObject svar = new JSObject();
            if (verdi != null) svar.put("domene",verdi);
            call.resolve(svar);
        };
        if (!call.getBoolean("endre",false) && !d.isEmpty()) ferdig.done(d);
        else getActivity().runOnUiThread(() -> Domene.velg(getActivity(),d,ferdig));
    }
    @PluginMethod public void login(PluginCall call) {
        String url = call.getString("url", "");
        String scheme = getContext().getPackageName().equals("no.kristo.skjold.notat") ? "skjoldnotat" : "skjoldskriv";
        String callback = scheme + ("/finn-tjeneste".equals(android.net.Uri.parse(url).getPath()) ? "://finn" : "://innlogget");
        getActivity().runOnUiThread(() -> SkjoldLogin.login(getActivity(),url,callback, result -> {
            JSObject data = new JSObject();
            if (result != null) data.put("url", result);
            call.resolve(data);
        }));
    }
}
