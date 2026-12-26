package no.kristo.skjold.login;

import android.app.*;
import android.content.*;
import android.content.pm.*;
import android.database.Cursor;
import android.net.Uri;
import android.os.*;
import android.widget.EditText;
import java.util.*;
import java.util.concurrent.*;

/** Bare installasjonsdomene. Begge sider sjekker signaturen før de deler noe. */
public final class Domene extends ContentProvider {
    private static final String SUFFIX = ".skjolddomene";
    private static final String PREF = "skjold-domene";
    private static final long FRIST = 1800; // Appene venter høyst 2 sekunder.
    private static final String[] PAKKER = {"bilder","drive","musikk","dokument","regneark","presentasjon","kontor","huske","nettleser","huske.mobil","media","torden","notat","skriv","no.kristo.kalender","no.kristo.finanshub",
        "butikk","com.skjold.finans","com.parcelpocket.mobile","no.skjold.glimt"};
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
    private static Bundle spor(Context c,String pkg) {
        ContentProviderClient klient = null;
        try {
            PackageManager pm = c.getPackageManager();
            ProviderInfo info = pm.resolveContentProvider(pkg+SUFFIX,0);
            if (info == null || !pkg.equals(info.packageName) ||
                pm.checkSignatures(c.getPackageName(),pkg) != PackageManager.SIGNATURE_MATCH) return null;
            // Løs kobling: med en vanlig stopper Android også denne appen hvis den andre stoppes mens den svarer.
            klient = c.getContentResolver().acquireUnstableContentProviderClient(Uri.parse("content://"+pkg+SUFFIX));
            return klient == null ? null : klient.call("les",null,null);
        } catch (RemoteException | RuntimeException utilgjengelig) { return null; /* Appen kan være stoppet. */
        } finally { if (klient != null) klient.close(); }
    }
    /** Spør alle appene samtidig. De som ikke har svart innen fristen, hoppes over. */
    public static String hent(Context c) {
        Bundle b = lokal(c);
        List<Callable<Bundle>> kall = new ArrayList<>();
        for (String navn : PAKKER) {
            String pkg = navn.startsWith("no.") || navn.startsWith("com.") ? navn : "no.kristo.skjold."+navn;
            if (!pkg.equals(c.getPackageName())) kall.add(() -> spor(c,pkg));
        }
        ExecutorService arbeidere = Executors.newFixedThreadPool(kall.size(), r -> {
            Thread t = new Thread(r,"skjold-domene"); t.setDaemon(true); return t;
        });
        try {
            for (Future<Bundle> f : arbeidere.invokeAll(kall,FRIST,TimeUnit.MILLISECONDS)) {
                if (f.isCancelled()) continue;
                Bundle v = f.get();
                if (v != null && v.getLong("tid") > b.getLong("tid") && gyldig(v.getString("domene"))) b=v;
            }
        } catch (InterruptedException avbrutt) { Thread.currentThread().interrupt();
        } catch (ExecutionException feil) { /* Bruk det som er kjent. */
        } finally { arbeidere.shutdownNow(); }
        return behold(c,b);
    }
    /** Brukeren kan ha skrevet et domene mens appene ble spurt. Da går det foran, og ingenting overskrives. */
    private static synchronized String behold(Context c,Bundle funnet) {
        Bundle b = lokal(c);
        boolean ny = funnet.getLong("tid") > b.getLong("tid");
        String d = (ny ? funnet : b).getString("domene","");
        if (!gyldig(d)) return "";
        if (ny) lagre(c,d,funnet.getLong("tid"));
        return d;
    }
    /** Lagrer domenet fra appens egen side, uten dialog. Gir false når verdien ikke kan deles (ugyldig, IP-adresse eller port). */
    public static synchronized boolean lagreDomene(Context c, String domene) {
        String d = domene == null ? "" : domene.trim().toLowerCase(Locale.ROOT);
        if (!gyldig(d)) return false;
        lagre(c,d,System.currentTimeMillis());
        return true;
    }
    /**
     * Legger inn et domene appen hadde fra før (regel 3). Det får eldste tidspunkt, så alt brukeren har skrevet i en
     * annen app, går foran, også når den appen ikke rakk å svare. Et domene som alt ligger her, blir ikke rørt.
     */
    public static synchronized boolean leggInnDomene(Context c, String domene) {
        String d = domene == null ? "" : domene.trim().toLowerCase(Locale.ROOT);
        if (!gyldig(d)) return false;
        if (!gyldig(lokal(c).getString("domene",""))) lagre(c,d,1);
        return true;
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
