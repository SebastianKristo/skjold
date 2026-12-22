package no.kristo.skjold.del;

import android.app.PendingIntent;
import android.appwidget.*;
import android.content.*;
import android.content.res.Configuration;
import android.graphics.*;
import android.net.Uri;
import android.os.*;
import android.util.*;
import android.widget.RemoteViews;
import org.json.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.Map;

public abstract class BilderWidget extends AppWidgetProvider {
    public static final class PixelAlbum extends BilderWidget {}
    public static final class PixelBackup extends BilderWidget {}
    public static final class GalaxyAlbum extends BilderWidget {}
    public static final class GalaxyBackup extends BilderWidget {}

    boolean backup(){ return this instanceof PixelBackup || this instanceof GalaxyBackup; }
    boolean pixel(){ return this instanceof PixelAlbum || this instanceof PixelBackup; }

    static File file(Context c,String key){ return new File(c.getNoBackupFilesDir(),"widget-"+key); }
    static JSONObject read(Context c,String key){
        try (BufferedReader in=new BufferedReader(new InputStreamReader(new FileInputStream(file(c,key)),StandardCharsets.UTF_8))){
            return new JSONObject(in.readLine());
        } catch(Exception ignored){ return new JSONObject(); }
    }

    public static synchronized void write(Context c,String key,String value) throws Exception {
        boolean clear=key.equals("clear");
        if(clear){
            for(String k:new String[]{"photos","backup"})new AtomicFile(file(c,k)).delete();
        }else{
            if(key.equals("offline")){
                key="photos";
                value=read(c,key).put("offline",true).toString();
            }
            if(!key.equals("backup") && !key.equals("photos"))return;
            AtomicFile cache=new AtomicFile(file(c,key));
            FileOutputStream out=cache.startWrite();
            try{out.write(value.getBytes(StandardCharsets.UTF_8));cache.finishWrite(out);}
            catch(IOException e){cache.failWrite(out);throw e;}
        }
        AppWidgetManager m=AppWidgetManager.getInstance(c);
        if(m==null)return;
        for(BilderWidget w:new BilderWidget[]{new PixelAlbum(),new PixelBackup(),new GalaxyAlbum(),new GalaxyBackup()}){
            if(clear || w.backup()==key.equals("backup"))
                w.onUpdate(c,m,m.getAppWidgetIds(new ComponentName(c,w.getClass())));
        }
    }

    @Override public void onUpdate(Context c,AppWidgetManager m,int[] ids){
        for(int id:ids)update(c,m,id,m.getAppWidgetOptions(id));
    }
    @Override public void onAppWidgetOptionsChanged(Context c,AppWidgetManager m,int id,Bundle b){ update(c,m,id,b); }

    void update(Context c,AppWidgetManager m,int id,Bundle b){
        JSONObject data=read(c,backup()?"backup":"photos");
        if(Build.VERSION.SDK_INT>=31){
            ArrayList<SizeF> sizes=b.getParcelableArrayList(AppWidgetManager.OPTION_APPWIDGET_SIZES);
            if(sizes!=null && !sizes.isEmpty() && sizes.size()<=16){
                Map<SizeF,RemoteViews> views=new LinkedHashMap<>();
                for(SizeF s:sizes)views.put(s,view(c,data,s.getWidth(),s.getHeight(),sizes.size()));
                m.updateAppWidget(id,new RemoteViews(views));return;
            }
        }
        boolean land=c.getResources().getConfiguration().orientation==Configuration.ORIENTATION_LANDSCAPE;
        m.updateAppWidget(id,view(c,data,b.getInt(land?AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH:AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH,160),
          b.getInt(land?AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT:AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT,160),1));
    }

