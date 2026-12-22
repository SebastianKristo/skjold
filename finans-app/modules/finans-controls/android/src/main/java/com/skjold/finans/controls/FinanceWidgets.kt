package com.skjold.finans.controls

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.util.AtomicFile
import android.util.SizeF
import android.util.TypedValue
import android.view.View
import android.widget.RemoteViews
import org.json.JSONObject
import java.io.File
import java.text.SimpleDateFormat
import java.util.*

class GoogleWeek : FinanceWidgets(true,"week")
class GooglePlans : FinanceWidgets(true,"plans")
class GoogleReview : FinanceWidgets(true,"review")
class GoogleOverview : FinanceWidgets(true,"overview")
class SamsungWeek : FinanceWidgets(false,"week")
class SamsungPlans : FinanceWidgets(false,"plans")
class SamsungReview : FinanceWidgets(false,"review")
class SamsungOverview : FinanceWidgets(false,"overview")

open class FinanceWidgets(private val google:Boolean, private val kind:String): AppWidgetProvider() {
  companion object {
    private fun cache(c:Context) = AtomicFile(File(c.noBackupFilesDir,"fin-widget.json"))
    @Synchronized fun save(c:Context,text:String) {
      val file=cache(c)
      if(text.isEmpty()) file.delete() else {
        if(runCatching { file.readFully().decodeToString() }.getOrNull()==text) return
        runCatching {
          val out=file.startWrite()
          try { out.write(text.toByteArray()); file.finishWrite(out) }
          catch(e:Exception) { file.failWrite(out);file.delete() }
        }.onFailure {file.delete()}
      }
      val manager=AppWidgetManager.getInstance(c) ?: return
      listOf(GoogleWeek(),GooglePlans(),GoogleReview(),GoogleOverview(),
        SamsungWeek(),SamsungPlans(),SamsungReview(),SamsungOverview()).forEach { widget ->
        val ids=manager.getAppWidgetIds(ComponentName(c,widget.javaClass))
        if(ids.isNotEmpty()) widget.onUpdate(c,manager,ids)
      }
    }
    @Synchronized private fun read(c:Context)=runCatching { JSONObject(cache(c).readFully().decodeToString()) }.getOrNull()
  }
  override fun onUpdate(c:Context,m:AppWidgetManager,ids:IntArray) {
    ids.forEach { id -> onAppWidgetOptionsChanged(c,m,id,m.getAppWidgetOptions(id)) }
  }
  override fun onAppWidgetOptionsChanged(c:Context,m:AppWidgetManager,id:Int,o:Bundle) {
    val data=read(c)
    if(Build.VERSION.SDK_INT>=31) {
      @Suppress("DEPRECATION")
      val sizes=o.getParcelableArrayList<SizeF>(AppWidgetManager.OPTION_APPWIDGET_SIZES)
      if(!sizes.isNullOrEmpty() && sizes.size<=16) {
        m.updateAppWidget(id,RemoteViews(sizes.associateWith { render(c,it.width.toInt(),it.height.toInt(),data) }))
        return
      }
    }
    val portrait=c.resources.configuration.orientation!=Configuration.ORIENTATION_LANDSCAPE
    val width=o.getInt(if(portrait) AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH else AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH,160)
    val height=o.getInt(if(portrait) AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT else AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT,160)
    m.updateAppWidget(id,render(c,width,height,data))
  }

