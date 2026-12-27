package no.skjold.hugin;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.SystemClock;
import android.webkit.*;
import android.widget.Toast;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;

/** Hugin i en låst WebView: enten den lokale siden, eller serveren eieren har valgt. */
public final class MainActivity extends Activity {
    private static final String LOKAL = "file:///android_asset/Hugin.html";
    private WebView web;
    /** Serveren som er åpen, eller null på den lokale siden. */
    private String server;
    private ValueCallback<Uri[]> filer;
    private AlertDialog kode;
    private final ExecutorService arbeider = Executors.newCachedThreadPool();
    /** Øker for hvert nytt forsøk, så et gammelt svar aldri virker inn på et nytt valg. */
    private final AtomicInteger forsok = new AtomicInteger();

    private void si(String tekst) { Toast.makeText(this, tekst, Toast.LENGTH_LONG).show(); }

    private void velger(boolean feilet) {
        avbryt();
        server = null;
        if (feilet) si(getString(R.string.server_borte));
        web.loadUrl(LOKAL);
    }

    private void avbryt() {
        forsok.incrementAndGet();
        if (kode != null) kode.dismiss();
        kode = null;
    }

    private void apne(String vert) {
        server = vert;
        web.loadUrl("https://" + vert + "/?ui=android");
    }

