package no.kristo.skjold.login;

import android.app.Activity;
import android.app.AlertDialog;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import android.net.Uri;
import android.os.Build;
import android.os.SystemClock;
import androidx.credentials.*;
import androidx.credentials.exceptions.GetCredentialCancellationException;
import androidx.credentials.exceptions.GetCredentialException;
import org.json.JSONObject;
import java.io.IOException;
import java.util.*;
import java.util.concurrent.*;
import okhttp3.*;

/** Only the final app callback leaves this class. Never export the Cloud session to JS or the browser. */
public final class SkjoldLogin {
    private final String CLOUD;
    private SkjoldLogin(String cloud) { CLOUD = cloud; }
    private static final ScheduledExecutorService IO = Executors.newSingleThreadScheduledExecutor();
    private static final OkHttpClient HTTP = new OkHttpClient.Builder()
        .followRedirects(false).followSslRedirects(false).retryOnConnectionFailure(false)
        .callTimeout(15, TimeUnit.SECONDS).build();

    public interface Result { void done(String url); } // null: use existing browser flow, empty: cancelled

    private final Map<String,List<Cookie>> jars = new HashMap<>();
    private static String origin(HttpUrl u) {
        return u.scheme() + "://" + u.host() + (u.port() == 443 ? "" : ":" + u.port());
    }

    // Some apps find the user's server and then authorize it in a second call.
    // Keep the session only in memory, for that next step, and discard it after 45 seconds.
    private static SkjoldLogin discovery;
    private String server;
    private long deadline;
    private static synchronized SkjoldLogin take(HttpUrl start, String CLOUD) {
        SkjoldLogin previous = discovery;
        discovery = null;
        if (previous != null && previous.CLOUD.equals(CLOUD) && previous.deadline > SystemClock.elapsedRealtime()
                && (previous.server.equals(origin(start)) || (origin(start).equals(CLOUD)
                && "/oauth/authorize".equals(start.encodedPath())))) return previous;
        return null;
    }
    private static synchronized void save(SkjoldLogin session) {
        discovery = session;
        IO.schedule(() -> {
            synchronized (SkjoldLogin.class) { if (discovery == session) discovery = null; }
        }, 45, TimeUnit.SECONDS);
    }


    public static boolean supported(String url, String domain) {
        HttpUrl u = HttpUrl.parse(url);
        if (u == null || !u.isHttps() || !u.username().isEmpty() || !u.password().isEmpty()) return false;
        for (String key : new String[]{"metode","login_hint"}) {
            String method = u.queryParameter(key);
            if (method != null && !method.isEmpty() && !method.equals("valg") && !method.equals("passkey")) return false;
        }
        if (u.queryParameter("link") != null) return false;
        return (cloudPath(u) && !domain.isEmpty() && origin(u).equals("https://hjem." + domain)) || u.encodedPath().equals("/api/auth/skjold/start");
    }

    private static boolean cloudPath(HttpUrl u) {
        return u.encodedPath().equals("/oauth/authorize") || u.encodedPath().equals("/finn-tjeneste");
    }

    public static void login(Activity activity, String url, String callback, Result result) {
        if (activity == null || Build.VERSION.SDK_INT < 28) { result.done(null); return; }
        String domene = Domene.hent(activity);
        if (!supported(url, domene)) { result.done(null); return; }
        HttpUrl start = HttpUrl.get(url);
        String CLOUD = "https://hjem." + domene;
        if (domene.isEmpty() || (cloudPath(start) && !origin(start).equals(CLOUD))) { result.done(null); return; }
        SkjoldLogin previous = take(start, CLOUD);
        SkjoldLogin session = previous != null ? previous : new SkjoldLogin(CLOUD);
        IO.execute(() -> {
            try {
                if (previous != null) { session.finish(activity, start, callback, result); return; }
                JSONObject request = session.post("/start", new JSONObject());
                if (!domene.equals(request.getString("rpId")) && !("hjem."+domene).equals(request.getString("rpId"))) throw new IOException();
                request.remove("eldre");
                request.put("userVerification","required");
                activity.runOnUiThread(() -> session.choose(activity, request, start, callback, result));
            } catch (Exception e) { activity.runOnUiThread(() -> result.done(null)); }
        });
    }

    private void choose(Activity a, JSONObject json, HttpUrl start, String callback, Result result) {
        if (a.isFinishing() || a.isDestroyed()) { result.done(""); return; }
        try {
            GetCredentialRequest request = new GetCredentialRequest.Builder()
                .addCredentialOption(new GetPublicKeyCredentialOption(json.toString())).build();
            CredentialManager.create(a).getCredentialAsync(a, request, null, a::runOnUiThread,
                new CredentialManagerCallback<GetCredentialResponse,GetCredentialException>() {
                    public void onError(GetCredentialException e) {
                        result.done(e instanceof GetCredentialCancellationException ? "" : null);
                    }
                    public void onResult(GetCredentialResponse response) {
                        IO.execute(() -> {
                            try {
                                PublicKeyCredential credential = (PublicKeyCredential)response.getCredential();
                                JSONObject assertion = new JSONObject(credential.getAuthenticationResponseJson());
                                JSONObject body = assertion.getJSONObject("response").put("id", assertion.getString("id"));
                                if (body.isNull("userHandle")) body.remove("userHandle");
                                if (!post("",body).getBoolean("ok")) throw new IOException();
                                finish(a, start, callback, result);
                            } catch (Exception e) { a.runOnUiThread(() -> result.done(null)); }
                        });
                    }
                });
        } catch (RuntimeException e) { result.done(null); }
    }

