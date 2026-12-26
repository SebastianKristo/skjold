package no.kristo.skjold.login;

import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Skjold-domenet uten dialog. Samme navn og kall som tillegget på iPhone (scripts/testflight/SkjoldDomene.swift). */
@CapacitorPlugin(name = "SkjoldDomene")
public class DomenePlugin extends Plugin {
    @PluginMethod public void les(PluginCall call) {
        call.resolve(new JSObject().put("domene",Domene.hent(getContext())));
    }
    /** fraFor: appen hadde domenet fra før, og det skal ikke overstyre et brukeren har skrevet i en annen app. */
    @PluginMethod public void skriv(PluginCall call) {
        String d = call.getString("domene","");
        boolean fraFor = Boolean.TRUE.equals(call.getBoolean("fraFor",false));
        call.resolve(new JSObject().put("lagret",fraFor ? Domene.leggInnDomene(getContext(),d) : Domene.lagreDomene(getContext(),d)));
    }
}
