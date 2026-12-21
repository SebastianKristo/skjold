package no.kristo.skjold.login;

import android.app.Activity;
import android.content.*;
import android.net.Uri;
import android.os.Bundle;

/** Non-exported host for Credential Manager. Send the result only to this app's existing login handler. */
public class PasskeyActivity extends Activity {
    public static boolean start(Context ctx, Uri start, String callback) {
        if (!SkjoldLogin.supported(start.toString(), Domene.hent(ctx))) return false;
        Intent intent = new Intent(ctx, PasskeyActivity.class).putExtra("url",start.toString()).putExtra("callback",callback);
        if (!(ctx instanceof Activity)) intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        ctx.startActivity(intent);
        return true;
    }
    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        if (state != null) { finish(); return; }
        String start = getIntent().getStringExtra("url");
        String callback = getIntent().getStringExtra("callback");
        SkjoldLogin.login(this,start,callback, url -> {
            if (isFinishing() || isDestroyed()) return;
            try {
                if (url == null) startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(start)));
                else {
                    if (url.isEmpty()) {
                        String nonce = Uri.parse(start).getQueryParameter("state");
                        url = callback + "?error=avbrutt&state=" + Uri.encode(nonce == null ? "" : nonce);
                    }
                    startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(url)).setPackage(getPackageName())
                        .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP));
                }
            } catch (ActivityNotFoundException e) {
                android.widget.Toast.makeText(this,"Kunne ikke åpne innloggingen.",android.widget.Toast.LENGTH_SHORT).show();
            } finally { finish(); }
        });
    }
}
