package no.skjold.hugin;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.Locale;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Kontrollen av adresser og svar når appen kobles til en Hugin-server og Skjold OS. Ingen Android-klasser, så alt kan
 * testes på JVM. Ruter og navn hos Skjold OS står bare her. Koder, bevis og tilgang skal aldri logges.
 */
final class Kobling {
    /** Navnet Skjold OS kjenner tjenesten under. */
    static final String TJENESTE = "hugin";
    static final String START = "/api/pair-start";
    static final String HENT = "/api/pair-claim";
    static final String KAPSEL = "__Host-skjold-app";
    /** Koden gjelder i tre minutter, og Skjold-økten i åtte timer. */
    static final long KODETID_MS = 180_000, VENT_MS = 2_400;
    private static final String SIDE = "/mobil/hugin";
    private static final int OKT_S = 28_800;

    private Kobling() {}

    record Start(String ref, String bevis, String kode) {}

    /** Tilgangen, eller null med {@code fremmed} satt når den gjelder en annen adresse enn den som er åpen. */
    record Svar(String tilgang, boolean fremmed) {}

    /** Vert og eventuell port fra en ren HTTPS-adresse. Null ved sti, spørring, brukernavn eller ukryptert adresse. */
    static String vert(String adresse) {
        URI u = les(adresse);
        if (u == null || u.getRawQuery() != null || u.getRawFragment() != null) return null;
        String sti = u.getRawPath();
        return sti == null || sti.isEmpty() || sti.equals("/") ? autoritet(u) : null;
    }

    private static URI les(String adresse) {
        try {
            URI u = new URI(adresse == null ? "" : adresse.trim());
            return "https".equalsIgnoreCase(u.getScheme()) && u.getHost() != null && u.getRawUserInfo() == null
                && u.getPort() != 0 && u.getPort() <= 65535 ? u : null;
        } catch (URISyntaxException feil) { return null; }
    }

    private static String autoritet(URI u) {
        String navn = u.getHost().toLowerCase(Locale.ROOT);
        return u.getPort() == -1 || u.getPort() == 443 ? navn : navn + ":" + u.getPort();
    }

    /** Sant når adressen ligger på serveren som er åpen. */
    static boolean samme(String adresse, String server) {
        URI u = les(adresse);
        return u != null && server != null && server.equals(autoritet(u));
    }

    /**
     * Innloggingssiden på Hugin-serveren sender videre til Skjold OS. Gir verten til Skjold OS når lenken er den siden,
     * ellers null.
     */
    static String skjoldOs(String adresse) {
        URI u = les(adresse);
        return u != null && u.getRawQuery() == null && SIDE.equalsIgnoreCase(u.getRawPath()) ? autoritet(u) : null;
    }

    /** Ny konto og glemt passord hører hjemme i nettleseren. Alt annet på innloggingssiden starter koblingen. */
    static boolean iNettleser(String adresse) {
        URI u = les(adresse);
        return u != null && ("register".equals(u.getRawFragment()) || "reset".equals(u.getRawFragment()));
    }

    /** Bare referansen står i lenken, aldri bevis eller kode. */
    static String godkjenning(String os, Start s) { return "https://" + os + "/mobil/Hugin#pair-" + s.ref(); }

    /** Sant når svaret fra adressen kommer fra Hugin, enten bak Skjold-porten eller frittstående. */
    static boolean erHugin(int status, String merke, String side) {
        return status == 200 && (TJENESTE.equals(merke) || side.contains("<title>Hugin"));
    }

    static String startKropp() { return "{\"app\":\"" + TJENESTE + "\"}"; }

    static String hentKropp(Start s) { return "{\"ref\":\"" + s.ref() + "\",\"proof\":\"" + s.bevis() + "\"}"; }

    static Start lesStart(String svar) {
        try {
            JSONObject d = new JSONObject(svar);
            String ref = d.optString("ref"), bevis = d.optString("proof"), kode = d.optString("code");
            return ref.matches("[0-9a-f]{32}") && bevis.matches("[0-9a-f]{64}") && kode.matches("[0-9]{6}")
                ? new Start(ref, bevis, kode) : null;
        } catch (JSONException feil) { return null; }
    }

    /**
     * Tilgangen brukes bare når den gjelder Hugin, og Skjold OS selv oppgir serveren som er åpen. Slik får en fremmed
     * server aldri tilgangen din. Samme vert som Skjold OS godtas, siden det er samme maskin.
     */
    static Svar lesTilgang(String svar, String os, String server) {
        try {
            JSONObject d = new JSONObject(svar);
            String tilgang = d.optString("token");
            if (!TJENESTE.equals(d.optString("app")) || !tilgang.matches("skm_[0-9a-f]{64}")) return new Svar(null, false);
            JSONObject a = d.optJSONObject("addresses");
            boolean kjent = navn(os).equals(navn(server))
                || a != null && (samme(a.optString("local"), server) || samme(a.optString("external"), server));
            return new Svar(kjent ? tilgang : null, !kjent);
        } catch (JSONException feil) { return new Svar(null, false); }
    }

    private static String navn(String autoritet) { return autoritet.replaceFirst(":[0-9]+$", ""); }

    /** Tilgangen legges i en kapsel som nettsiden selv ikke kan lese. */
    static String kapsel(String tilgang) {
        return KAPSEL + "=" + tilgang + "; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=" + OKT_S;
    }
}