  internal fun render(c:Context,w:Int,h:Int,d:JSONObject?):RemoteViews {
    val pkg=c.packageName
    val root=RemoteViews(pkg,R.layout.fin_frame)
    val density=c.resources.displayMetrics.density
    val pad=if(w<150||h<145) 9 else if(google) 14 else 17
    val scale=c.resources.configuration.fontScale.coerceAtLeast(1f)
    val height=(h-2*pad)/scale
    val ink=c.getColor(if(google) R.color.fin_google_text else R.color.fin_samsung_text)
    val button=c.getColor(if(google) R.color.fin_google_ink else R.color.fin_samsung_ink)
    root.setInt(R.id.fin_root,"setBackgroundResource",if(google)R.drawable.fin_google else R.drawable.fin_samsung)
    val padding=(pad*density).toInt()
    root.setViewPadding(R.id.fin_root,padding,padding,padding,padding)
    fun tap(v:RemoteViews,id:Int,path:String){
      val intent=Intent(Intent.ACTION_VIEW,Uri.parse("com.skjold.finans://widget/$path")).setPackage(pkg)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
      v.setOnClickPendingIntent(id,PendingIntent.getActivity(c,0,intent,PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
    }
    var col=R.id.fin_col0
    fun column(id:Int) {
      col=id
      root.setViewVisibility(id,View.VISIBLE)
      root.removeAllViews(id)
      if(id!=R.id.fin_col0) root.setViewPadding(id,padding,0,0,0)
    }
    column(col)
    fun line(label:String,size:Int=14,value:String="",path:String="",logo:Boolean=false,brand:String="") {
      val v=RemoteViews(pkg,R.layout.fin_line)
      val drawable=when(brand){
        "netflix" -> R.drawable.fin_netflix
        "spotify" -> R.drawable.fin_spotify
        "icloud" -> R.drawable.fin_icloud
        "rema-1000" -> R.drawable.fin_rema_1000
        "kiwi" -> R.drawable.fin_kiwi
        "circle-k" -> R.drawable.fin_circle_k
        "clas-ohlson" -> R.drawable.fin_clas_ohlson
        else -> null
      }
      if(drawable!=null && w/scale>=150){
        v.setImageViewResource(R.id.fin_brand,drawable)
        v.setViewVisibility(R.id.fin_brand,View.VISIBLE)
      }
      v.setTextViewText(R.id.fin_label,label)
      v.setTextViewTextSize(R.id.fin_label,TypedValue.COMPLEX_UNIT_SP,size.toFloat())
      v.setTextViewText(R.id.fin_value,value)
      v.setTextColor(R.id.fin_label,ink)
      v.setTextColor(R.id.fin_value,ink)
      if(logo && w>=150 && height>100) v.setViewVisibility(R.id.fin_img,View.VISIBLE)
      if(path.isNotEmpty()) tap(v,R.id.fin_line,path)
      root.addView(col,v)
    }
    fun actions(label:String,path:String,glimt:Boolean=false){
      val group=RemoteViews(pkg,R.layout.fin_actions)
      fun action(id:Int,name:String,target:String){
        group.setViewVisibility(id,View.VISIBLE)
        group.setInt(id,"setBackgroundResource",if(google)R.drawable.fin_google_action else R.drawable.fin_samsung_action)
        group.setTextColor(id,button)
        group.setTextViewText(id,name)
        tap(group,id,target)
      }
      action(R.id.fin_action0,label,path)
      if(glimt)action(R.id.fin_action1,"✦ Glimt","glimt")
      root.addView(col,group)
    }
    val today=SimpleDateFormat("yyyy-MM-dd",Locale.ROOT).format(Date())
    val unavailable=when {
      d==null -> "Logg inn i Finans"
      d.optBoolean("hidden") -> "Detaljer skjult"
      d.optBoolean("offline") -> "Frakoblet"
      d.optString("day")!=today -> "Åpne for å oppdatere"
      d.optBoolean("empty") && kind in listOf("week","overview") -> "Ingen kjøp ennå"
      else -> null
    }
    if(d==null || unavailable!=null) {
      tap(root,R.id.fin_root,if(d==null)"login" else "overview")
      line("Finans",14,logo=true)
      line(unavailable?:"Åpne Finans",if(w<150)13 else 16)
      if(d?.optBoolean("offline")==true && height>=120)line(d.optString("stamp"),12)
      else if(unavailable=="Ingen kjøp ennå" && height>=120)actions("Skann","scan")
      return root
    }
    tap(root,R.id.fin_root,kind)
    val plans=d.getJSONArray("plans")
    val buys=d.getJSONArray("buys")
    val checks=d.getInt("checks")
    val money=if(w/scale<145)18 else if(w/scale<190)24 else 28
    fun graph(){
      val values=d.getJSONArray("bars")
      val max=(0..6).maxOf{values.optLong(it)}.coerceAtLeast(1)
      val bmp=Bitmap.createBitmap(420,144,Bitmap.Config.ARGB_8888)
      val canvas=Canvas(bmp)
      val paint=Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color=if(google)c.getColor(R.color.fin_google_button) else 0xffd55245.toInt()
        textAlign=Paint.Align.CENTER;textSize=27f
      }
      val date=Calendar.getInstance().apply{add(Calendar.DATE,-6)}
      for(i in 0..6) {
        val x=30f+i*60
        val half=if(google)23f else 10f
        paint.alpha=if(i==6)255 else 125
        canvas.drawRoundRect(x-half,94f-89f*values.optLong(i)/max,x+half,100f,half,half,paint)
        paint.alpha=255
        canvas.drawText("SMTOTFL"[date.get(Calendar.DAY_OF_WEEK)-1].toString(),x,136f,paint)
        date.add(Calendar.DATE,1)
      }
      val v=RemoteViews(pkg,R.layout.fin_graph)
      v.setImageViewBitmap(R.id.fin_graph,bmp)
      v.setContentDescription(R.id.fin_graph,"Daglige utgifter siste uke")
      root.addView(col,v)
    }
    fun rows(type:String,n:Int) {
      val items=if(type=="plan")plans else buys
      for(i in 0 until minOf(n,items.length())){
        val r=items.getJSONObject(i)
        line(r.getString("name")+"\n"+r.getString("date"),13,r.getString("amount"),type+"/"+r.getString("id"),brand=r.optString("brand"))
      }
    }
    when(kind){
      "week" -> {
        line("Siste 7 dager",13,logo=true)
        line(d.getString("week"),money)
        if(height>=108)graph()
      }
      "plans" -> {
        if(plans.length()==0)line("Ingen kommende trekk")
        else if(w/scale>=240 && height>=112) {
          line("Kommende trekk",15,logo=true)
          rows("plan",if(height>=176)3 else 2)
        } else {
          val item=plans.getJSONObject(0)
          tap(root,R.id.fin_root,"plan/"+item.getString("id"))
          if(height>100)line("Neste trekk",13,logo=true)
          line(item.getString("name"),14,brand=item.optString("brand"))
          line(item.getString("amount"),money)
          line(item.getString("date"),13)
        }
      }
      "review" -> {
        if(height>=109)line("Kvitteringer",16,logo=true)
        line(if(checks==0)"Alt er gjennomgått" else "$checks til gjennomgang",if(height<100)14 else 19)
        if(height>=80)actions("Skann","scan",google && w/scale>=238)
      }
      else -> {
        if(w/scale>=640 && height>=224){
          line("Denne måneden",15,logo=true)
          line(d.getString("month"),23)
          line("Siste 7 dager · "+d.getString("week"),13,path="week")
          graph()
          column(R.id.fin_col1);line("Siste kjøp");rows("buy",if(height>=250)3 else 2)
          actions("$checks til gjennomgang","review")
          column(R.id.fin_col2);line("Kommende trekk");rows("plan",if(height>=250)3 else 2)
          if(plans.length()==0)line("Ingen planlagte trekk")
          actions("Skann bilag","scan")
        } else {
          if(height>=245) line("Denne måneden",15,d.getString("month"),logo=true)
          if(height>=135)line("Siste kjøp",14,logo=true)
          rows("buy",when {height>=300 ->3; height>=135 ->2; else ->1})
          if(height>=300 && plans.length()>0) {
            line("Kommende trekk",13,path="plans");rows("plan",if(height>=330)2 else 1)
          }
          if(height>=105)actions("Skann bilag","scan",google && w>=270 && height>=240)
        }
      }
    }
    return root
  }
}
