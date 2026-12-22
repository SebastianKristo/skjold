package com.skjold.finans.controls

import android.app.Application
import android.graphics.Bitmap
import android.graphics.Canvas
import java.io.File
import android.view.View
import android.widget.FrameLayout
import android.widget.TextView
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import java.text.SimpleDateFormat
import java.util.*

@RunWith(RobolectricTestRunner::class)
@Config(sdk=[35])
class WidgetTest {
  @Test fun widgetsResizeAndRemovePrivateContent() {
    val c:Application=RuntimeEnvironment.getApplication()
    val day=SimpleDateFormat("yyyy-MM-dd",Locale.ROOT).format(Date())
    val data=JSONObject("""{"day":"$day","month":"15 960 kr","week":"2 460 kr","bars":[0,2,1,5,2,3,6],"checks":2,
      "plans":[{"brand":"netflix","name":"Netflix","date":"28.12","amount":"279 kr","id":"1"},{"name":"Spotify","brand":"spotify","date":"30.12","amount":"129 kr","id":"2"}],
      "buys":[{"name":"REMA 1000","brand":"rema-1000","date":"I dag","amount":"386,50 kr","id":"server%3A1"},{"name":"Circle K","brand":"circle-k","date":"I går","amount":"612,40 kr","id":"server%3A2"},{"name":"Clas Ohlson","brand":"clas-ohlson","date":"20.12","amount":"371 kr","id":"server%3A3"}]}""")
    for (widget in listOf(GoogleWeek(),GooglePlans(),GoogleReview(),GoogleOverview(),
        SamsungWeek(),SamsungPlans(),SamsungReview(),SamsungOverview())) {
      fun view(w:Int,h:Int,d:JSONObject?): View {
        val v=widget.render(c,w,h,d).apply(c,FrameLayout(c))
        fun spec(n:Int)=View.MeasureSpec.makeMeasureSpec((n*c.resources.displayMetrics.density).toInt(),View.MeasureSpec.EXACTLY)
        v.measure(spec(w),spec(h));v.layout(0,0,v.measuredWidth,v.measuredHeight)
        assertTrue(v.hasOnClickListeners())
        assertTrue(v.findViewById<TextView>(R.id.fin_label).height>0)
        if (d===data) System.getenv("FINANS_WIDGET_PREVIEW")?.let { folder ->
          val image=Bitmap.createBitmap(v.width,v.height,Bitmap.Config.ARGB_8888)
          v.draw(Canvas(image))
          File(folder, "${widget.javaClass.simpleName}-$w.png").outputStream().use {
            image.compress(Bitmap.CompressFormat.PNG,100,it)
          }
          image.recycle()
        }
        return v
      }
      view(344,if(widget is GoogleOverview || widget is SamsungOverview) 382 else 174,data)
      val cover=view(296,174,data)
      val wide=view(715,295,data)
      assertEquals(View.GONE,cover.findViewById<View>(R.id.fin_col2).visibility)
      if(widget is GoogleOverview || widget is SamsungOverview){
        assertEquals(View.VISIBLE,wide.findViewById<View>(R.id.fin_col2).visibility)
        assertTrue(wide.findViewById<View>(R.id.fin_action0).hasOnClickListeners())
      } else view(158,178,data)
      for(state in listOf(null,JSONObject().put("hidden",true),JSONObject().put("offline",true))){
        val locked=view(340,186,state)
        assertNull(locked.findViewById<View>(R.id.fin_action0))
        assertEquals("Finans",locked.findViewById<TextView>(R.id.fin_label).text.toString())
      }
    }
  }
}
