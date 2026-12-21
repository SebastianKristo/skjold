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
        @ReactMethod public void login(String url, String callback, Promise promise) {
            UiThreadUtil.runOnUiThread(() -> SkjoldLogin.login(
                getReactApplicationContext().getCurrentActivity(),url,callback,promise::resolve));
        }
    }
}
