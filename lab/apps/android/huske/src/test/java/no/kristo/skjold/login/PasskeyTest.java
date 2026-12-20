package no.kristo.skjold.login;

import org.junit.Test;
import static org.junit.Assert.*;

public class PasskeyTest {
    @Test public void nativeOnlyForSkjold() {
        String cloud = "https://hjem.skjold-lab.com";
        String server = "https://server.example/api/auth/skjold/start";
        assertTrue(SkjoldLogin.supported(cloud + "/finn-tjeneste?login_hint=valg"));
        assertTrue(SkjoldLogin.supported(cloud + "/oauth/authorize?login_hint=passkey"));
        assertTrue(SkjoldLogin.supported(server));
        for (String method : new String[]{"qr","reset","passord","password"}) {
            assertFalse(SkjoldLogin.supported(server + "?metode=" + method));
            assertFalse(SkjoldLogin.supported(cloud + "/finn-tjeneste?login_hint=" + method));
        }
        assertFalse(SkjoldLogin.supported(server + "?link=ticket"));
        assertFalse(SkjoldLogin.supported("http://server.example/api/auth/skjold/start"));
        assertFalse(SkjoldLogin.supported(cloud + ".example/oauth/authorize"));
        assertFalse(SkjoldLogin.supported(cloud + "@other.example/finn-tjeneste"));
        assertFalse(SkjoldLogin.supported("https://server.example/api/sso/start"));
    }
}
