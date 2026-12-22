package no.kristo.skjold.utskrift;

import android.app.PendingIntent;
import android.appwidget.*;
import android.content.*;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.AtomicFile;
import android.util.SizeF;
import android.view.View;
import android.widget.RemoteViews;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.*;
import org.json.*;

public abstract class NotaterWidget extends AppWidgetProvider {
    public static final class Google extends NotaterWidget {}
    public static final class Samsung extends NotaterWidget {}

    private static AtomicFile file(Context c) {
        return new AtomicFile(new File(c.getNoBackupFilesDir(),"notater-widget.json"));
    }

    private static synchronized String read(Context c) {
        try { return new String(file(c).readFully(), StandardCharsets.UTF_8); }
        catch (IOException ignored) { return "{}"; }
    }

    static synchronized void store(Context c, String json) throws IOException {
        if (json.equals(read(c))) return;
        AtomicFile f = file(c);
        FileOutputStream stream = f.startWrite();
        try {
            stream.write(json.getBytes(StandardCharsets.UTF_8));
            f.finishWrite(stream);
        } catch (IOException e) {
            f.failWrite(stream);
            f.delete();
            throw e;
        } finally {
            AppWidgetManager m = AppWidgetManager.getInstance(c);
            for (NotaterWidget w : new NotaterWidget[]{new Google(), new Samsung()})
                w.onUpdate(c,m,m.getAppWidgetIds(new ComponentName(c,w.getClass())));
        }
    }

