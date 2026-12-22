// Fullskjermsspiller for den lokale bildedemoen.
function createMemories(){
 const root=document.createElement('section')
 root.id='minnespiller'
 root.hidden=true
 root.setAttribute('role','dialog')
 root.setAttribute('aria-label','Minner')
 document.body.append(root)
 let queue,index,slide,playing,frame,last,elapsed,duration=6000,audio,origin
 const current=()=>queue[index].items[slide]
 const background=()=>$$('body > header,body > main,body > aside')
 function open(id){
  const available=new Set(normal())
  queue=stories.map(([title,,cover,ids],key)=>({key,title,cover,items:ids.map(photo).filter(p=>available.has(p))})).filter(s=>s.items.length)
  index=queue.findIndex(s=>s.key===id)
  if(index<0)return toast('Ingen tilgjengelige bilder')
  origin=document.activeElement
  background().forEach(el=>el.inert=true)
  root.hidden=false
  playing=true
  show(0)
  root.querySelector('button').focus({preventScroll:true})
  frame=requestAnimationFrame(tick)
 }
 function close(){
  if(root.hidden)return
  cancelAnimationFrame(frame)
  audio?.close()
  audio=null
  root.hidden=true
  root.replaceChildren()
  background().forEach(el=>el.inert=false)
  render()
  if(origin?.isConnected)origin.focus({preventScroll:true})
  else if(origin?.dataset.a) $$("[data-a]").find(b=>b.dataset.a===origin.dataset.a)?.focus({preventScroll:true})
 }
 const control=(key,symbol,title)=>btn('memory:'+key,symbol,title)
 function updateControls(){
  const fav=current().fav
  $('.memPlay').innerHTML=playing?control('play','pause','Sett på pause'):control('play','play_arrow','Spill av')
  $('.memSound').innerHTML=audio?control('sound','volume_up','Slå av musikk'):control('sound','volume_off','Slå på musikk')
  $('.memFav').innerHTML=control('fav','star',fav?'Fjern fra favoritter':'Legg til i favoritter')
  $('.memFav i').classList.toggle('filled',!!fav)
 }
 function show(n){
  const story=queue[index]
  slide=n
  elapsed=0
  last=performance.now()
  const p=current()
  const focus=root.contains(document.activeElement)?document.activeElement.dataset.a:null
  const preview=dir=>{
   const other=queue[index+dir]
   if(!other)return ''
   const label=dir>0?'Neste':'Forrige'
   const cover=other.items.find(item=>item.n===other.cover)||other.items[0]
   return '<button aria-label="'+label+' minne, '+esc(other.title)+'" class="memPreview '+(dir>0?'after':'before')+'" data-a="memory:skip:'+dir+'"><img alt="" src="'+esc(cover.url)+'"><span><small>'+label+'</small>'+esc(other.title)+'</span></button>'
  }
  root.innerHTML=`
   <div class="memBar">
    <div>${control('exit','close','Lukk minne')}<span>${esc(story.title)}</span></div>
    <div class="memTransport"><span class="memPlay"></span><div class="memTrack">${story.items.map((_,i)=>'<button data-a="memory:jump:'+i+'" aria-label="Vis bilde '+(i+1)+' av '+story.items.length+'"><span style="transform:scaleX('+(i<n?1:0)+')"></span></button>').join('')}</div><span class="memSound"></span></div>
    ${control('settings','settings','Innstillinger for minner')}
   </div>
   <div class="memStage">
    ${preview(-1)}
    <div class="memFrame">
     <img class="memImage" src="${esc(p.url)}" alt="${esc(p.tags)}" draggable="false">
     <div class="memTop"><span>${esc(p.d.replace(/^\D+/,'')+' '+p.y)}</span><span class="memFav"></span>${control('share','share','Del bildet')}${control('more','more_vert','Flere valg')}</div>
     ${n||index?control('prev','chevron_left','Forrige bilde'):''}
     ${control('next','chevron_right',n===story.items.length-1&&index===queue.length-1?'Avslutt minnet':'Neste bilde')}
    </div>
    ${preview(1)}
   </div>
   <div class="memBottom">${control('overview','expand_more','Vis alle bildene i minnet')}</div>
   <div class="memOverview"><h2>${esc(story.title)}</h2>${story.items.map((item,i)=>'<button data-a="memory:jump:'+i+'"><img alt="'+esc(item.tags)+'" src="'+esc(item.url)+'"></button>').join('')}</div>`
  updateControls()
  root.scrollTop=0
  syncOverview()
  if(focus)(root.querySelector('[data-a="'+focus+'"]')||root.querySelector('button')).focus({preventScroll:true})
  if(audio&&playing)chord()
 }
 function syncOverview(){
  const button=root.querySelector('.memBottom button')
  if(!button)return
  const up=root.scrollTop>=10
  if(button.getAttribute('aria-expanded')===String(up))return
  button.setAttribute('aria-expanded',String(up))
  button.setAttribute('aria-label',up?'Tilbake til bildet':'Vis alle bildene i minnet')
  button.querySelector('i').textContent=up?'expand_less':'expand_more'
 }
 root.addEventListener('scroll',syncOverview)
 function advance(dir){
  const next=slide+dir
  if(queue[index].items[next])return show(next)
  if(!queue[index+dir])return dir>0?close():show(0)
  index+=dir
  show(dir>0?0:queue[index].items.length-1)
 }
 function tick(now){
  if(root.hidden)return
  if(playing&&!dialog.open&&!document.hidden&&root.scrollTop<10){
   elapsed+=Math.max(0,Math.min(100,now-last))
   $('.memTrack').children[slide].firstChild.style.transform='scaleX('+Math.min(1,elapsed/duration)+')'
   if(elapsed>=duration)advance(1)
  }
  last=now
  if(!root.hidden)frame=requestAnimationFrame(tick)
 }
 // Rolige akkorder, kun etter at brukeren har slått på lyd.
 function chord(){
  const t=audio.currentTime
  const gain=audio.createGain()
  gain.connect(audio.destination)
  gain.gain.setValueAtTime(0,t)
  gain.gain.linearRampToValueAtTime(.035,t+.5)
  gain.gain.exponentialRampToValueAtTime(.0001,t+duration/1000)
  for(const hz of [[196,247,294],[165,196,247],[131,196,262],[147,220,294]][slide%4]){
   const wave=audio.createOscillator()
   wave.frequency.value=hz
   wave.connect(gain)
   wave.start(t)
   wave.stop(t+duration/1000)
  }
 }
 function action(value){
  const [key,arg]=value.split(':')
  const p=current()
  switch(key){
   case 'exit':return close()
   case 'next':return advance(1)
   case 'prev':return advance(-1)
   case 'skip':index+=Number(arg);return show(0)
   case 'jump':return show(+arg)
   case 'play':playing=!playing;playing?audio?.resume():audio?.suspend();break
   case 'sound':
    if(audio){audio.close();audio=null}
    else{audio=new AudioContext();chord();if(!playing)audio.suspend()}
    break
   case 'fav':p.fav=!p.fav;break
   case 'settings':return menu('Tid per bilde',[3,6,10].map(s=>['memory:time:'+s,duration===s*1000?'check':'timer',s+' sekunder']))
   case 'time':elapsed=elapsed/duration*(+arg*1000);duration=+arg*1000;return closeOverlay()
   case 'more':return menu('Bildevalg',[['memory:info','info','Bildeinformasjon'],['memory:open','photo','Åpne i bildeviseren']])
   case 'info':return modal('Bildeinformasjon','<p>'+esc(p.name)+'<br>'+esc(p.place+' · '+p.d+' '+p.y)+'</p>')
   case 'open':closeOverlay();close();return openImage(queue[index].items.map(item=>item.id),slide)
   case 'share':return modal('Del bildet','<p>Bildet blir bare synlig i Deling i denne demoen.</p>'+row('memory:shared','group','Legg i Deling','primary'))
   case 'shared':p.shared=true;closeOverlay();return toast('Lagt til i Deling')
   case 'overview':
   case 'up':
   case 'down':{
    const up=key==='up'||(key==='overview'&&root.scrollTop>=10)
    const top=up?0:Math.min(root.scrollHeight-root.clientHeight,root.clientHeight-$('.memBottom').offsetHeight)
    root.scrollTop=top
    return syncOverview()
   }
  }
  updateControls()
  root.querySelector('[data-a="memory:'+key+'"]')?.focus({preventScroll:true})
 }
 let start
 root.onpointerdown=e=>{start=e.target.closest('.memFrame')&&!e.target.closest('button')?e.clientX:null}
 root.onpointerup=e=>{if(start!=null&&Math.abs(e.clientX-start)>55)advance(e.clientX<start?1:-1);start=null}
 document.addEventListener('keydown',e=>{
  if(root.hidden||dialog.open)return
  e.stopPropagation()
  const key=({Escape:'exit',ArrowRight:'next',ArrowLeft:'prev',' ':'play',ArrowDown:'down',ArrowUp:'up'})[e.key]
  if(key){e.preventDefault();action(key)}
 },true)
 return {open,close,action}
}
