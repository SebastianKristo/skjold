package no.skjold.hugin;

import static org.junit.Assert.*;

import java.util.List;
import org.junit.Test;

public class KoblingTest {
    private static final String TILGANG = "skm_" + "a".repeat(64);
    private static String svar(String app, String tilgang, String lokal, String ute) {
        return "{\"token\":\"" + tilgang + "\",\"app\":\"" + app + "\",\"addresses\":{\"local\":\"" + lokal + "\",\"external\":\"" + ute + "\"}}";
    }

    @Test public void bareRenHttpsAdresseGodtas() {
        assertEquals("hugin.eksempel.no", Kobling.vert("https://Hugin.eksempel.no/"));
        assertEquals("hugin.eksempel.no", Kobling.vert(" https://hugin.eksempel.no:443 "));
        assertEquals("192.168.1.20:18300", Kobling.vert("https://192.168.1.20:18300"));
        for (String feil : new String[]{null, "", "hugin.eksempel.no", "http://hugin.eksempel.no", "https://", "https://a@b.no/",
            "https://b.no/sti", "https://b.no/?a=1", "https://b.no/#a", "https://b.no:0/", "https://b.no:70000/",
            "file:///etc/hosts", "javascript:alert(1)", "https://b.no\\@ond.no/"}) assertNull(feil, Kobling.vert(feil));
    }

    @Test public void navigasjonenHolderSegPaaServeren() {
        assertTrue(Kobling.samme("https://hugin.eksempel.no/?ui=android#x", "hugin.eksempel.no"));
        assertTrue(Kobling.samme("https://hugin.eksempel.no:443/", "hugin.eksempel.no"));
        for (String feil : new String[]{"https://hugin.eksempel.no.ond.no/", "https://hugin.eksempel.no:8443/", "http://hugin.eksempel.no/",
            "https://hugin.eksempel.no@ond.no/", "https://ond.no/https://hugin.eksempel.no/"}) assertFalse(feil, Kobling.samme(feil, "hugin.eksempel.no"));
        assertFalse(Kobling.samme("https://hugin.eksempel.no/", null));
    }

    @Test public void innloggingssidenKjennesIgjen() {
        assertEquals("os.eksempel.no", Kobling.skjoldOs("https://os.eksempel.no/mobil/Hugin#connect"));
        assertEquals("192.168.1.20:8443", Kobling.skjoldOs("https://192.168.1.20:8443/mobil/hugin#cloud"));
        for (String feil : new String[]{"http://os.eksempel.no/mobil/Hugin#connect", "https://os.eksempel.no/mobil/Drive#connect",
            "https://os.eksempel.no/mobil/Hugin/x", "https://os.eksempel.no/mobil/Hugin?a=1", "https://a@os.eksempel.no/mobil/Hugin"})
            assertNull(feil, Kobling.skjoldOs(feil));
        assertTrue(Kobling.iNettleser("https://os.eksempel.no/mobil/Hugin#register"));
        assertTrue(Kobling.iNettleser("https://os.eksempel.no/mobil/Hugin#reset"));
        assertFalse(Kobling.iNettleser("https://os.eksempel.no/mobil/Hugin#connect"));
    }

    @Test public void kodenLesesBareMedRiktigForm() {
        String ref = "0123456789abcdef".repeat(2), bevis = "0123456789abcdef".repeat(4);
        Kobling.Start s = Kobling.lesStart("{\"ref\":\"" + ref + "\",\"proof\":\"" + bevis + "\",\"code\":\"012345\",\"trust\":null}");
        assertNotNull(s);
        assertEquals("012345", s.kode());
        assertEquals("https://os.eksempel.no/mobil/Hugin#pair-" + ref, Kobling.godkjenning("os.eksempel.no", s));
        assertFalse(Kobling.godkjenning("os.eksempel.no", s).contains(bevis));
        assertEquals("{\"ref\":\"" + ref + "\",\"proof\":\"" + bevis + "\"}", Kobling.hentKropp(s));
        assertNull(Kobling.lesStart("{\"ref\":\"" + ref + "\",\"proof\":\"" + bevis + "\",\"code\":\"12345\"}"));
        assertNull(Kobling.lesStart("{\"ref\":\"../x\",\"proof\":\"" + bevis + "\",\"code\":\"123456\"}"));
        assertNull(Kobling.lesStart("<html>"));
    }