    private JSONObject post(String suffix, JSONObject json) throws Exception {
        Request req = new Request.Builder().url(CLOUD + "/api/inn/passkey" + suffix)
            .header("Origin", CLOUD).post(RequestBody.create(MediaType.get("application/json"), json.toString())).build();
        try (Response r = execute(req)) {
            if (!r.isSuccessful() || r.body() == null) throw new IOException();
            return new JSONObject(r.body().string());
        }
    }

    // Separate exact-origin cookie jars, including when a server is a sibling of Cloud.
    private Response execute(Request req) throws IOException {
        HttpUrl u = req.url();
        List<Cookie> jar = jars.computeIfAbsent(origin(u), k -> new ArrayList<>());
        StringJoiner header = new StringJoiner("; ");
        for (Cookie c : jar) if (c.matches(u) && c.expiresAt() > System.currentTimeMillis())
            header.add(c.name() + "=" + c.value());
        if (header.length() > 0) req = req.newBuilder().header("Cookie",header.toString()).build();
        Response r = HTTP.newCall(req).execute();
        for (Cookie c : Cookie.parseAll(u,r.headers())) {
            jar.removeIf(old -> old.name().equals(c.name()) && old.path().equals(c.path()));
            jar.add(c);
        }
        return r;
    }

    // Older Notat servers return a confirmation page instead of a redirect.
    // Never execute HTML. Require the original state, an exact callback and explicit confirmation.
    private static final Pattern NOTAT = Pattern.compile(
        "href=\\\"skjoldnotat://innlogget[?]state=([a-f0-9]{36})&amp;kode=([A-Za-z0-9_-]{43})\\\"");
    private void confirmNotat(Activity a, HttpUrl start, Response response, Result result) throws IOException {
        Matcher link = NOTAT.matcher(response.peekBody(32768).string());
        if (!link.find() || !link.group(1).equals(start.queryParameter("state"))) throw new IOException();
        String next = "skjoldnotat://innlogget?state=" + link.group(1) + "&kode=" + link.group(2);
        a.runOnUiThread(() -> {
            if (a.isFinishing() || a.isDestroyed()) { result.done(""); return; }
            new AlertDialog.Builder(a).setTitle("Var det deg?")
                .setMessage("Startet du innloggingen i Skjold Notat på " + start.host() + "?")
                .setPositiveButton("Ja, fortsett", (d,w) -> result.done(next))
                .setNegativeButton("Avbryt", (d,w) -> result.done(""))
                .setOnCancelListener(d -> result.done("")).show();
        });
    }

    // Follow redirects only. Account selection, consent or an extra factor require the interactive flow.
    private void finish(Activity a, HttpUrl start, String callback, Result result) throws IOException {
        HttpUrl u = start;
        String service = origin(start);
        boolean authorized = false;
        for (int i=0; i<6; i++) {
            boolean cloud = CLOUD.equals(origin(u));
            if (cloud && !cloudPath(u)) throw new IOException();
            if (!cloud && (!service.equals(origin(u)) || (i > 0 && (!authorized ||
                    !u.encodedPath().equals("/api/auth/skjold/callback"))))) throw new IOException();
            if (cloud && u.encodedPath().equals("/oauth/authorize")) {
                String target = u.queryParameter("redirect_uri");
                if (target == null || !(target.equals(callback) || target.equals(callback.replace("://finn","://auth"))
                    || (!service.equals(CLOUD) && target.equals(service + "/api/auth/skjold/callback")))) throw new IOException();
                authorized = true;
            }
            try (Response r = execute(new Request.Builder().url(u).build())) {
                if (r.code() == 200 && !cloud && authorized && "skjoldnotat://innlogget".equals(callback)) {
                    confirmNotat(a, start, r, result);
                    return;
                }
                String next = r.header("Location");
                if (!r.isRedirect() || next == null) throw new IOException();
                if (next.startsWith(callback + "?") || (authorized && next.startsWith(callback.replace("://finn","://auth") + "?"))) {
                    if (!cloud && !authorized) throw new IOException();
                    if (cloud && !authorized && callback.endsWith("://finn")) {
                        String address = Uri.parse(next).getQueryParameter("server");
                        HttpUrl base = address == null ? null : HttpUrl.parse(address);
                        if (base != null && base.isHttps()) {
                            server = origin(base);
                            deadline = SystemClock.elapsedRealtime() + 45000;
                            save(this);
                        }
                    }
                    a.runOnUiThread(() -> result.done(next));
                    return;
                }
                u = u.resolve(next);
                if (u == null || !u.isHttps() || !u.username().isEmpty() || !u.password().isEmpty()) throw new IOException();
            }
        }
        throw new IOException();
    }
}
