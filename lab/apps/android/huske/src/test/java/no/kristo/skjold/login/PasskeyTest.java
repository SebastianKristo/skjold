package no.kristo.skjold.login;

import org.junit.Test;
import static org.junit.Assert.*;

public class PasskeyTest {
    @Test public void nativeOnlyForSkjold() {
        String cloud = "https://hjem.example.org";
        String server = "https://server.example/api/auth/skjold/start";
        assertTrue(SkjoldLogin.supported(cloud + "/finn-tjeneste?login_hint=valg", "example.org"));
        assertTrue(SkjoldLogin.supported(cloud + "/oauth/authorize?login_hint=passkey", "example.org"));
        assertFalse(SkjoldLogin.supported(cloud + "/oauth/authorize", "example.net"));
        assertFalse(SkjoldLogin.supported(cloud + "/oauth/authorize", ""));
        assertTrue(SkjoldLogin.supported(server, "example.org"));
        for (String method : new String[]{"qr","reset","passord","password"}) {
            assertFalse(SkjoldLogin.supported(server + "?metode=" + method, "example.org"));
            assertFalse(SkjoldLogin.supported(cloud + "/finn-tjeneste?login_hint=" + method, "example.org"));
        }
        assertFalse(SkjoldLogin.supported(server + "?link=ticket", "example.org"));
        assertFalse(SkjoldLogin.supported("http://server.example/api/auth/skjold/start", "example.org"));
        assertFalse(SkjoldLogin.supported(cloud + ".example/oauth/authorize", "example.org"));
        assertFalse(SkjoldLogin.supported(cloud + "@other.example/finn-tjeneste", "example.org"));
        assertFalse(SkjoldLogin.supported("https://server.example/api/sso/start", "example.org"));
    }
}