    @Override public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        for (int id : ids) onAppWidgetOptionsChanged(c,m,id,m.getAppWidgetOptions(id));
    }

    @Override public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, Bundle options) {
        JSONObject data;
        try { data = new JSONObject(read(c)); } catch (JSONException e) { data = new JSONObject(); }
        boolean google = this instanceof Google;
        if (Build.VERSION.SDK_INT >= 31) {
            ArrayList<SizeF> sizes = options.getParcelableArrayList(AppWidgetManager.OPTION_APPWIDGET_SIZES);
            if (sizes != null && !sizes.isEmpty() && sizes.size() <= 16) {
                Map<SizeF,RemoteViews> views = new HashMap<>();
                for (SizeF size : sizes)
                    views.put(size,render(c,data,(int)size.getWidth(),(int)size.getHeight(),google));
                m.updateAppWidget(id,new RemoteViews(views));
                return;
            }
        }
        RemoteViews portrait = render(c,data,options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH,280),
            options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT,160),google);
        RemoteViews landscape = render(c,data,options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH,280),
            options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT,140),google);
        m.updateAppWidget(id,new RemoteViews(landscape,portrait));
    }

    private static PendingIntent link(Context c, JSONObject data, String action, JSONObject page) {
        Uri.Builder url = new Uri.Builder().scheme("skjoldnotat").authority("widget").appendPath(action)
            .appendQueryParameter("scope",data.optString("scope"));
        if (page != null) url.appendQueryParameter("id",page.optString("id"));
        Intent intent = new Intent(Intent.ACTION_VIEW,url.build()).setClassName(c,c.getPackageName()+".MainActivity")
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(c,0,intent,PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private static void show(RemoteViews v, int id, boolean visible) {
        v.setViewVisibility(id, visible ? View.VISIBLE : View.GONE);
    }

    private static String time(JSONObject page) {
        Locale nb = new Locale("nb","NO");
        String date = page.optString("date");
        if (!date.isEmpty()) {
            try {
                Date d = new SimpleDateFormat("yyyy-MM-dd",nb).parse(date);
                return new SimpleDateFormat("d. MMM",nb).format(d);
            } catch (Exception ignored) { return ""; }
        }
        long ms = page.optLong("time");
        return ms > 0 ? new SimpleDateFormat("d. MMM",nb).format(new Date(ms)) : "";
    }

    private static void row(Context c, RemoteViews parent, int column, boolean google, JSONObject data,
                            JSONObject page, int width, boolean deadline, String message) {
        RemoteViews r = new RemoteViews(c.getPackageName(),google ? R.layout.notat_rad_google : R.layout.notat_rad_samsung);
        if (page == null) {
            show(r,R.id.notat_icon,false);
            show(r,R.id.notat_sub,false);
            r.setInt(R.id.notat_name,"setMaxLines",2);
            r.setTextViewText(R.id.notat_name,message);
        } else {
            String type = page.optString("kind");
            r.setImageViewResource(R.id.notat_icon,type.equals("school") ? R.drawable.notat_school :
                type.equals("list") ? R.drawable.notat_list : R.drawable.notat_page);
            show(r,R.id.notat_icon,width>=200);
            r.setTextViewText(R.id.notat_name,page.optString("title"));
            String sub = page.optString("sub");
            if (deadline) sub = "Frist · "+sub;
            r.setTextViewText(R.id.notat_sub,width<230 && deadline ? time(page) : sub);
            r.setTextViewText(R.id.notat_time,width>=230 ? time(page) : "");
            r.setOnClickPendingIntent(R.id.notat_item,link(c,data,"page",page));
        }
        parent.addView(column,r);
    }

    static RemoteViews render(Context c, JSONObject data, int width, int height, boolean google) {
        RemoteViews v = new RemoteViews(c.getPackageName(),google ? R.layout.notat_google : R.layout.notat_samsung);
        String state = data.optString("state","out");
        boolean logged = !state.equals("out"), ready = state.equals("ready");
        boolean quick = height < 112, small = width < 225;
        JSONArray notes = data.optJSONArray("notes"), due = data.optJSONArray("due");
        if (notes == null) notes = new JSONArray();
        if (due == null) due = new JSONArray();
        JSONObject pin = data.optJSONObject("pin");
        boolean split = width>=480 && notes.length()>0 && due.length()>0;
        int left=R.id.notat_left, right=R.id.notat_right;
        int capacity = Math.max(1,(height-58)/(google ? 50 : 59));
        boolean pinned = pin!=null && (small || notes.length()==0);
        String title = quick || !ready ? "Notater" : pinned ? "Festet" : notes.length()==0 ? "Frister" :
            due.length()>0 && (capacity>=3 || split) ? "Notater" : "Nylige";
        if (data.optBoolean("offline")) title = width>=300 ? title+" · Frakoblet" : "Frakoblet";
        v.setTextViewText(R.id.notat_title,title);
        if (width < (quick ? 185 : 152)) v.setTextViewText(R.id.notat_title,"");
        show(v,R.id.notat_search,logged && !small && (google || quick));
        show(v,R.id.notat_list,logged && quick && google && width>=298);
        show(v,R.id.notat_new,logged && (!small || quick));
        show(v,R.id.notat_body,!quick);
        show(v,right,split);
        int pad = Math.round((quick ? 5 : google ? 9 : 12)*c.getResources().getDisplayMetrics().density);
        v.setViewPadding(R.id.notat_root,pad,pad,pad,pad);
        v.setOnClickPendingIntent(R.id.notat_root,link(c,data,!logged || state.equals("hidden") ? "settings" : ready ? "search" : "new",null));
        v.setOnClickPendingIntent(R.id.notat_search,link(c,data,"search",null));
        v.setOnClickPendingIntent(R.id.notat_new,link(c,data,"new",null));
        v.setOnClickPendingIntent(R.id.notat_list,link(c,data,"list",null));
        v.removeAllViews(left);
        v.removeAllViews(right);
        if (quick) return v;
        if (!ready) {
            row(c,v,left,google,data,null,width,false,!logged ? "Logg inn i Notater" :
                state.equals("hidden") ? "Vis innhold i Utseende" : "Skriv ditt første notat");
            return v;
        }
        int w = split ? width/2 : width;
        int n = split || capacity<3 ? capacity : capacity-Math.min(2,Math.min(due.length(),capacity-2));
        int used = 0;
        if (pinned) {
            row(c,v,left,google,data,pin,w,false,null);
            used++;
        }
        for (int i=0; i<notes.length() && used<n; i++) {
            JSONObject p = notes.optJSONObject(i);
            if (pinned && pin.optString("id").equals(p.optString("id"))) continue;
            row(c,v,left,google,data,p,w,false,null);
            used++;
        }
        for (int i=0; i<Math.min(due.length(),split ? capacity : capacity-used); i++)
            row(c,v,split ? right : left,google,data,due.optJSONObject(i),w,true,null);
        return v;
    }
}
