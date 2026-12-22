package no.kristo.skjold.utskrift;

import android.content.Context;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.webkit.WebView;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

// Skriver ut det appvisningen viser, med Androids utskriftsvindu (der finnes også «Lagre som PDF»).
// WebView-metoder må kalles på UI-tråden.
@CapacitorPlugin(name = "Utskrift")
public class UtskriftPlugin extends Plugin {

    @PluginMethod
    public void widget(PluginCall call) {
        try {
            NotaterWidget.store(getContext(),call.getString("json","{}"));
            call.resolve();
        } catch (Exception e) { call.reject("Kunne ikke oppdatere widgetene",e); }
    }

    @PluginMethod
    public void skrivUt(PluginCall call) {
        final String navn = call.getString("navn", "Skjold Notat");
        getActivity().runOnUiThread(() -> {
            try {
                WebView webView = getBridge().getWebView();
                PrintManager pm = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
                if (webView == null || pm == null) {
                    call.reject("Utskrift er ikke tilgjengelig på denne enheten");
                    return;
                }
                PrintDocumentAdapter adapter = webView.createPrintDocumentAdapter(navn);
                pm.print(navn, adapter, new PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build());
                JSObject ret = new JSObject();
                ret.put("fullfort", true);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("Utskriften feilet: " + e.getMessage(), e);
            }
        });
    }
}
