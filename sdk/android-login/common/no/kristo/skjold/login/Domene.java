package no.kristo.skjold.login;

import android.app.*;
import android.content.*;
import android.content.pm.*;
import android.database.Cursor;
import android.net.Uri;
import android.os.*;
import android.widget.EditText;
import java.util.Locale;

/** Bare installasjonsdomene. Begge sider sjekker signaturen før de deler noe. */
public final class Domene extends ContentProvider {
    private static final String SUFFIX = ".skjolddomene";
    private static final String PREF = "skjold-domene";
    private static final String[] PAKKER = {"bilder","drive","musikk","dokument","regneark","presentasjon","kontor","huske","nettleser","huske.mobil","media","torden","notat","skriv","no.kristo.kalender","no.kristo.finanshub"};
    private static Bundle lokal(Context c) {
        SharedPreferences p = c.getSharedPreferences(PREF,0);
        Bundle b = new Bundle();
        b.putString("domene",p.getString("domene",""));
        b.putLong("tid",p.getLong("tid",0));
        return b;
    }
    private static boolean gyldig(String d) {
        return d != null && d.length() <= 248 && d.matches("([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z]{2,63}");
    }
    @Override public Bundle call(String metode,String arg,Bundle extras) {
        Context c = getContext();
        if (c == null || !"les".equals(metode) ||
            c.getPackageManager().checkSignatures(Binder.getCallingUid(),android.os.Process.myUid()) != PackageManager.SIGNATURE_MATCH)
            throw new SecurityException();
        return lokal(c);
    }
    private static void lagre(Context c,String d,long tid) {
        c.getSharedPreferences(PREF,0).edit().putString("domene",d).putLong("tid",tid).apply();
    }
    public static String hent(Context c) {
        Bundle b = lokal(c);
        PackageManager pm = c.getPackageManager();
        for (String navn : PAKKER) {
            String pkg = navn.startsWith("no.") ? navn : "no.kristo.skjold."+navn;
            if (pkg.equals(c.getPackageName())) continue;
            try {
                ProviderInfo info = pm.resolveContentProvider(pkg+SUFFIX,0);
                if (info == null || !pkg.equals(info.packageName) ||
                    pm.checkSignatures(c.getPackageName(),pkg) != PackageManager.SIGNATURE_MATCH) continue;
                Bundle v = c.getContentResolver().call(Uri.parse("content://"+pkg+SUFFIX),"les",null,null);
                if (v != null && v.getLong("tid") > b.getLong("tid") && gyldig(v.getString("domene"))) b=v;
            } catch (RuntimeException utilgjengelig) { /* Appen kan være stoppet. */ }
        }
        String d=b.getString("domene","");
        if (!gyldig(d)) return "";
        lagre(c,d,b.getLong("tid"));
        return d;
    }
    public interface Valg { void done(String verdi); }
    public static void velg(Activity a, String gammel, Valg svar) {
        if (a == null || a.isFinishing()) { svar.done(null); return; }
        EditText felt = new EditText(a);
        felt.setHint("eksempel.no"); felt.setText(gammel); felt.setSingleLine();
        felt.setInputType(android.text.InputType.TYPE_CLASS_TEXT | android.text.InputType.TYPE_TEXT_VARIATION_URI);
        AlertDialog dialog = new AlertDialog.Builder(a).setTitle("Ditt Skjold-domene")
            .setMessage("Skriv hoveddomenet uten hjem. Det brukes i Skjold-appene på enheten.")
            .setView(felt).setPositiveButton("Lagre",null).setNegativeButton("Avbryt",(d,w)->svar.done(null))
            .setOnCancelListener(d->svar.done(null)).show();
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v->{
            String d=felt.getText().toString().trim().toLowerCase(Locale.ROOT);
            if (!gyldig(d)) { felt.setError("Skriv et domene som eksempel.no"); return; }
            lagre(a,d,System.currentTimeMillis()); dialog.dismiss(); svar.done(d);
        });
    }
    @Override public boolean onCreate(){return true;}
    @Override public Cursor query(Uri u,String[] p,String s,String[] a,String o){return null;}
    @Override public String getType(Uri u){return null;}
    @Override public Uri insert(Uri u,ContentValues v){throw new UnsupportedOperationException();}
    @Override public int delete(Uri u,String s,String[] a){throw new UnsupportedOperationException();}
    @Override public int update(Uri u,ContentValues v,String s,String[] a){throw new UnsupportedOperationException();}
}