    @Test public void tilgangenGaarBareTilServerenSkjoldOppgir() {
        String lokal = "https://192.168.1.20:18300/", ute = "https://hugin.eksempel.no/";
        assertEquals(TILGANG, Kobling.lesTilgang(svar("hugin", TILGANG, lokal, ute), "os.eksempel.no", "hugin.eksempel.no").tilgang());
        assertEquals(TILGANG, Kobling.lesTilgang(svar("hugin", TILGANG, lokal, ""), "192.168.1.20:8443", "192.168.1.20:18300").tilgang());
        Kobling.Svar ond = Kobling.lesTilgang(svar("hugin", TILGANG, lokal, ute), "os.eksempel.no", "hugin.ond.no");
        assertTrue(ond.fremmed());
        assertFalse(Kobling.lesTilgang(svar("hugin", TILGANG, lokal, ute), "os.eksempel.no", "hugin.eksempel.no").fremmed());
        assertTrue(Kobling.lesTilgang("{\"token\":\"" + TILGANG + "\",\"app\":\"hugin\"}", "os.eksempel.no", "hugin.eksempel.no").fremmed());
    }

    @Test public void tilgangForAndreApperAvvises() {
        for (String feil : new String[]{svar("drive", TILGANG, "", "https://hugin.eksempel.no/"),
            svar("hugin", "skm_kort", "", "https://hugin.eksempel.no/"), svar("hugin", TILGANG + "; Domain=ond.no", "", "https://hugin.eksempel.no/"), "", "[]"}) {
            Kobling.Svar s = Kobling.lesTilgang(feil, "os.eksempel.no", "hugin.eksempel.no");
            assertNull(feil, s.tilgang());
            assertFalse(feil, s.fremmed());
        }
    }

    @Test public void kapselenErLukketForNettsiden() {
        String k = Kobling.kapsel(TILGANG);
        assertTrue(k.startsWith("__Host-skjold-app=" + TILGANG + "; Path=/; Secure; HttpOnly; SameSite=Strict"));
        assertFalse(k.contains("Domain"));
        assertTrue(k.endsWith("Max-Age=7776000"));
        assertEquals(TILGANG, Kobling.tilgangFra("a=b; __Host-skjold-app=" + TILGANG));
        for (String feil : new String[]{null, "", "a=b", "__Host-skjold-app=", "x__Host-skjold-app=" + TILGANG, "__Host-skjold-app=" + TILGANG + "x"})
            assertNull(feil, Kobling.tilgangFra(feil));
    }

    @Test public void domenetFinnerSkjoldOs() {
        assertEquals(List.of("eksempel.no", "sky.eksempel.no"), Kobling.skjoldSteder("eksempel.no"));
        for (String bare : new String[]{"sky.eksempel.no", "eksempel.no:8443", "192.168.1.20", "192.168.1.20:8443", "server"})
            assertEquals(List.of(bare), Kobling.skjoldSteder(bare));
        String merke = "{\"pin\":\"sha256:" + "a".repeat(64) + "\",\"short\":\"AAAA\",\"issuer\":\"/skjold-ca.crt\"}";
        assertTrue(Kobling.erSkjoldOs(200, merke));
        assertTrue(Kobling.erSkjoldOs(200, "null"));
        for (String feil : new String[]{"", "{}", "[]", "<html>", "{\"pin\":\"sha256:kort\",\"short\":\"A\",\"issuer\":\"/x\"}"}) assertFalse(feil, Kobling.erSkjoldOs(200, feil));
        assertFalse(Kobling.erSkjoldOs(404, merke));
    }

    @Test public void utenAapenServerBrukesAdresseneFraSkjold() {
        String lokal = "https://192.168.1.20:18300/", ute = "https://hugin.eksempel.no/";
        Kobling.Svar s = Kobling.lesTilgang(svar("hugin", TILGANG, lokal, ute), "sky.eksempel.no", null);
        assertEquals(TILGANG, s.tilgang());
        assertFalse(s.fremmed());
        assertEquals(List.of("192.168.1.20:18300", "hugin.eksempel.no"), s.steder());
        assertEquals(List.of(), Kobling.lesTilgang(svar("hugin", TILGANG, "", "http://hugin.eksempel.no/"), "sky.eksempel.no", null).steder());
    }

    @Test public void bareHuginAapnes() {
        assertTrue(Kobling.erHugin(200, "hugin", ""));
        assertTrue(Kobling.erHugin(200, null, "<!doctype html><title>Hugin — RSS-leser</title>"));
        assertFalse(Kobling.erHugin(200, "drive", "<title>Skjold · Velkomst</title>"));
        assertFalse(Kobling.erHugin(200, null, "<title>Example</title>"));
        assertFalse(Kobling.erHugin(502, "hugin", ""));
    }
}
