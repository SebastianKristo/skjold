// All edits are parameters. Render each preview and export from the original.
window.SkjoldPhoto=window.SkjoldPhoto||{}
window.SkjoldPhoto.edit=async function(source,tab,saveCopy,report=message=>window.alert(message)){
 const icon=i=>'<i aria-hidden="true">'+i+'</i>'
 if(document.getElementById('editor'))return
 const root=document.createElement('dialog')
 root.id='editor'
 root.setAttribute('aria-label','Rediger bilde')
 document.body.append(root)
 const q=s=>root.querySelector(s)
 const image=new Image()
 image.src=source.url
 root.textContent='Åpner bilde …'
 root.showModal()
 root.onclose=()=>root.remove()
 try{await image.decode()}catch{root.close();report('Kunne ikke åpne bildet');return}
 if(!root.open)return
 const W=image.naturalWidth,H=image.naturalHeight
 const clamp=(v,min,max)=>Math.max(min,Math.min(max,v))
 const controls={exposure:'Eksponering',brightness:'Lysstyrke',contrast:'Kontrast',lights:'Høylys',shadows:'Skygger',white:'Hvitpunkt',black:'Svartpunkt',saturation:'Metning',vibrance:'Fargeintensitet',warmth:'Varme',tint:'Fargetone',sharp:'Skarphet',vignette:'Vignett',grain:'Korn'}
 const presets=[
 ['Original',{}],['Levende',{vibrance:50,contrast:20,warmth:6}],['Svart-hvitt',{saturation:-100,contrast:22}],['Film',{warmth:22,saturation:-24,grain:22,black:20}],['Kjølig',{warmth:-36,tint:6,shadows:18}],['Gylden',{warmth:44,tint:12,lights:-20}],['Matt',{contrast:-20,black:34,vibrance:20}],['Drama',{contrast:48,shadows:-16,vignette:53}],['Sølv',{saturation:-100,contrast:48,grain:24,vignette:24}],['Pastell',{saturation:-30,brightness:19,contrast:-16}],['Sepia',{saturation:-100,warmth:60,tint:8}],['Nordlys',{warmth:-20,vibrance:50,tint:-20}]]
 const ratios={'Fritt':0,'Original':W/H,'1:1':1,'5:4':5/4,'4:3':4/3,'3:2':1.5,'16:9':16/9,'4:5':.8,'3:4':.75,'2:3':2/3,'9:16':9/16}
 const base={mono:false,...Object.fromEntries(Object.keys(controls).map(k=>[k,0])),angle:0,rotate:0,flipX:1,flipY:1,ratio:'Fritt',width:1,height:1,x:.5,y:.5,filter:0,strength:100}
 let state={...base},past=[],future=[],last={...base},before=false,frame,drag,outputTimer,version=0,blob=null
 let scale=1,format='jpeg',quality=86
 const tabs=['Juster','Beskjær','Filtre','Eksport']
 const action=(a,i,label,show=false)=>'<button data-e="'+a+'" aria-label="'+label+'">'+icon(i)+(show?'<span>'+label+'</span>':'')+'</button>'
 root.innerHTML='<div class="edHead">'+action('exit','close','Lukk editor')+'<strong>Rediger bilde</strong><div>'+action('undo','undo','Angre')+action('redo','redo','Gjør om')+action('reset','restart_alt','Tilbakestill alle endringer')+'</div>'+action('compare','compare','Vis original')+action('save','save','Lagre kopi',true)+'</div><div class="edBody"><div class="edStage"><div class="edPhoto"><canvas aria-label="Forhåndsvisning"></canvas><div class="cropBox">'+['nw','ne','se','sw'].map(d=>'<b data-dir="'+d+'"></b>').join('')+'</div></div><output></output></div><div class="edTools"><div class="edTabs">'+tabs.map((t,i)=>action('tab:'+i,['tune','crop','filter_vintage','file_download'][i],t,true)).join('')+'</div><div class="edPanel"></div></div></div><div class="edMessage" role="status"></div>'
 const panel=q('.edPanel'),canvas=q('canvas'),box=q('.cropBox')
 function geometry(s){
  const rad=(s.angle+s.rotate)*Math.PI/180,c=Math.abs(Math.cos(rad)),d=Math.abs(Math.sin(rad))
  const ratio=s.rotate%180?H/W:W/H
  const h=Math.min(W/(c*ratio+d),H/(d*ratio+c))
  return {rad,w:h*ratio,h}
 }
 function dimensions(){
  const {w,h}=geometry(state)
  return [Math.max(1,Math.round(w*state.width)),Math.max(1,Math.round(h*state.height))]
 }
 function target(){return dimensions().map(n=>Math.max(1,Math.round(n*scale)))}
 function renderTo(dest,s,full=false,uncropped=false,limit=1250){
  const {w,h,rad}=geometry(s)
  const cw=uncropped?w:w*s.width,ch=uncropped?h:h*s.height
  const f=Math.min(1,limit/Math.max(cw,ch))
  const [dw,dh]=full?target():[Math.max(1,Math.round(cw*f)),Math.max(1,Math.round(ch*f))]
  dest.width=dw;dest.height=dh
  const ctx=dest.getContext('2d',{willReadFrequently:true})
  ctx.save()
  if(full&&format==='jpeg'){ctx.fillStyle='white';ctx.fillRect(0,0,dw,dh)}
  ctx.imageSmoothingQuality='high'
  ctx.scale(dw/cw,dh/ch)
  ctx.translate(cw/2+(uncropped?0:(.5-s.x)*w),ch/2+(uncropped?0:(.5-s.y)*h))
  ctx.scale(s.flipX,s.flipY)
  ctx.rotate(rad);ctx.drawImage(image,-W/2,-H/2);ctx.restore()
  const a={...s}
  for(const [k,v] of Object.entries(presets[s.filter][1]))a[k]=clamp(s[k]+v*s.strength/100,-100,100)
  if(!s.mono&&!Object.keys(controls).some(k=>a[k]))return
  const gain=2**(a.exposure/50),contrast=2**(a.contrast/80)
  const data=ctx.getImageData(0,0,dw,dh),p=data.data
  const curve=new Float32Array(256)
  for(let i=0;i<256;i++){
   const t=i/255
   curve[i]=a.brightness+128*(1-contrast)+a.lights*t*t*.85+a.shadows*(1-t)**2*.85+a.white*t**4+a.black*(1-t)**4
  }
  const sharp=a.sharp/180,src=sharp?p.slice():p
  for(let i=0,y=0;y<dh;y++)for(let x=0;x<dw;x++,i+=4){
   const r=src[i],g=src[i+1],b=src[i+2],l=.2126*r+.7152*g+.0722*b
   const sat=(1+a.saturation/100)*(1+a.vibrance/100*(1-(Math.max(r,g,b)-Math.min(r,g,b))/255))
   let offset=curve[Math.round(l)]
   if(a.vignette)offset-=a.vignette*((x/dw-.5)**2+(y/dh-.5)**2)*2
   if(a.grain)offset+=a.grain*((Math.imul(i,1664525)>>>16)/65536-.5)*.75
   if(sharp&&x&&x<dw-1&&y&&y<dh-1)offset+=sharp*(4*g-src[i-3]-src[i+5]-src[i-dw*4+1]-src[i+dw*4+1])
   const m=contrast*gain
   p[i]=(l+(r-l)*sat)*m+offset+a.warmth*.55+a.tint*.22
   p[i+1]=(l+(g-l)*sat)*m+offset-a.tint*.45
   p[i+2]=(l+(b-l)*sat)*m+offset-a.warmth*.55+a.tint*.22
   if(s.mono)p[i]=p[i+1]=p[i+2]=l*m+offset
  }
  ctx.putImageData(data,0,0)
 }
 function outline(){
  const s=state
  Object.assign(box.style,{left:100*(s.x-s.width/2)+'%',top:100*(s.y-s.height/2)+'%',width:s.width*100+'%',height:s.height*100+'%'})
  q('.edStage output').textContent=before?'Original':(tab===3?target():dimensions()).join(' × ')+' px'
 }
 function draw(){
  cancelAnimationFrame(frame)
  frame=requestAnimationFrame(()=>{
   if(!root.open)return
   renderTo(canvas,before?base:state,false,tab===1&&!before)
   box.hidden=tab!==1||before
   outline()
   fit()
  })
  q('[data-e=undo]').disabled=!past.length
  q('[data-e=redo]').disabled=!future.length
  q('[data-e=compare]').setAttribute('aria-pressed',String(before))
 }
 function fit(){
  const stage=q('.edStage'),f=Math.min((stage.clientWidth-44)/canvas.width,(stage.clientHeight-70)/canvas.height)
  q('.edPhoto').style.width=Math.max(1,canvas.width*f)+'px'
 }
 const observer=new ResizeObserver(fit)
 observer.observe(q('.edStage'))
 root.onclose=()=>{observer.disconnect();cancelAnimationFrame(frame);clearTimeout(outputTimer);version++;root.remove()}
 function commit(){
  if(JSON.stringify(last)===JSON.stringify(state))return
  past.push(last);if(past.length>80)past.shift()
  future=[];last={...state};draw()
 }
 function slider(k,label,min=-100,max=100){
  const value=k==='quality'?quality:state[k]
  return '<label class="edSlider"><span>'+label+'<output>'+value+(k==='angle'?'°':'')+'</output></span><input type="range" aria-label="'+label+'" min="'+min+'" max="'+max+'" step="'+(k==='angle'?.1:1)+'" value="'+value+'" data-key="'+k+'"></label>'
 }
 function group(title,keys){return '<h3>'+title+'</h3>'+keys.split(' ').map(k=>slider(k,controls[k],['vignette','grain','sharp'].includes(k)?0:-100)).join('')}
 function chips(a,labels,current){return '<div class="edChips">'+labels.map(t=>'<button data-e="'+a+':'+t+'" aria-pressed="'+(current===t)+'">'+t+'</button>').join('')+'</div>'}
 function paintTools(){
  root.querySelectorAll('.edTabs button').forEach((b,i)=>b.setAttribute('aria-pressed',String(tab===i)))
  if(tab===0)panel.innerHTML='<div class="edQuick">'+action('auto','auto_fix_high','Auto',true)+action('bw','filter_b_and_w','Svart-hvitt',true)+'</div>'+group('Lys','exposure brightness contrast lights shadows white black')+group('Farge','saturation vibrance warmth tint')+group('Detaljer','sharp vignette grain')
  if(tab===0)q('[data-e=bw]').setAttribute('aria-pressed',String(state.mono))
  if(tab===1)panel.innerHTML='<h3>Roter og speil</h3><div class="edQuick">'+action('left','rotate_left','Roter 90° mot venstre')+action('right','rotate_right','Roter 90° mot høyre')+action('flipX','flip','Speil vannrett')+action('flipY','flip','Speil loddrett')+'</div>'+slider('angle','Rett opp',-45,45)+'<h3>Sideforhold</h3>'+chips('ratio',Object.keys(ratios),state.ratio)+'<p>Dra i hjørnene for å beskjære. Dra inni rammen for å flytte utsnittet.</p>'+action('cropReset','restart_alt','Nullstill utsnitt',true)
  if(tab===2){
   panel.innerHTML=slider('strength','Filterstyrke',0)+'<div class="edFilters">'+presets.map(([name],i)=>'<button data-e="filter:'+i+'" aria-pressed="'+(i===state.filter)+'"><canvas></canvas>'+name+'</button>').join('')+'</div>'
   panel.querySelectorAll('canvas').forEach((c,i)=>renderTo(c,{...base,filter:i},false,false,160))
  }
  if(tab===3){
   const [w,h]=dimensions()
   panel.innerHTML='<h3>Filformat</h3>'+chips('format',['JPEG','WebP','PNG'],format==='webp'?'WebP':format.toUpperCase())+'<h3>Bildestørrelse</h3>'+chips('scale',['100 %','75 %','50 %','25 %'],scale*100+' %')+'<div class="edPixels">'+['Bredde','Høyde'].map((t,i)=>'<label>'+t+' (px)<input type="number" min="1" max="'+[w,h][i]+'" value="'+target()[i]+'" data-dim="'+i+'"></label>').join(icon('link'))+'</div><p>Sideforholdet beholdes. Maks '+w+' × '+h+' px.</p>'+(format==='png'?'<p>PNG lagres uten kvalitetstap.</p>':slider('quality','Kvalitet',1))+'<div class="fileSize" aria-live="polite"></div>'+action('download','download','Last ned',true)+(source.library?'<p>«Lagre kopi» lagrer bildet i biblioteket. Originalen beholdes.</p>':'<p>Kopien er tilgjengelig i denne fanen til siden lastes på nytt.</p>')
   prepare()
  }
 }
 function encode(){
  const c=document.createElement('canvas')
  renderTo(c,state,true)
  return new Promise((resolve,reject)=>c.toBlob(b=>b&&b.type==='image/'+format?resolve(b):reject(new Error('Kunne ikke lage filen. Prøv mindre størrelse eller et annet format.')),'image/'+format,quality/100))
 }
 const bytes=n=>n<1024?n+' byte':n<1048576?Math.ceil(n/1024)+' kB':(n/1048576).toFixed(2).replace('.',',')+' MB'
 function prepare(){
  clearTimeout(outputTimer)
  const id=++version
  blob=null
  const display=q('.fileSize')
  display.textContent='Beregner filstørrelse …'
  q('[data-e=download]').disabled=true
  q('[data-e=save]').disabled=true
  outline()
  outputTimer=setTimeout(async()=>{
   try{
    const result=await encode()
    if(version!==id)return
    blob=result
    display.textContent=target().join(' × ')+' px · '+bytes(blob.size)
    q('[data-e=download]').disabled=false
    q('[data-e=save]').disabled=false
   }catch(e){if(version===id)display.textContent=e.message}
  },260)
 }
 function cropRatio(label){
  const g=geometry(state),r=ratios[label]/(g.w/g.h)
  Object.assign(state,{ratio:label,x:.5,y:.5,width:r?Math.min(1,r):1,height:r?Math.min(1,1/r):1})
 }
 box.onpointerdown=e=>{
  box.setPointerCapture(e.pointerId)
  drag={start:{...state},dir:e.target.dataset.dir,x:e.clientX,y:e.clientY,r:canvas.getBoundingClientRect()}
 }
 box.onpointermove=e=>{
  if(!drag)return
  const {start:s,dir,r}=drag,dx=(e.clientX-drag.x)/r.width,dy=(e.clientY-drag.y)/r.height
  if(!dir){
   state.x=clamp(s.x+dx,s.width/2,1-s.width/2)
   state.y=clamp(s.y+dy,s.height/2,1-s.height/2)
  }else{
   const a=dir.endsWith('e')?1:-1,b=dir.startsWith('s')?1:-1
   const ox=s.x-a*s.width/2,oy=s.y-b*s.height/2
   const mw=a>0?1-ox:ox,mh=b>0?1-oy:oy
   if(s.ratio==='Fritt'){
    state.width=clamp(s.width+dx*a,.04,mw)
    state.height=clamp(s.height+dy*b,.04,mh)
   }else{
    const f=clamp(1+(Math.abs(dx)>Math.abs(dy)?dx*a/s.width:dy*b/s.height),.04/Math.max(s.width,s.height),Math.min(mw/s.width,mh/s.height))
    state.width=s.width*f;state.height=s.height*f
   }
   state.x=ox+a*state.width/2;state.y=oy+b*state.height/2
  }
  outline()
 }
 box.onlostpointercapture=()=>{drag=null;commit()}
 panel.oninput=e=>{
  const el=e.target,k=el.dataset.key
  before=false
  if(el.dataset.dim!==undefined){
   const i=+el.dataset.dim
   if(!el.value)return
   scale=clamp(Math.round(+el.value),1,+el.max)/+el.max
   q('[data-dim="'+(1-i)+'"]').value=target()[1-i]
   panel.querySelectorAll('[data-e^="scale:"]').forEach(b=>b.setAttribute('aria-pressed',String(parseInt(b.textContent)===scale*100)))
   prepare();draw();return
  }
  if(!k)return
  el.parentElement.querySelector('output').textContent=el.value+(k==='angle'?'°':'')
  if(k==='quality'){quality=+el.value;prepare();return}
  state[k]=+el.value
  draw()
 }
 panel.onchange=e=>{
  if(e.target.dataset.dim!==undefined)e.target.value=target()[+e.target.dataset.dim]
  else commit()
 }
 function auto(){
  const c=document.createElement('canvas')
  renderTo(c,{...base,...Object.fromEntries(['width','height','x','y','rotate','angle','flipX','flipY'].map(k=>[k,state[k]]))},false,false,160)
  const pixels=c.getContext('2d').getImageData(0,0,c.width,c.height).data
  let sum=0,sq=0
  for(let i=0;i<pixels.length;i+=4){const l=.2126*pixels[i]+.7152*pixels[i+1]+.0722*pixels[i+2];sum+=l;sq+=l*l}
  const mean=sum*4/pixels.length,sd=Math.sqrt(Math.max(0,sq*4/pixels.length-mean*mean))
  Object.assign(state,{brightness:clamp(Math.round((125-mean)*.45),-32,32),contrast:clamp(Math.round((65-sd)*.55),-10,25),vibrance:20,shadows:16,lights:-12})
 }
 async function perform(value){
  const [a,...args]=value.split(':'),x=args.join(':')
  if(a==='exit'){root.close();return}
  if(a==='compare'){before=!before;draw();return}
  before=false
  if(a==='download'||a==='save'){
   const save=q('[data-e=save]')
   save.disabled=true
   const name=source.name.replace(/\.[^.]+$/,'')+'-redigert.'+(format==='jpeg'?'jpg':format)
   try{
    const data=tab===3?blob:await encode()
    if(!root.open||!data)return
    const url=URL.createObjectURL(data)
    if(a==='save'){await saveCopy(url,name,data);root.close()}
    else{
     const link=document.createElement('a')
     link.href=url;link.download=name;link.click()
     setTimeout(()=>URL.revokeObjectURL(url),60000)
    }
   }catch(e){q('.edMessage').textContent=e.message}
   finally{save.disabled=false}
   return
  }
  const scroll=panel.scrollTop
  if(a==='tab'||a==='scale'||a==='format'){
   clearTimeout(outputTimer);version++;blob=null;q('[data-e=save]').disabled=false
   if(a==='tab')tab=+x
   if(a==='scale')scale=parseInt(x)/100
   if(a==='format')format=x.toLowerCase()
  }else if(a==='undo'||a==='redo'){
   const [from,to]=a==='undo'?[past,future]:[future,past]
   if(!from.length)return
   to.push(last);last=from.pop();state={...last}
  }else{
   if(a==='reset'){state={...base};scale=1;format='jpeg';quality=86}
   if(a==='auto')auto()
   if(a==='bw')state.mono=!state.mono
   if(a==='filter')state.filter=+x
   if(a==='cropReset'){Object.assign(state,{rotate:0,angle:0,flipX:1,flipY:1});cropRatio('Fritt')}
   if(a==='right'||a==='left'){state.rotate=(state.rotate+(a==='left'?270:90))%360;cropRatio(state.ratio)}
   if(a==='flipX'||a==='flipY')state[a]*=-1
   if(a==='ratio')cropRatio(x)
   commit()
  }
  paintTools();panel.scrollTop=a==='tab'?0:scroll;draw()
 }
 root.onclick=e=>{const b=e.target.closest('[data-e]');if(b)perform(b.dataset.e)}
 root.onkeydown=e=>{
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();perform(e.shiftKey?'redo':'undo')}
 }
 paintTools();draw()
}
