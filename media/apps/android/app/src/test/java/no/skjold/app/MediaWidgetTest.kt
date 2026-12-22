package no.skjold.app

import android.app.Application
import android.graphics.*
import android.util.Base64
import android.view.View
import android.widget.*
import no.skjold.core.model.User
import no.skjold.core.session.Session
import org.json.*
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.*
import org.robolectric.annotation.*
import java.io.*

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], application = Application::class, qualifiers = "nb-rNO-night-xhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class MediaWidgetTest {
    private val context get() = RuntimeEnvironment.getApplication()
    private fun render(p: MediaProvider, data: JSONObject, width: Int, height: Int): View {
        val layout = WidgetLayout.render(context,p,data,width,height)
        val root = layout.apply(context, FrameLayout(context))
        val d = context.resources.displayMetrics.density
        val w = (width*d).toInt()
        val h = (height*d).toInt()
        root.measure(View.MeasureSpec.makeMeasureSpec(w,View.MeasureSpec.EXACTLY),
            View.MeasureSpec.makeMeasureSpec(h,View.MeasureSpec.EXACTLY))
        root.layout(0,0,w,h)
        return root
    }

    @Test fun credentialsIsolateProfiles() {
        val session = Session(serverUrl="https://example.org", user=User("1","demo"),token="demo")
        assertNull(session.copy(token=null).widgetOwner())
        assertNotEquals(session.widgetOwner(),session.copy(user=User("2","demo")).widgetOwner())
        assertNotEquals(session.widgetOwner(),session.copy(serverUrl="https://example.net").widgetOwner())
    }

    @Test fun emptyStates() {
        for ((data, expected) in listOf(JSONObject() to "Ingen titler nå",
            JSONObject().put("offline",true) to "Frakoblet",
            JSONObject().put("signedOut",true) to "Logg inn i Skjold Media")) {
            val v = render(GalaxyResume(),data,316,184)
            assertEquals(expected,v.findViewById<TextView>(R.id.widget_heading).text)
            assertEquals(0,v.findViewById<LinearLayout>(R.id.widget_rows).childCount)
        }
    }

    @Test fun responsiveRemoteViews() {
        val fixture = System.getenv("SKJOLD_WIDGET_FIXTURE")
        val img = fixture?.let { BitmapFactory.decodeFile(it) }
        val out = ByteArrayOutputStream()
        (img?.let { Bitmap.createBitmap(it,790,248,316,365) } ?: Bitmap.createBitmap(90,120,Bitmap.Config.ARGB_8888))
            .compress(Bitmap.CompressFormat.JPEG,90,out)
        val json = JSONObject().put("RESUME",JSONArray().put("a"))
            .put("a", JSONObject().put("title","Brooklyn Nine-Nine").put("meta","S3 E9")
                .put("left",5).put("progress",0.76).put("art",Base64.encodeToString(out.toByteArray(),2)))
            .put("CALENDAR",JSONArray().put("b").put("c").put("d"))
        listOf("The Gilded Age","Only Murders in the Building","12 12 12").forEachIndexed { i,title ->
            json.put(listOf("b","c","d")[i],JSONObject().put("title",title)
                .put("time",System.currentTimeMillis()+(i+1)*86400000L).put("meta",listOf("S4 E8","S6 E5","S1 E8")[i]))
        }
        for(p in listOf(PixelResume(),GalaxyResume())) for ((w,h) in listOf(316 to 78,168 to 166,
            340 to 166,316 to 184,444 to 316,640 to 266)) {
            val v = render(p,json,w,h)
            val rows = v.findViewById<LinearLayout>(R.id.widget_rows)
            val side = v.findViewById<LinearLayout>(R.id.widget_side)
            if (w >= 560) assertTrue(side.childCount >= 2)
            assertTrue(rows.childCount + side.childCount >= if (h>=244) 2 else 1)
            assertEquals("Brooklyn Nine-Nine",v.findViewById<TextView>(R.id.widget_title).text)
            assertTrue(rows.getChildAt(rows.childCount-1).bottom <= rows.height)
            val bitmap = Bitmap.createBitmap(v.width,v.height,Bitmap.Config.ARGB_8888)
            v.draw(Canvas(bitmap))
            if (fixture != null) File("build/widget-${p.javaClass.simpleName}-$w-$h.png").outputStream().use {
                bitmap.compress(Bitmap.CompressFormat.PNG,100,it)
            }
        }
    }
}