    PendingIntent link(Context c,String path){
        Intent i=new Intent(Intent.ACTION_VIEW,Uri.parse("skjoldbilder:///"+path)).setPackage(c.getPackageName()).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(c,0,i,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
    }

    RemoteViews view(Context c,JSONObject data,float width,float height,int count){
        float w=Math.max(width,104),h=Math.max(height,100);
        boolean big=h>=236 && w>=220, wide=w>=245;
        boolean night=(c.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)==Configuration.UI_MODE_NIGHT_YES;
        JSONArray cards=data.optJSONArray("cards");
        JSONObject card=cards==null?null:cards.optJSONObject(0);
        if(System.currentTimeMillis()-data.optLong("updated")>=86400000L)card=null;
        boolean actions=pixel() && wide && card!=null && !backup();
        String path=backup()?"backup":card==null?"widget":card.optString("path","widget");
        String title=card==null?"Velg et album":card.optString("title");
        String sub=card==null?"Åpne Bilder":data.optBoolean("offline")?"Frakoblet":card.optString("subtitle");
        int bg=night?0xff18191c:0xfffafafa,fg=night?Color.WHITE:0xff18191c,accent=0xffe0705a;
        if(pixel()){
            bg=night?0xff17483f:0xffc6ece3;
            accent=night?0xffa1e7d6:0xff14574e;
            if(Build.VERSION.SDK_INT>=31){
                bg=c.getColor(night?android.R.color.system_accent1_800:android.R.color.system_accent1_100);
                accent=c.getColor(night?android.R.color.system_accent1_100:android.R.color.system_accent1_800);
            }
        }
        // Limit combined RemoteViews bitmap memory across all orientation/size variants.
        float scale=Math.min(2.5f,(float)Math.sqrt(420000f/(count*w*h)));
        Bitmap bitmap=Bitmap.createBitmap(Math.round(w*scale),Math.round(h*scale),Bitmap.Config.ARGB_8888);
        Canvas g=new Canvas(bitmap);g.scale(scale,scale);
        Paint p=new Paint(Paint.ANTI_ALIAS_FLAG|Paint.FILTER_BITMAP_FLAG);
        clip(g,0,0,w,h,pixel()?30:26);g.drawColor(bg);
        if(backup()){
            int total=data.optInt("total"),left=data.optInt("remaining");
            title=!data.has("enabled")?"Åpne Bilder":!data.optBoolean("enabled")?"Backup er av":
                "error".equals(data.optString("state"))?"Sjekk backup":"waiting".equals(data.optString("state"))?"Backup venter":
                "checking".equals(data.optString("state"))?"Sjekker bilder":left>0?left+" gjenstår":total>0?"Alt er sikret":"Ingen bilder";
            sub=total>0 && data.optBoolean("enabled")?(total-left)+" av "+total:"";
            mark(g,p,w-28,24);
            text(g,p,"Backup",15,28,w-54,13,fg,false);
            text(g,p,title,15,h*.54f,w-28,19,fg,true);
            if(!sub.isEmpty()){
                bar(g,p,15,h*.65f,w-15,h*.65f+6,0x40888888);
                bar(g,p,15,h*.65f,15+(w-30)*Math.max(0,total-left)/total,h*.65f+6,accent);
                text(g,p,sub,15,h-13,w-30,13,fg,false);
            }
        }else if(card==null){
            mark(g,p,w/2,h/2-26);
            text(g,p,title,15,h/2+9,w-30,17,fg,true);
            text(g,p,sub,15,h/2+30,w-30,13,fg,false);
        }else{
            JSONArray pics=card.optJSONArray("pics");
            if(pixel()){
                if(big){
                    text(g,p,title,18,31,w-60,22,fg,true);mark(g,p,w-28,24);
                    text(g,p,sub,18,51,w-35,13,fg,false);
                    tiles(g,p,pics,10,62,w-10,h-62);
                }else if(wide){
                    photo(g,p,pics,0,9,9,w*.48f,h-9,24);
                    text(g,p,title,w*.52f,32,w*.45f,21,fg,true);
                    text(g,p,sub,w*.52f,51,w*.45f,13,fg,false);
                }else{
                    photo(g,p,pics,0,9,9,w-9,h-37,32);
                    text(g,p,title,14,h-15,w-28,15,fg,true);
                }
                if(actions){
                    float x=big?8:w*.5f,mid=(x+w-8)/2;
                    bar(g,p,x,h-55,mid-2,h-7,accent);
                    bar(g,p,mid+2,h-55,w-8,h-7,night?0xff303439:0xfffaffff);
                    p.setTextAlign(Paint.Align.CENTER);
                    text(g,p,"Søk",(x+mid)/2,h-26,mid-x-8,15,bg,true);
                    text(g,p,"Favoritter",(mid+w-8)/2,h-26,mid-x-9,14,fg,true);
                    p.setTextAlign(Paint.Align.LEFT);
                }
            }else{
                if(w>470)tiles(g,p,pics,0,0,w,h-73);
                else photo(g,p,pics,0,0,0,w,wide?h-70:h,0);
                if(!wide){
                    p.setShader(new LinearGradient(0,h*.35f,0,h,0,0xee000000,Shader.TileMode.CLAMP));
                    g.drawRect(0,0,w,h,p);p.setShader(null);fg=Color.WHITE;
                }
                text(g,p,title,16,h-38,w-(wide?62:32),19,fg,true);
                text(g,p,sub,16,h-17,w-32,13,fg,false);
                mark(g,p,w-28,wide?h-34:23);
            }
        }
        RemoteViews v=new RemoteViews(c.getPackageName(),R.layout.bilder_widget);
        v.setImageViewBitmap(R.id.bilder_card,bitmap);
        v.setContentDescription(R.id.bilder_card,title+" "+sub);
        v.setOnClickPendingIntent(R.id.bilder_card,link(c,path));
        if(actions){
            v.setViewVisibility(R.id.bilder_actions,android.view.View.VISIBLE);
            v.setViewPadding(R.id.bilder_actions,big?0:Math.round(w*.5f*c.getResources().getDisplayMetrics().density),0,0,0);
            v.setOnClickPendingIntent(R.id.bilder_search,link(c,"utforsk"));
            v.setOnClickPendingIntent(R.id.bilder_favs,link(c,"favoritter"));
        }
        return v;
    }
    static void mark(Canvas g,Paint p,float x,float y){
        int[] cols={0xe07a8cff,0xe05fb3a1,0xe0f0c46a,0xe0e0705a,0xe0b04a9a};
        for(int i=0;i<5;i++){
            g.save();g.rotate((i-2)*36,x,y+7);p.setColor(cols[i]);g.drawRoundRect(x-3,y-10+Math.abs(i-2)*3,x+3,y+8,3,3,p);g.restore();
        }
    }
    static void text(Canvas g,Paint p,String t,float x,float y,float max,float size,int col,boolean bold){
        p.setColor(col);p.setTypeface(bold?Typeface.DEFAULT_BOLD:Typeface.DEFAULT);p.setTextSize(size);
        float width=p.measureText(t);
        if(width>max)p.setTextSize(Math.max(11,size*max/width));
        if(p.measureText(t)>max)t=t.substring(0,p.breakText(t,true,max-p.measureText("…"),null))+"…";
        g.drawText(t,x,y,p);
    }
    static void bar(Canvas g,Paint p,float l,float t,float r,float b,int col){
        p.setColor(col);g.drawRoundRect(l,t,r,b,24,24,p);
    }
    static void clip(Canvas g,float l,float t,float r,float b,float radius){
        Path path=new Path();path.addRoundRect(l,t,r,b,radius,radius,Path.Direction.CW);g.clipPath(path);
    }
    static void tiles(Canvas g,Paint p,JSONArray pics,float l,float t,float r,float b){
        if(pics==null)return;
        float mid=pics.length()>1?l+(r-l)*.62f:r;
        photo(g,p,pics,0,l,t,mid,b,15);
        if(pics.length()>1)photo(g,p,pics,1,mid+3,t,r,pics.length()>2?(t+b)/2-1:b,15);
        if(pics.length()>2)photo(g,p,pics,2,mid+3,(t+b)/2+2,r,b,15);
    }
    static void photo(Canvas g,Paint p,JSONArray pics,int i,float l,float t,float r,float b,float radius){
        if(pics==null)return;
        try{
            byte[] bytes=Base64.decode(pics.getString(i),Base64.DEFAULT);
            Bitmap image=BitmapFactory.decodeByteArray(bytes,0,bytes.length);
            if(image==null)return;
            float k=Math.max((r-l)/image.getWidth(),(b-t)/image.getHeight());
            float x=(l+r-image.getWidth()*k)/2,y=(t+b-image.getHeight()*k)/2;
            g.save();clip(g,l,t,r,b,radius);p.setAlpha(255);
            g.drawBitmap(image,null,new RectF(x,y,r+l-x,b+t-y),p);g.restore();
        }catch(Exception ignored){}
    }
}
