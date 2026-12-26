package no.kristo.skjold.login;

import com.facebook.react.ReactPackage;
import com.facebook.react.bridge.*;
import com.facebook.react.uimanager.ViewManager;
import java.util.*;

public final class SkjoldPackage implements ReactPackage {
    @Override public List<ViewManager> createViewManagers(ReactApplicationContext ctx) { return Collections.emptyList(); }
    @Override public List<NativeModule> createNativeModules(ReactApplicationContext ctx) {
        return Collections.singletonList(new LoginModule(ctx));
    }
    public static final class LoginModule extends ReactContextBaseJavaModule {
        LoginModule(ReactApplicationContext context) { super(context); }
        @Override public String getName() { return "SkjoldPasskey"; }
        @ReactMethod public void domene(boolean endre, Promise promise) {
            ReactApplicationContext c = getReactApplicationContext();
            String d = Domene.hent(c);
            if (!endre && !d.isEmpty()) { promise.resolve(d); return; }
            UiThreadUtil.runOnUiThread(() -> Domene.velg(c.getCurrentActivity(),d,promise::resolve));
        }
        /** Uten dialog. Tom tekst når ingen Skjold-app på enheten kjenner domenet. */
        @ReactMethod public void lesDomene(Promise promise) { promise.resolve(Domene.hent(getReactApplicationContext())); }
        /** Uten dialog. false: verdien kan ikke deles, og appen beholder den selv. */
        @ReactMethod public void lagreDomene(String domene, Promise promise) {
            promise.resolve(Domene.lagreDomene(getReactApplicationContext(),domene));
        }
        /** For domenet appen hadde fra før. Overstyrer aldri det brukeren har skrevet i en annen app. */
        @ReactMethod public void leggInnDomene(String domene, Promise promise) {
            promise.resolve(Domene.leggInnDomene(getReactApplicationContext(),domene));
        }
        @ReactMethod public void login(String url, String callback, Promise promise) {
            UiThreadUtil.runOnUiThread(() -> SkjoldLogin.login(
                getReactApplicationContext().getCurrentActivity(),url,callback,promise::resolve));
        }
    }
}
