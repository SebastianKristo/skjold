package no.kristo.skjold.del;
import android.graphics.*;
import android.content.*;
import android.widget.*;
import android.util.Base64;
import android.view.View;
import java.io.*;
import org.json.*;
import org.junit.*;
import static org.junit.Assert.*;
import org.junit.runner.RunWith;
import org.robolectric.*;
import org.robolectric.annotation.*;
@RunWith(RobolectricTestRunner.class)
@Config(sdk=35)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
public class WidgetTest {
    Context c=RuntimeEnvironment.getApplication();
    @Test public void snapshots() throws Exception {
        JSONArray pics=new JSONArray();
        for(String name:new String[]{"14.jpg","10.jpg","2.jpeg"}){
            Bitmap b=BitmapFactory.decodeFile(new File("../../../web-m3/assets",name).getCanonicalPath());
            assertNotNull(b);
            ByteArrayOutputStream out=new ByteArrayOutputStream();
            b.compress(Bitmap.CompressFormat.JPEG,80,out);
            pics.put(Base64.encodeToString(out.toByteArray(),Base64.NO_WRAP));
        }
        JSONObject data=new JSONObject().put("updated",System.currentTimeMillis()).put("cards",new JSONArray().put(
          new JSONObject().put("title","Lofoten").put("subtitle","18 bilder").put("path","album/123").put("pics",pics)));
        for(BilderWidget w:new BilderWidget[]{new BilderWidget.PixelAlbum(),new BilderWidget.GalaxyAlbum()}){
            for(int[] size:new int[][]{{156,156},{344,156},{344,338},{288,178},{570,266}}){
                View root=w.view(c,data,size[0],size[1],1).apply(c,new FrameLayout(c));
                ImageView image=root.findViewById(R.id.bilder_card);
                assertTrue(image.getContentDescription().toString().contains("Lofoten"));
                image.performClick();
                assertEquals("skjoldbilder:///album/123",Shadows.shadowOf(RuntimeEnvironment.getApplication()).getNextStartedActivity().getDataString());
                if(w.pixel() && size[0]>=245){
                    root.findViewById(R.id.bilder_search).performClick();
                    assertEquals("/utforsk",Shadows.shadowOf(RuntimeEnvironment.getApplication()).getNextStartedActivity().getData().getPath());
                }
                Bitmap result=((android.graphics.drawable.BitmapDrawable)image.getDrawable()).getBitmap();
                new File("build/screens").mkdirs();
                try(FileOutputStream out=new FileOutputStream("build/screens/"+w.getClass().getSimpleName()+size[0]+"x"+size[1]+".png")){
                    result.compress(Bitmap.CompressFormat.PNG,100,out);
                }
            }
        }
    }
    @Test public void logout() throws Exception{
        BilderWidget.write(c,"backup","{\"enabled\":true,\"total\":100,\"remaining\":12}");
        for(BilderWidget w:new BilderWidget[]{new BilderWidget.GalaxyBackup(),new BilderWidget.PixelBackup()}){
            View root=w.view(c,BilderWidget.read(c,"backup"),160,160,1).apply(c,new FrameLayout(c));
            assertTrue(root.findViewById(R.id.bilder_card).getContentDescription().toString().contains("12 gjenstår"));
        }
        BilderWidget.write(c,"photos","{\"cards\":[]}");
        BilderWidget.write(c,"offline","");
        assertTrue(BilderWidget.read(c,"photos").getBoolean("offline"));
        BilderWidget.write(c,"clear","");
        assertEquals(0,BilderWidget.read(c,"photos").length());
        assertEquals(0,BilderWidget.read(c,"backup").length());
    }
}
