package no.kristo.skjold.utskrift;
import android.content.*;
import android.graphics.*;
import android.view.*;
import android.widget.*;
import android.app.*;
import java.io.*;

import org.json.*;
import org.junit.*;
import org.junit.runner.RunWith;
import org.robolectric.*;
import org.robolectric.annotation.*;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=35,qualifiers="nb-rNO-w411dp-h914dp-420dpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
public class WidgetTest {
    final Application c=RuntimeEnvironment.getApplication();
    int dp(int v){return Math.round(v*c.getResources().getDisplayMetrics().density);}
    View add(LinearLayout root,JSONObject data,int w,int h,boolean google){
        View v=NotaterWidget.render(c,data,w,h,google).apply(c,root);
        LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(dp(w),dp(h));
        p.bottomMargin=dp(16);
        root.addView(v,p);
        return v;
    }
    void render(String name,int width,int h) throws Exception{
        JSONObject data=new JSONObject("""
            {"state":"ready","scope":"test","notes":[
              {"id":"a","title":"Logiske porter","sub":"DATA1200","kind":"school","time":1797961495033},
              {"id":"b","title":"Handleliste","sub":"3 av 7 ferdig","kind":"list","time":1797875095033},
              {"id":"c","title":"Plan for prosjektmøtet","sub":"Notat","kind":"note","time":1797788695033}],
             "due":[
              {"id":"e","title":"Øving 7 · Boolsk algebra","sub":"DATA1200","kind":"school","date":"2027-01-12"},
              {"id":"g","title":"Eksamen i matematikk","sub":"TRE1000","kind":"school","date":"2027-01-18"}]}
            """);
        LinearLayout root=new LinearLayout(c);root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(dp(16),dp(16),dp(16),0);
        int w=width-32;
        View strip=add(root,data,w,60,true);
        View google=add(root,data,w,h,true);
        View samsung=add(root,data,w,h+14,false);
        int height=60+2*h+14+64;
        root.measure(View.MeasureSpec.makeMeasureSpec(dp(width),View.MeasureSpec.EXACTLY),View.MeasureSpec.makeMeasureSpec(dp(height),View.MeasureSpec.EXACTLY));
        root.layout(0,0,dp(width),dp(height));
        Bitmap img=Bitmap.createBitmap(dp(width),dp(height),Bitmap.Config.ARGB_8888);
        Canvas canvas=new Canvas(img);canvas.drawColor(0xffabb8c4);root.draw(canvas);
        File dir=new File("build/widget-tests");
        assertTrue(dir.isDirectory() || dir.mkdirs());
        try(FileOutputStream out=new FileOutputStream(new File(dir,name+".png"))){
            img.compress(Bitmap.CompressFormat.PNG,100,out);
        }
        assertTrue(samsung.findViewById(R.id.notat_new).performClick());
        assertEquals("/new",Shadows.shadowOf(c).getNextStartedActivity().getData().getPath());
        assertTrue(google.findViewById(R.id.notat_search).performClick());
        assertEquals("/search",Shadows.shadowOf(c).getNextStartedActivity().getData().getPath());
        assertTrue(google.findViewById(R.id.notat_name).getHeight()>0);
        assertEquals(w>=480?View.VISIBLE:View.GONE,samsung.findViewById(R.id.notat_right).getVisibility());
        assertEquals(View.GONE,samsung.findViewById(R.id.notat_search).getVisibility());
        assertEquals(View.VISIBLE,strip.findViewById(R.id.notat_list).getVisibility());
        assertTrue(google.findViewById(R.id.notat_item).performClick());
        Intent i=Shadows.shadowOf(c).getNextStartedActivity();
        assertEquals("/page",i.getData().getPath());
        assertEquals("a",i.getData().getQueryParameter("id"));
        assertTrue(strip.findViewById(R.id.notat_list).performClick());
        assertEquals("/list",Shadows.shadowOf(c).getNextStartedActivity().getData().getPath());
    }
    @Test public void pixel() throws Exception {render("Pixel",411,270);}
    @Test @Config(qualifiers="nb-rNO-w344dp-h882dp-night-420dpi") public void cover() throws Exception {render("Fold-ute",344,280);}
    @Test @Config(qualifiers="nb-rNO-w841dp-h701dp-land-night-420dpi") public void fold() throws Exception {render("Fold-apen",841,228);}
    @Test public void states() throws Exception {
        for(String state:new String[]{"hidden","empty","out"}){
            JSONObject data=new JSONObject().put("state",state);
            View v=add(new LinearLayout(c),data,260,160,true);
            assertTrue(((TextView)v.findViewById(R.id.notat_name)).getText().length()>0);
            assertEquals(state.equals("out")?View.GONE:View.VISIBLE,v.findViewById(R.id.notat_new).getVisibility());
        }
    }
}
