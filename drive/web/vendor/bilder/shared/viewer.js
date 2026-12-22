window.SkjoldPhoto=window.SkjoldPhoto||{}
;(()=>{
const api=window.SkjoldPhoto
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
const icon=i=>'<i aria-hidden="true">'+i+'</i>'
const btn=(a,i,t,c='')=>'<button data-a="'+a+'" aria-label="'+t+'" class="'+c+'">'+icon(i)+'</button>'
function enableZoom(frame){
 const image=frame.querySelector('img')
 if(!image)return
 image.draggable=false
 let scale=1,x=0,y=0,drag,gesture
 const panel=document.createElement('div')
 panel.className='zoomPanel'
 panel.hidden=true
 panel.innerHTML='<div class="zoomMap"><img alt="" draggable="false"><span></span></div><div class="zoomKeys">'+btn('less','remove','Zoom ut')+'<button aria-label="Vis hele bildet"></button>'+btn('plus','add','Zoom inn')+'</div>'
 frame.after(panel)
 const map=panel.firstChild,box=map.lastChild,keys=panel.lastChild
 map.firstChild.src=image.src
 const clamp=(v,max)=>Math.max(-max,Math.min(max,v))
 function draw(){
  const w=frame.clientWidth,h=frame.clientHeight
  const fit=Math.min(w/image.naturalWidth,h/image.naturalHeight)
  if(!image.naturalWidth||!w||!h)return
  const width=image.naturalWidth*fit*scale,height=image.naturalHeight*fit*scale
  x=clamp(x,Math.max(0,(width-w)/2))
  y=clamp(y,Math.max(0,(height-h)/2))
  frame.classList.toggle('zoomed',scale>1)
  image.style.transform=scale>1?'translate('+x+'px,'+y+'px) scale('+scale+')':''
  panel.hidden=scale===1
  if(panel.hidden)return
  const bw=Math.min(1,w/width),bh=Math.min(1,h/height)
  box.style.width=bw*100+'%'
  box.style.height=bh*100+'%'
  box.style.left=((1-bw)/2-x/width)*100+'%'
  box.style.top=((1-bh)/2-y/height)*100+'%'
  keys.children[1].textContent=Math.round(scale*100)+' %'
  keys.lastChild.disabled=scale>=8
 }
 function zoom(value,event){
  const next=Math.min(8,Math.max(1,value))
  const r=frame.getBoundingClientRect()
  const dx=event?event.clientX-r.left-r.width/2:0
  const dy=event?event.clientY-r.top-r.height/2:0
  x=dx+(x-dx)*next/scale
  y=dy+(y-dy)*next/scale
  scale=next
  draw()
 }
 frame.toggleZoom=()=>zoom(scale>1?1:2)
 image.onload=draw
 frame.addEventListener('wheel',e=>{
  if(e.ctrlKey||e.metaKey){
   e.preventDefault()
   if(!gesture)zoom(scale*Math.exp(-e.deltaY*(e.deltaMode?0.12:0.012)),e)
  }else if(scale>1){
   e.preventDefault()
   x-=e.deltaX;y-=e.deltaY;draw()
  }
 },{passive:false})
 // Safari reports trackpad pinches as gestures instead of Ctrl+wheel.
 frame.addEventListener('gesturestart',e=>{e.preventDefault();gesture=scale})
 frame.addEventListener('gesturechange',e=>{e.preventDefault();if(gesture)zoom(gesture*e.scale,e)})
 frame.addEventListener('gestureend',e=>{e.preventDefault();gesture=null})
 image.ondblclick=e=>zoom(scale>1?1:2,e)
 image.onpointerdown=e=>{
  if(scale===1||e.button!==0)return
  image.setPointerCapture(e.pointerId)
  drag={x:e.clientX-x,y:e.clientY-y}
 }
 image.onpointermove=e=>{
  if(!drag)return
  x=e.clientX-drag.x;y=e.clientY-drag.y;draw()
 }
 image.onlostpointercapture=()=>drag=null
 function pan(e){
  const r=map.getBoundingClientRect()
  const ratio=Math.min(frame.clientWidth/image.naturalWidth,frame.clientHeight/image.naturalHeight)*scale
  x=(.5-(e.clientX-r.left)/r.width)*image.naturalWidth*ratio
  y=(.5-(e.clientY-r.top)/r.height)*image.naturalHeight*ratio
  draw()
 }
 map.onpointerdown=e=>{map.setPointerCapture(e.pointerId);pan(e)}
 map.onpointermove=e=>{if(map.hasPointerCapture(e.pointerId))pan(e)}
 keys.onclick=e=>{
  e.stopPropagation()
  const b=e.target.closest('button')
  if(b)zoom(b===keys.firstChild?scale/1.25:b===keys.lastChild?scale*1.25:1)
 }
 frame.observer=new ResizeObserver(draw)
 frame.observer.observe(frame)
}
api.toggleZoom=host=>{
 const frame=host.querySelector('.picture')
 if(frame.toggleZoom)frame.toggleZoom()
 else frame.classList.toggle('zoomed')
}
api.toggleMenu=function(host,actions){
 const bar=host.querySelector('.viewtop')
 const trigger=bar.querySelector('[data-a=vmore]')
 const previous=bar.querySelector('.photoMenu')
 if(previous){previous.dismiss();return}
 const menu=document.createElement('section')
 menu.className='photoMenu'
 menu.setAttribute('role','menu')
 menu.setAttribute('aria-label','Flere valg')
 menu.innerHTML=actions.map(([key,label,shortcut])=>
  '<button role="menuitem" tabindex="-1" data-a="'+esc(key)+'">'+esc(label)+
  (shortcut?'<kbd>'+esc(shortcut)+'</kbd>':'')+'</button>').join('')
 host.menuEvents?.abort()
 const events=host.menuEvents=new AbortController()
 function dismiss(restore=true){
  events.abort()
  trigger.setAttribute('aria-expanded','false')
  menu.remove()
  if(restore)trigger.focus({preventScroll:true})
 }
 menu.dismiss=dismiss
 trigger.setAttribute('aria-expanded','true')
 bar.append(menu)
 const options=Array.from(menu.children)
 menu.addEventListener('click',e=>{if(e.target.closest('button'))dismiss()})
 host.addEventListener('pointerdown',e=>{
  if(!menu.contains(e.target)&&!trigger.contains(e.target))dismiss(false)
 },{capture:true,signal:events.signal})
 menu.onkeydown=e=>{
  const i=options.indexOf(document.activeElement)
  const next={ArrowUp:(i+options.length-1)%options.length,ArrowDown:(i+1)%options.length,Home:0,End:options.length-1}[e.key]
  if(e.key==='Tab'){dismiss();return}
  if(e.key==='Escape'||next!==undefined){
   e.preventDefault()
   if(e.key==='Escape')dismiss()
   else options[next].focus()
  }
  e.stopPropagation()
 }
 options[0].focus({preventScroll:true})
}
api.render=function(viewer,items,pos,info){
 viewer.menuEvents?.abort()
 viewer.querySelector('.picture')?.observer?.disconnect()
 const $=q=>viewer.querySelector(q),p=items[pos],subset=items.map((_,i)=>i),photo=i=>items[i]
 viewer.innerHTML='<div class="stage"><div class="line viewtop">'+btn('exit','arrow_back','Tilbake','round')+'<div role="group" aria-label="Bildehandlinger">'+btn('share','share','Del')+btn('edit','tune','Rediger','accent')+btn('info','info','Info',info?'highlight':'')+'<span class="separator"></span>'+btn('delete','delete','Slett')+btn('vmore','more_horiz','Mer')+'</div></div><div class="picture">'+btn('back','chevron_left','Forrige bilde','round')+(p.video?'<video controls src="'+esc(p.url)+'"></video>':'<img alt="'+esc(p.tags||p.name)+'" src="'+esc(p.url)+'" style="filter:'+esc(p.filter||'none')+'">')+btn('forward','chevron_right','Neste bilde','round')+'</div><div class="film">'+subset.map((id,i)=>'<button aria-label="Bilde '+(i+1)+'" data-a="jump:'+i+'" class="'+(i===pos?'current':'')+'"><img alt="" src="'+esc(photo(id).url)+'"></button>').join('')+'</div></div>'+(info?'<div class="detail"><div class="line"><h2>Info</h2>'+btn('info','close','Lukk','round')+'</div><textarea placeholder="Legg til en beskrivelse" aria-label="Beskrivelse">'+esc(p.desc||'')+'</textarea>'+[['calendar_today',[p.d,p.y].filter(Boolean).join(' ')],['image',p.name],['location_on',p.place],['cloud_done',p.origin||(p.local?'Lokalt i nettleseren':'Demobilde')]].filter(([,t])=>t).map(([i,t])=>'<p class="label">'+icon(i)+esc(t)+'</p>').join('')+'</div>':'')
 $('.viewtop [data-a=vmore]').setAttribute('aria-haspopup','menu')
 $('.viewtop [data-a=vmore]').setAttribute('aria-expanded','false')
 enableZoom($('.picture'))
 $('.viewtop [data-a=info]').setAttribute('aria-pressed',String(info))
 $('.film .current').scrollIntoView({inline:'center',block:'nearest'});if(info)$('textarea').oninput=e=>p.desc=e.target.value
}
let dispose
api.open=function({items,index=0,onSave,onAction,onFavorite,onClose}){
 if(!items?.[index])throw new Error('Mangler bilde')
 dispose?.()
 const host=document.createElement('div')
 host.id='skjoldPhotoHost'
 host.tabIndex=-1
 host.setAttribute('role','dialog')
 host.setAttribute('aria-label','Bildevisning')
 document.body.append(host)
 const photos=items.map(p=>({origin:'Skjold Drive',...p})),owned=[]
 let info=false
 function close(){
  if(!host.isConnected)return
  host.menuEvents?.abort()
  host.querySelector('.picture')?.observer?.disconnect()
  host.remove()
  document.removeEventListener('keydown',keys,true)
  owned.forEach(url=>URL.revokeObjectURL(url))
  dispose=null
  onClose?.()
 }
 dispose=close
 function draw(){
  api.render(host,photos,index,info)
  host.querySelector('.detail textarea')?.remove()
  host.querySelector('[data-a=exit]').title='Tilbake (Esc)'
  host.querySelector('[data-a=back]').hidden=index===0
  host.querySelector('[data-a=forward]').hidden=index===photos.length-1
  host.querySelector('.film').hidden=photos.length<2
  host.querySelectorAll('button').forEach(b=>{if(!b.title)b.title=b.getAttribute('aria-label')||''})
 }
 function keys(e){
  if(host.querySelector('.photoMenu')||document.getElementById('editor')||e.target.matches('textarea,input'))return
  if(e.ctrlKey||e.metaKey||e.altKey)return
  const cmd={escape:'exit',arrowright:'forward',arrowleft:'back',d:'download',f:'favorite',i:'info',e:'edit',delete:'delete',backspace:'delete','+':'plus','=':'plus','-':'less'}[e.key.toLowerCase()]
  if(cmd){e.preventDefault();e.stopPropagation();handle(cmd)}
 }
 function handle(cmd){
  const [a,x]=cmd.split(':'),item=photos[index]
  switch(a){
   case 'exit':return close()
   case 'info':info=!info;break
   case 'jump':index=+x;break
   case 'forward':case 'back':{
    const next=index+(a==='forward'?1:-1)
    if(!photos[next])return
    index=next;break
   }
   case 'plus':case 'less':return host.querySelector('.zoomKeys [data-a='+a+']').click()
   case 'favorite':{
    if(item.saving)return
    item.saving=true
    onFavorite(item,!item.fav).then(saved=>{item.fav=saved}).finally(()=>{item.saving=false})
    return
   }
   case 'extra':return api.toggleMenu(host,[
    ['vmore','← Tilbake'],['rename','Gi nytt navn'],['copy','Lag en kopi i …']
   ])
   case 'zoom':api.toggleZoom(host);return
   case 'vmore':{
    const actions=[
     ['download','Last ned','D'],
     ['link','Del lenke'],
     ['zoom',host.querySelector('.zoomed')?'Vis hele bildet':'Zoom inn'],
     ['favorite',item.fav?'Fjern fra favoritter':'Legg til i favoritter'],
     ['project','Legg i prosjekt'],
     ['export','Endre størrelse og format'],
     ['move','Flytt til …'],
     ['delete','Slett'],
     ['extra','Flere valg','›']
    ]
    api.toggleMenu(host,actions)
    return
   }
   case 'download':{const link=document.createElement('a');link.href=item.url;link.download=item.name;link.click();return}
   case 'edit':case 'export':return api.edit(item,a==='edit'?0:3,(url,name,blob)=>{
    if(!host.isConnected){URL.revokeObjectURL(url);return}
    owned.push(url);photos.splice(index,0,{url,name,origin:'Redigert kopi'});draw()
    onSave?.(blob,name,item)
   })
   default:return onAction?.(a,items.find(p=>p.url===item.url)||item)
  }
  draw()
 }
 host.onpointermove=e=>host.classList.toggle('showFilm',e.clientY>window.innerHeight-100)
 host.onclick=e=>{e.stopPropagation();const b=e.target.closest('button');if(b?.dataset.a)handle(b.dataset.a);else host.querySelector('.photoMenu')?.dismiss(false)}
 document.addEventListener('keydown',keys,true)
 host.focus();draw()
 return close
}
})()