    private void nettleser(String adresse) {
        try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(adresse))); }
        catch (ActivityNotFoundException feil) { si(getString(R.string.ingen_nettleser)); }
    }

    // ── Serveren ──

    /** Åpner bare adressen når det faktisk er Hugin som svarer der. */
    private void velgServer(String vert) {
        avbryt();
        int nr = forsok.get();
        si(getString(R.string.sjekker));
        arbeider.execute(() -> {
            boolean funnet = false;
            try {
                HttpURLConnection c = koble("https://" + vert + "/?ui=android");
                try {
                    int status = c.getResponseCode();
                    funnet = Kobling.erHugin(status, c.getHeaderField("X-Skjold-App"), status == 200 ? les(c, 8192) : "");
                } finally { c.disconnect(); }
            } catch (IOException feil) { /* Vises som at Hugin ikke ble funnet. */ }
            boolean ok = funnet;
            paaSkjerm(nr, () -> {
                if (!ok) { si(getString(R.string.ikke_hugin, vert)); return; }
                getPreferences(MODE_PRIVATE).edit().putString("server", vert).apply();
                apne(vert);
            });
        });
    }

    private static HttpURLConnection koble(String adresse) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(adresse).openConnection();
        c.setInstanceFollowRedirects(false);
        c.setConnectTimeout(10_000);
        c.setReadTimeout(10_000);
        return c;
    }

    private static String les(HttpURLConnection c, int maks) throws IOException {
        try (InputStream inn = c.getInputStream()) {
            ByteArrayOutputStream ut = new ByteArrayOutputStream();
            byte[] bit = new byte[4096];
            for (int n; ut.size() < maks && (n = inn.read(bit)) > 0; ) ut.write(bit, 0, n);
            return new String(ut.toByteArray(), StandardCharsets.UTF_8);
        }
    }

    private void paaSkjerm(int nr, Runnable r) {
        runOnUiThread(() -> { if (nr == forsok.get() && !isDestroyed()) r.run(); });
    }

    // ── Innlogging med Skjold OS: kode her, godkjenning i systemnettleseren ──

    private record Post(int status, String svar) {}

    private static Post post(String adresse, String kropp) throws IOException {
        HttpURLConnection c = koble(adresse);
        try {
            c.setRequestMethod("POST");
            c.setDoOutput(true);
            c.setRequestProperty("Content-Type", "application/json");
            c.getOutputStream().write(kropp.getBytes(StandardCharsets.UTF_8));
            int status = c.getResponseCode();
            return new Post(status, status == 200 ? les(c, 65536) : "");
        } finally { c.disconnect(); }
    }

    private void loggInn(String os) {
        avbryt();
        int nr = forsok.get();
        String maal = server;
        arbeider.execute(() -> {
            int feil = R.string.paring_feilet;
            try {
                Post svar = post("https://" + os + Kobling.START, Kobling.startKropp());
                Kobling.Start start = svar.status() == 200 ? Kobling.lesStart(svar.svar()) : null;
                if (start != null) {
                    long slutt = SystemClock.elapsedRealtime() + Kobling.KODETID_MS;
                    paaSkjerm(nr, () -> visKode(os, start));
                    feil = R.string.kode_utlopt;
                    while (nr == forsok.get() && SystemClock.elapsedRealtime() < slutt) {
                        Thread.sleep(Kobling.VENT_MS);
                        if (nr != forsok.get()) return;
                        try { svar = post("https://" + os + Kobling.HENT, Kobling.hentKropp(start)); }
                        catch (IOException brudd) { continue; /* Nettet kan falle ut mens nettleseren er fremme. */ }
                        if (svar.status() == 202) continue;
                        Kobling.Svar t = svar.status() == 200 ? Kobling.lesTilgang(svar.svar(), os, maal) : new Kobling.Svar(null, false);
                        if (t.tilgang() != null) { paaSkjerm(nr, () -> tilkoblet(maal, t.tilgang())); return; }
                        feil = t.fremmed() ? R.string.annen_server : R.string.paring_feilet;
                        break;
                    }
                }
            } catch (IOException brudd) { /* Meldingen er satt over. */
            } catch (InterruptedException stopp) { return; }
            int melding = feil;
            paaSkjerm(nr, () -> { avbryt(); si(getString(melding)); });
        });
    }

    private void visKode(String os, Kobling.Start start) {
        String pen = start.kode().substring(0, 3) + " " + start.kode().substring(3);
        kode = new AlertDialog.Builder(this)
            .setTitle(getString(R.string.kode_tittel, pen))
            .setMessage(getString(R.string.kode_tekst, os))
            .setNegativeButton(R.string.avbryt, (d, w) -> avbryt())
            .setPositiveButton(R.string.kode_apne, null)
            .setOnCancelListener(d -> avbryt())
            .setCancelable(true).create();
        kode.setCanceledOnTouchOutside(false);
        kode.show();
        // Koden blir stående når nettleseren åpnes, så den kan leses igjen.
        kode.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v -> nettleser(Kobling.godkjenning(os, start)));
    }

    private void tilkoblet(String maal, String tilgang) {
        avbryt();
        CookieManager.getInstance().setCookie("https://" + maal + "/", Kobling.kapsel(tilgang), ok -> {
            CookieManager.getInstance().flush();
            if (Boolean.TRUE.equals(ok) && maal.equals(server)) apne(maal);
            else si(getString(R.string.paring_feilet));
        });
    }

    // ── Siden ──

    @SuppressLint("SetJavaScriptEnabled")
    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.hugin_bunn));
        web.setOnApplyWindowInsetsListener((v, insets) -> {
            v.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets;
        });
        setContentView(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setAllowUniversalAccessFromFileURLs(false);
        s.setAllowFileAccessFromFileURLs(false);
        s.setUserAgentString(s.getUserAgentString() + " HuginMobile/1");
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView w, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if (filer != null) filer.onReceiveValue(null);
                filer = cb;
                try {
                    startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), 7);
                } catch (ActivityNotFoundException e) { filer = null; cb.onReceiveValue(null); }
                return true;
            }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest r) {
                if (!r.isForMainFrame()) return true;
                String u = r.getUrl().toString();
                if ("hugin://choose-server".equals(u)) {
                    getPreferences(MODE_PRIVATE).edit().remove("server").apply();
                    velger(false);
                    return true;
                }
                if (server == null) {
                    // Den lokale siden kan bare be om en ny server.
                    if (u.endsWith("/?ui=android")) {
                        String vert = Kobling.vert(u.substring(0, u.length() - "?ui=android".length()));
                        if (vert == null) si(getString(R.string.ugyldig)); else velgServer(vert);
                        return true;
                    }
                } else {
                    if (Kobling.samme(u, server)) return false;
                    String os = Kobling.skjoldOs(u);
                    if (os != null && Kobling.samme(w.getUrl(), server)) {
                        if (Kobling.iNettleser(u)) nettleser(u); else loggInn(os);
                        return true;
                    }
                }
                String type = r.getUrl().getScheme();
                if (r.hasGesture() && ("https".equals(type) || "http".equals(type))) nettleser(u);
                return true;
            }
            @Override public void onReceivedError(WebView w, WebResourceRequest r, WebResourceError e) {
                if (r.isForMainFrame() && server != null) velger(true);
            }
            @Override public void onReceivedHttpError(WebView w, WebResourceRequest r, WebResourceResponse res) {
                if (r.isForMainFrame() && server != null) velger(true);
            }
            @Override public void onReceivedSslError(WebView w, SslErrorHandler h, android.net.http.SslError e) {
                h.cancel();
                if (server != null && Kobling.samme(e.getUrl(), server)) velger(true);
            }
            @Override public boolean onRenderProcessGone(WebView w, RenderProcessGoneDetail d) {
                recreate();
                return true;
            }
        });
        String sist = getPreferences(MODE_PRIVATE).getString("server", null);
        if (sist != null) apne(sist); else velger(false);
    }

    @Override protected void onDestroy() {
        avbryt();
        arbeider.shutdownNow();
        web.destroy();
        super.onDestroy();
    }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code == 7 && filer != null) {
            Uri u = result == RESULT_OK && data != null ? data.getData() : null;
            filer.onReceiveValue(u != null && "content".equals(u.getScheme()) ? new Uri[]{u} : null);
            filer = null;
        }
    }

    @Override public void onBackPressed() {
        web.evaluateJavascript("typeof window.huginBack==='function' && window.huginBack()", svar -> {
            if (!"true".equals(svar)) finish();
        });
    }
}
