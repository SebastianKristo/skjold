package no.kristo.drivewidget

import android.graphics.Bitmap
import android.graphics.Canvas
import android.view.View
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "nb-rNO-xhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class WidgetTest {
    private val data = JSONObject("""{"scope":"konto","state":"ready","files":[
        {"name":"Reiseplan Lofoten","kind":"doc","id":"1","detail":"Åpnet 22. des."},
        {"name":"Hyttebudsjett","kind":"sheet","id":"2","detail":"Endret 21. des."},
        {"name":"Togbilletter til Bodø.pdf","kind":"pdf","id":"3","detail":"Lastet opp 21. des."},
        {"name":"Årsplan 2027","kind":"slides","id":"4","detail":"Delt 20. des."},
        {"name":"Møtenotater","kind":"doc","id":"5","detail":"Åpnet 19. des."}]}""")
    private fun draw(provider: DriveProvider, w: Int, h: Int, name: String): View {
        val app = RuntimeEnvironment.getApplication()
        val view = provider.layout(app, data, w, h).apply(app, FrameLayout(app))
        val density = app.resources.displayMetrics.density
        fun size(dp: Int) = View.MeasureSpec.makeMeasureSpec((dp*density).toInt(),View.MeasureSpec.EXACTLY)
        view.measure(size(w),size(h))
        view.layout(0,0,view.measuredWidth,view.measuredHeight)
        System.getenv("DRIVE_PREVIEWS")?.let { path ->
            val result = Bitmap.createBitmap(view.width,view.height,Bitmap.Config.ARGB_8888)
            view.draw(Canvas(result))
            File(path,"$name.png").outputStream().use { result.compress(Bitmap.CompressFormat.PNG,100,it) }
        }
        return view
    }
    @Test fun adaptive() {
        for (p in listOf(GoogleDrive(), SamsungDrive())) {
            val key = p.javaClass.simpleName
            val pixel = p is GoogleDrive
            val normal = draw(p,if(pixel) 348 else 338, if(pixel) 176 else 189,key)
            assertEquals(2,normal.findViewById<LinearLayout>(R.id.dw_list).childCount)
            assertEquals("Reiseplan Lofoten",normal.findViewById<TextView>(R.id.dw_name).text)
            normal.findViewById<View>(R.id.dw_entry).performClick()
            val intent = shadowOf(RuntimeEnvironment.getApplication()).nextStartedActivity
            assertEquals("open",intent.data?.getQueryParameter("action"))
            assertEquals("1",intent.data?.getQueryParameter("id"))
            assertEquals("konto",intent.data?.getQueryParameter("scope"))
            draw(p,164,164,key+"Small")
            assertEquals(2, draw(p,284,176,key+"Cover").findViewById<LinearLayout>(R.id.dw_list).childCount)
            draw(p,548,362,key+"Fold")
            val bar = draw(p,348,if(pixel) 74 else 84,key+"Bar")
            for ((id,action) in listOf(R.id.dw_search to "search",R.id.dw_scan to "scan",R.id.dw_upload to "upload")) {
                bar.findViewById<View>(id).performClick()
                assertEquals(action,shadowOf(RuntimeEnvironment.getApplication()).nextStartedActivity.data?.getQueryParameter("action"))
            }
        }
    }
    @Test @Config(qualifiers="nb-rNO-night-xhdpi") fun dark() {
        for (p in listOf(GoogleDrive(),SamsungDrive())) {
            val view = draw(p,348,if(p is GoogleDrive) 366 else 386,p.javaClass.simpleName+"Dark")
            assertEquals(5,view.findViewById<LinearLayout>(R.id.dw_list).childCount)
        }
    }
    @Test fun privacy() {
        for (state in listOf("private","login","loading")) {
            data.put("state",state)
            assertNull(draw(SamsungDrive(),338,189,state).findViewById<View>(R.id.dw_name))
        }
        data.put("state","offline").put("files",org.json.JSONArray())
        assertEquals("Uten nett",draw(GoogleDrive(),348,176,"offline").findViewById<TextView>(R.id.dw_status).text)
    }
}
