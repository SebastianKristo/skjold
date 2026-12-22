const $=q=>document.querySelector(q), $$=q=>[...document.querySelectorAll(q)], page=$('#page'),rail=$('#rail'),dialog=$('dialog'),viewer=$('#viewer'),query=$('#query')
const icon=(i,yes=false)=>'<i aria-hidden="true" class="'+(yes?'filled':'')+'">'+i+'</i>'
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
const btn=(a,i,t,c='',label=false)=>'<button data-a="'+esc(a)+'" aria-label="'+esc(t)+'" class="'+c+'">'+(i?icon(i):'')+(label?'<span>'+esc(t)+'</span>':'')+'</button>'
const row=(a,i,t,c='')=>btn(a,i,t,c,true)
const nav=[['photo_library','Bilder'],['explore','Utforsk'],['map','Kart'],['group','Deling'],['favorite','Favoritter'],['photo_album','Album'],['group','Personer'],['auto_awesome','Minner'],['videocam','Videoer'],['motion_photos_on','Levende bilder'],['screenshot','Skjermbilder'],['lock','Låste mapper'],['archive','Arkivert'],['delete','Papirkurv'],['admin_panel_settings','Administrasjon'],['settings','Innstillinger']]
const src=n=>'assets/'+n+(n===2?'.jpeg':n>=10&&n<=14?'.jpg':'.webp')
const days=[
['Søndag 21. juni','Lofoten',[14,13,18,30,15,16,28,2],2026],
['Lørdag 20. juni','Oslo',[25,16,26,27,17,18,15],2026],
['Fredag 12. juni','Oslofjorden',[30,28,31,29,18],2026],
['Mandag 5. august','Vestlandet',[10,2,13,14,28],2025],
['Tirsdag 2. januar','Oslo',[16,27,25,15],2024],
['Lørdag 1. juli','Nordland',[14,30,10,13,2],2023],
['Søndag 4. september','Verdensrommet',[24,19,21,23,22,20],2022],
['Torsdag 6. mai','Oslo',[17,16,25,26],2021],
['Fredag 10. juli','Kysten',[18,30,31,28],2020],
['Onsdag 28. august','Fjorden',[2,10,14,13],2019]]
let photos=[],albums=[],selected=new Set(),view='Bilder',size=0,choice=false,active=null,subset=[],timer,light=false,info=false,shown=[],order=false
const tags={2:'Fjord solnedgang fjell vann',10:'Fjell hytte natur',13:'By gate hus',14:'Hytte hav fjell',15:'Utsikt by',16:'Operaen båt',17:'By utsikt',18:'Kyst hus',25:'Trikk by',26:'Trikk gate',27:'Trikk',28:'Skyer blå himmel',29:'Skyer',30:'Hav sommer',31:'Skyer'}
function reset(){
 photos=days.flatMap(([d,place,ids,y],day)=>ids.map((n,k)=>({n,url:src(n),d,day,place,y,name:'IMG_'+(8412-day*100-k)+'.jpg',tags:tags[n]||'Planet',fav:[14,2,25,19].includes(n)&&!k||n===28&&day===0})))
 photos.forEach((p,i)=>{p.id=i;p.person=i%4})
 photos.splice(15,0,{id:photos.length,url:'assets/demo-bil.png',name:'IMG_8300.png',tags:'svart bil mann blå genser trær høst by',place:'Oslo',d:days[1][0],day:1,y:2026,person:4,origin:'KI-generert demobilde'})
 albums=[['Sommer i nord',[0,1,2,5,6]],['Byliv i Oslo',[10,9,11,12,13]],['Langs kysten',[2,3,14,16],true],['Himmel og hav',[5,16,17,18,19]],['Fjordlys',[7,21,48]],['Planeter',[35,36,37,38,39,40],true],['Operaen',[5,9]],['Fjellferie',[21,20,24,32]],['Helgetur',[4,12,17],true],['Oslofjorden',[17,16,15,18,19]],['Nordland',[32,31,30,33]]]
}
reset()
const stories=[['På denne dagen','For ett år siden',2,[7,0,1,5,6]],['Helg i Oslo','Juni 2026',25,[8,9,10,11]],['Høyt til fjells','Sommeren 2025',10,[20,21,22,24]],['Blå øyeblikk','Fra samlingen din',28,[6,5,4,16,17]],['Ved havet','Nordland',14,[0,3,4]],['Nattehimmel','September 2022',19,[35,36,37]]]
function memories(){return '<div class="memories"><div class="strip">'+stories.map(([t,s,n],j)=>'<button class="story" data-a="story:'+j+'"><img alt="" src="'+src(n)+'"><strong>'+t+'</strong><small>'+s+'</small></button>').join('')+'</div>'+btn('prev','chevron_left','Forrige minner','prev')+btn('next','chevron_right','Flere minner','next')+'</div>'}
function toast(s){$('#toast').textContent=s;$('#toast').classList.add('show');clearTimeout(timer);timer=setTimeout(()=>$('#toast').classList.remove('show'),3000)}
function closeOverlay(){dialog.close()}
function modal(t,body){dialog.innerHTML='<div class="line"><h2>'+esc(t)+'</h2>'+btn('close','close','Lukk','round')+'</div>'+body;if(!dialog.open)dialog.showModal()}
function menu(t,items){modal(t,'<div class="list">'+items.map(v=>row(...v)).join('')+'</div>')}
function normal(){return photos.filter(p=>!p.trash&&!p.archived&&!p.lock)}
function tile(p,k){return '<div tabindex="0" role="button" aria-label="Åpne '+esc(p.name)+'" class="tile" data-id="'+p.id+'" style="--ratio:'+([1.52,1,.91,1.29,1,1.14,1.68,.98,1.2][k%9])+'"><'+(p.video?'video':'img')+' draggable="false" alt="'+esc(p.tags)+'" loading="lazy" src="'+p.url+'">'+(p.video?'</video>':'')+btn('pick:'+p.id,'check_circle','Velg','pick')+(p.video?'<span class="flag">'+icon('play_circle')+'</span>':'')+'</div>'}
function cols(){return Math.max(2,Math.round((page.clientWidth-70)/[224,180,145,116,94,76][size]))}
function grid(arr){const num=cols()
 if(num>=4 && size===0){
   const lines=Math.ceil(arr.length/num)
   let offset=0
   return Array.from({length:lines},(_,j)=>{
     const n=Math.ceil((arr.length-offset)/(lines-j)),start=offset
     offset+=n
     return '<div class="grid flow" style="--unit:'+Math.max(120,Math.round((page.clientWidth-86)/(num*1.14)))+'px">'+arr.slice(start,offset).map((p,k)=>tile(p,k+start))+'</div>'
   }).join('')
 }
 return '<div class="grid" style="--cols:'+num+';--unit:'+Math.max(130,Math.round((page.clientWidth-86)/(num*1.14)))+'px">'+arr.map(tile).join('')+'</div>'}
function heading(s,extra=''){return '<div class="line heading"><h1>'+esc(s)+'</h1>'+extra+'</div>'}
function cover(a,t,s,url){return '<button class="cover" data-a="'+a+'"><img src="'+url+'" alt=""><strong>'+esc(t)+'</strong><small>'+esc(s)+'</small></button>'}
const month=p=>p.d.split(' ').at(-1).replace(/^./,s=>s.toUpperCase())+' '+p.y
function timeline(arr){
 const months=new Map()
 for(const p of arr){
  const key=month(p)
  if(!months.has(key))months.set(key,[])
  months.get(key).push(p)
 }
 return Array.from(months,([title,items])=>
  '<div class="period" data-year="'+items[0].y+'">'+heading(title)+'</div>'+
  '<div class="day line">'+btn('day:'+items.map(p=>p.id).join(','),'check_circle','Velg hele måneden')+
  items.length+(items.length===1?' bilde':' bilder')+'</div>'+grid(items)
 ).join('')
}
const services='Musikk Media Bilder Drive Kontor Skriv Notat Glimt Torden Stack Backup Lab Kalender Huske Cloud Konto'.split(' ')
let stars=services.slice(0,6),editing=false
const launcher=$('#launcher')
function apps(){
 const cells=items=>'<div class="services">'+items.map(t=>'<button class="'+(t==='Bilder'?'here':'')+'" data-a="service:'+t+'"><img alt="" src="assets/'+t.toLowerCase()+'.png">'+t+(editing?icon(stars.includes(t)?'check_circle':'add_circle'):'')+'</button>').join('')+'</div>'
 launcher.innerHTML='<div class="cloudLabel"><b></b><div>Skjold-tjenestene<small>Åpnes gjennom Skjold Cloud</small></div></div><section><div class="line">Favoritter'+btn('pencil',editing?'check':'edit',editing?'Ferdig':'Rediger favoritter')+'</div>'+cells(stars)+'</section><section><h4>Flere tjenester</h4>'+cells(services.filter(t=>!stars.includes(t)))+'</section>'
}
launcher.onbeforetoggle=e=>{if(e.newState==='open'){editing=false;apps();launcher.scrollTop=0}}
const sorts=['Sist brukte','Navn','Flest elementer'],filtersAlbum=['Alle','Delt med meg','Mine album']
let term='',filterIndex=0,sortIndex=0,asList=false
function albumCards(){
 const cards=albums.map(([t,ids,shared],j)=>({j,t,shared,items:ids.map(photo).filter(p=>p&&!p.trash&&!p.lock)}))
 .filter(c=>c.t.toLowerCase().includes(term.toLowerCase())&&(!filterIndex||!!c.shared===(filterIndex===1)))
 .sort((a,b)=>sortIndex===1?a.t.localeCompare(b.t,'nb'):sortIndex===2?b.items.length-a.items.length:(albums[b.j].used||0)-(albums[a.j].used||0))
 const card=(a,t,img,sub)=>'<button data-a="'+a+'"><span class="square">'+img+'</span><span><strong>'+esc(t)+'</strong><small>'+sub+'</small></span></button>'
 return (!term&&filterIndex!==1?card('new','Nytt album',icon('add'),''):'')+cards.map(({j,t,items,shared})=>card('album:'+j,t,items.length?'<img src="'+items[0].url+'" alt="">':icon('photo_album'),items.length+(items.length===1?' element':' elementer')+' · '+(shared?'Delt':'Eier'))).join('')+(!cards.length?'<p>Ingen album funnet</p>':'')
}
function albumView(){
 return '<div class="albums">'+heading('Album',btn('new','add','Nytt album'))+'<label>'+icon('search')+'<input type="search" aria-label="Søk i albumene" placeholder="Søk i albumene" value="'+esc(term)+'"></label><div class="tabs">'+filtersAlbum.map((t,i)=>row('scope:'+i,'',t,i===filterIndex?'chosen':'')).join('')+'</div><div class="line"><button data-a="sortAlbum">'+icon('swap_vert')+sorts[sortIndex]+icon('expand_more')+'</button>'+btn('layout',asList?'grid_view':'format_list_bulleted',asList?'Rutenett':'Listevisning')+'</div><div id="albumGrid" class="'+(asList?'rows':'')+'">'+albumCards()+'</div></div>'
}
page.oninput=e=>{if(e.target.matches('.albums input')){term=e.target.value;$('#albumGrid').innerHTML=albumCards()}}
let names=['Liv Vik','Amir Berg','Emma Lie','Ola Dahl','Sebastian'],hiddenPeople=new Set(),linked=new Set(),showHidden=false
const avatar=j=>j===4?'<span class="portrait demoCar"></span>':'<span class="portrait" style="background:'+['#ffb49f','#b5e6d6','#d2bcff','#ffda8b'][j]+'">'+esc(names[j][0])+'</span>'
function personPage(a){
 return '<div class="personHead line">'+btn('go:Personer','chevron_left','Tilbake')+'<div><small>'+a.length+' bilder</small><h1>'+esc(names[active])+'</h1></div>'+btn('mergePerson','merge','Slå sammen personer')+btn('hidePerson',hiddenPeople.has(active)?'visibility':'visibility_off',hiddenPeople.has(active)?'Vis person':'Skjul person')+'</div><div class="bio">'+avatar(active)+'<div>'+row('rename','edit','Endre navn')+row('connect','link',linked.has(active)?'Fjern kobling':'Koble til Skjold-bruker')+'</div></div>'+[...new Set(a.map(month))].map(m=>{const group=a.filter(p=>month(p)===m);return '<div class="period" data-year="'+group[0].y+'"><h1>'+m.replace(' '+a[0].y,'')+'</h1></div><div class="grid" style="--cols:'+cols()+'">'+group.map(tile).join('')+'</div>'}).join('')
}
let prefs=[true,true],previous='Bilder',account='Liv Vik'
const sizes=['Ekstra store','Store','Middels','Små','Mindre','Minste']
function settingsPage(){
 const item=(i,t,s='',a='preview',v='')=>'<button data-a="'+a+'">'+icon(i)+'<span>'+esc(t)+(s?'<small>'+s+'</small>':'')+'</span>'+(v?'<code>'+v+'</code>':icon('chevron_right'))+'</button>'
 const section=(t,s)=>'<h3>'+t+'</h3><div class="prefs">'+s+'</div>'
 const toggle=i=>'<span class="switch '+(prefs[i]?'enabled':'')+'"></span>'
 return '<div class="settings"><div class="line">'+btn('go:'+previous,'chevron_left','Tilbake')+'<h1>Innstillinger</h1></div><div class="columns"><div><div class="account"><div class="profile"><b>'+esc(account[0])+'</b></div>'+row('account','edit',account)+'<small>liv@example.com</small>Administrator · Skjold-konto</div>'+
 section('Konto og sikkerhet',item('link','Skjold-konto','','preview','Koblet')+item('lock','Passkey','Styres i Skjold Cloud','preview','Klar')+item('lock','Bytt passord')+item('qr_code','Tofaktor','Kode fra autentiseringsapp','preview','Av'))+
 section('Enheter og økter',item('public','Denne enheten','Logget inn med Skjold','preview','Nettleseren')+item('qr_code','Godkjenn innlogging','For nye enheter')+item('logout','Logg ut'))+
 section('Om',item('info','Skjold Bilder','','credits','Lokal demo')+item('auto_awesome','Hva er nytt','','updates')+item('info','Siste feil','','preview','Ingen')+item('dns','Server','Lokal forhåndsvisning','storage')+item('tune','Administrasjon','','go:Administrasjon')+item('restart_alt','Tilbakestill demodata','','reset'))+
 '</div><div><div class="prefs upload">'+item('upload','Last opp','Velg bilder fra datamaskinen','upload')+'</div>'+
 section('Lagring','<div class="usage"><b>88 GB</b> brukt av deg<div class="meter"></div>Serveren · 352 GB ledig av 1 TB</div>'+item('delete','Papirkurv','Tømmes av seg selv etter 30 dager','go:Papirkurv'))+
 section('Visning',item('visibility','Tema','','theme',light?'Lyst':'Mørkt')+'<div class="density"><div class="line">Rutenett i tidslinjen<code>'+sizes[size]+'</code></div><div>'+sizes.map((s,i)=>'<button aria-label="'+s+'" data-a="density:'+i+'" aria-pressed="'+(size===i)+'"><span style="--cells:'+(i+2)+'"></span></button>').join('')+'</div></div>'+item('filter_none','Slå sammen like bilder','Vis serieopptak som én stabel','pref:0',toggle(0))+item('motion_photos_on','Spill av levende bilder','Når du åpner bildet','pref:1',toggle(1)))+
 section('Personvern',item('lock','Låste mapper','','go:Låste mapper',String(photos.filter(p=>p.lock).length))+item('visibility_off','Skjulte personer','','hidden',String(hiddenPeople.size))+item('search','Glem siste søk','','forget',String(recent.length)))+
 section('Varsler',item('notifications','Varsler fra backup','','updates','Bare i appen'))+'</div></div></div>'
}
let returnPage='Bilder',returnScroll=0,returnQuery='',drafts=[]
function updatesPage(){
 const previews=[0,2].map(j=>'<img src="'+src(stories[j][2])+'" alt="">').join('')
 return '<div class="updates"><div class="line">'+btn('updatesBack','arrow_back','Tilbake','round')+'<h1>Oppdateringer</h1>'+btn('updateOptions','more_horiz','Flere valg','round')+'</div>'+
 '<div class="updateActions">'+row('compose','add','Ny samtale','primary')+'<button data-a="allAlbums"><span>Alle album</span>'+icon('chevron_right')+'</button></div><h3>I dag</h3>'+
 '<div class="feed">'+drafts.map((d,j)=>'<button data-a="compose:'+j+'">'+icon('chat_bubble')+'<span><strong>'+esc(d.name)+'</strong><small>Utkast · '+esc(d.text)+'</small></span></button>').join('')+
 '<button data-a="go:Minner">'+icon('star')+'<span><strong>Du har '+stories.length+' minner i dag</strong><span class="collage">'+previews+'</span><small>Vis minner '+icon('arrow_forward')+'</small></span></button>'+
 '<button data-a="jobs">'+icon('task_alt')+'<span><strong>Alle jobber er ferdige</strong><small>Vis jobber '+icon('arrow_forward')+'</small></span></button></div></div>'
}
const types=['Alle','Bilder','Videoer','Skjermbilder','Levende bilder','Selfier','Favoritter','RAW','Panorama']
const mediaIcons=['','image','videocam','screenshot','motion_photos_on','face','favorite','raw_on','panorama']
const facets=['Personer','Sted','Kamera','Dato','Medier']
const facetIcons=['group','location_on','photo_camera','calendar_today','photo_library']
let recent=['Fjell','Oslo'],searchText='',picked={},oldest=false
function clearExplore(){searchText='';picked={};oldest=false}
function attributes(p){
 return [hiddenPeople.has(p.person)?'':names[p.person],p.place,p.local?'Lokal fil':p.id%2?'iPhone':'Pixel',String(p.y),p.video?'Videoer':'Bilder']
}
const aliases={sort:'svart',sorte:'svart',svart:'svart',svarte:'svart',bilen:'bil',biler:'bil',blått:'blå',blåe:'blå',rødt:'rød',røde:'rød',fjellene:'fjell',fjellet:'fjell',sjø:'hav',skyer:'sky',bilder:'bilde'}
const skipWords=new Set('og med ved i på av en ei et fra foran bak til som står sitter er den det der siden nær'.split(' '))
function terms(text){
 return (text.toLowerCase().match(/[\p{L}\p{N}]+/gu)||[]).filter(w=>!skipWords.has(w)).map(w=>aliases[w]||w)
}
function matchesPhoto(p,words){
 const data=terms([p.tags,p.name,p.desc,p.d,p.video?'video':'bilde',...attributes(p),...albums.filter(([,ids])=>ids.includes(p.id)).map(([name])=>name)].join(' '))
 return words.every(w=>data.some(t=>w==='bil'?t==='bil':t.startsWith(w)))
}
function findPhotos(){
 const words=terms(searchText)
 const results=normal().filter(p=>{
  const meta=attributes(p)
  if(!matchesPhoto(p,words))return false
  return Object.entries(picked).every(([k,t])=>{
   if(k!=='4')return meta[k]===t
   if(t==='Favoritter')return p.fav
   if(t==='Skjermbilder')return /skjermbilde|screenshot/i.test(p.name)
   if(t==='RAW')return /\.(raw|dng|nef|cr2)$/i.test(p.name)
   return meta[4]===t||p.tags.includes(t)
  })
 })
 return oldest?results.reverse():results
}
function expRow(a,i,t){return '<button data-a="'+esc(a)+'">'+icon(i)+'<span>'+esc(t)+'</span>'+icon('chevron_right')+'</button>'}
function explorationBody(){
 const arr=findPhotos()
 if(searchText||Object.keys(picked).length){
  shown=arr.map(p=>p.id)
  return '<div class="line"><h3>'+(arr.length?arr.length+' treff':'Ingen treff')+'</h3>'+row('clearExplore','close','Nullstill')+'</div>'+(arr.length?grid(arr):'<p>Prøv et annet søkeord eller fjern et filter.</p>')
 }
 shown=[]
 const places=[...new Set(arr.map(p=>p.place))]
 return '<div class="faces">'+names.map((name,j)=>name&&!hiddenPeople.has(j)?'<button data-a="person:'+j+'">'+avatar(j)+'<span>'+esc(name)+'</span></button>':'').join('')+'<button data-a="allPeople">'+icon('more_horiz')+'<span>Alle</span></button></div>'+
 (recent.length?'<div class="line"><h3>Nylige søk</h3>'+row('forget','','Tøm')+'</div><div class="historyList">'+recent.map((t,i)=>expRow('recent:'+i,'history',t)).join('')+'</div>':'')+
 '<div class="shortcuts">'+expRow('latest:taken','schedule','Nylig tatt')+expRow('latest:added','upload','Nylig lagt til')+expRow('type:2','videocam','Videoer')+expRow('type:6','favorite','Favoritter')+'</div>'+
 '<div class="line"><h3>Steder</h3>'+row('go:Kart','map','Vis kart')+'</div><div class="covers">'+places.map(t=>{const pics=arr.filter(p=>p.place===t);return cover('place:'+t,t,pics.length+' bilder',pics[0].url)}).join('')+'</div>'
}
function remember(){
 const text=searchText.trim()
 if(text)recent=[text,...recent.filter(t=>t!==text)].slice(0,5)
}
function explorePage(){
 const chip=(a,i,t,active,drop=false)=>'<button data-a="'+a+'" aria-pressed="'+active+'">'+(i?icon(i):'')+'<span>'+esc(t)+'</span>'+(drop?icon('expand_more'):'')+'</button>'
 return '<div class="explore"><h1>Søk</h1><form id="exploreForm">'+icon('auto_awesome')+'<input id="exploreQuery" type="search" aria-label="Søk i bilder" placeholder="Fjell og blå himmel" value="'+esc(searchText)+'" autocomplete="off">'+btn('facets','tune','Søkefiltre')+'</form>'+
 '<div class="chips">'+chip('sortExplore','swap_vert',oldest?'Eldste':'Nyeste',false,true)+'<b></b>'+types.map((t,j)=>chip('type:'+j,mediaIcons[j],t,(picked[4]||'Alle')===t)).join('')+'</div>'+
 '<div class="chips">'+facets.map((t,j)=>chip('facet:'+j,facetIcons[j],picked[j]||t,!!picked[j],true)).join('')+'</div><div id="matches">'+explorationBody()+'</div></div>'
}
function bindExplore(){
 $('#exploreForm button').type='button'
 $('#exploreForm').onsubmit=e=>{e.preventDefault();remember();$('#exploreQuery').blur()}
 $('#exploreQuery').oninput=e=>{searchText=e.target.value;selected.clear();choice=false;$('#matches').innerHTML=explorationBody();sync()}
}
function render(){
 const scroll=page.scrollTop
 $('nav').innerHTML=nav.map(([i,t],k)=>(k===4?'<h4>Bibliotek</h4>':k===14?'<h4>Mer</h4>':'')+row('go:'+t,i,t,t===({Person:'Personer',Samling:'Album'}[view]||view)?'active':'')).join('')
 page.className=view==='Bilder'?'timeline':view==='Person'?'person':'';rail.innerHTML=''
 let a=normal(),html='',title=view
 switch(view){
 case 'Bilder':html=memories()+(a.length?timeline(order?[...a].reverse():a):heading('Bilder'));break
 case 'Oppdateringer':html=updatesPage();break
 case 'Utforsk':html=explorePage();break
 case 'Nylig tatt':case 'Nylig lagt til':
 a=view==='Nylig tatt'?a.filter(p=>p.day===a[0].day):a.slice(0,12)
 html=heading(view,btn('go:Utforsk','arrow_back','Tilbake'))+grid(a);break
 case 'Kart':{
 let places=[...new Set(a.map(p=>p.place))]
 html=heading(view)+'<div class="map">'+[['Lofoten',53.5,23],['Nordland',56,38],['Vestlandet',39,68],['Oslo',49.5,76]].map(([t,x,y])=>'<button class="mapPin" style="left:'+x+'%;top:'+y+'%" data-a="search:'+t+'">'+icon('location_on',true)+t+'</button>').join('')+'</div>'+'<a class="source" href="https://www.naturalearthdata.com/" target="_blank" rel="noopener">Kartdata fra Natural Earth ↗</a>'+'<div class="covers">'+places.map(t=>{let z=a.filter(p=>p.place===t);return cover('search:'+t,t,z.length+' bilder',z[0].url)}).join('')+'</div>';break}
 case 'Album':html=albumView();break
 case 'Personer':html=heading(showHidden?'Skjulte personer':'Personer',btn('visible',showHidden?'visibility':'visibility_off',showHidden?'Vis personer':'Skjulte personer'))+'<div class="people">'+names.map((name,j)=>name&&hiddenPeople.has(j)===showHidden?'<button data-a="person:'+j+'">'+avatar(j)+esc(name)+'</button>':'').join('')+'</div>';break
 case 'Minner':html=heading('Minner')+'<div class="covers">'+stories.map(([t,s,n],j)=>cover('story:'+j,t,s,src(n))).join('')+'</div>';break
 case 'Innstillinger':html=settingsPage();break
 case 'Administrasjon':html=heading(view)+'<div class="list panel">'+row('jobs','work','Jobber')+row('profile','person','Brukere')+row('storage','dns','Serverplass')+'</div>';break
 default:{
 const searchWords=terms(query.value)
 const filters={'Person':p=>p.person===active,'Favoritter':p=>p.fav,'Videoer':p=>p.video,'Deling':p=>p.shared,'Søk':p=>matchesPhoto(p,searchWords),'Samling':p=>albums[active][1].includes(p.id)}
 a=view==='Papirkurv'?photos.filter(p=>p.trash):view==='Arkivert'?photos.filter(p=>p.archived&&!p.trash):view==='Låste mapper'?photos.filter(p=>p.lock&&!p.trash):a.filter(filters[view]||(()=>false))
 if(view==='Person'){html=personPage(a);break}
 title=view==='Søk'?'Søk etter «'+query.value+'»':view==='Samling'?albums[active][0]:view
 html=heading(title,view==='Samling'?row('go:Album','arrow_back','Album','round'):view==='Søk'?row('go:Bilder','close','Avslutt søk','round'):'')+'<div class="spacer"></div>'+(a.length?grid(a):'<div class="empty">'+icon(nav.find(x=>x[1]===view)?.[0]||'search_off')+'<h2>'+(view==='Søk'?'Ingen treff':'Her er det tomt')+'</h2><p>'+(view==='Søk'?'Prøv et annet sted, år eller motiv.':'Det er ingen elementer her i demoen.')+'</p>'+row('go:Bilder','arrow_back','Til bilder','tonal')+'</div>')
 }}
 if(view!=='Utforsk')shown=a.map(p=>p.id);page.innerHTML=html;if(view==='Utforsk')bindExplore();page.scrollTop=scroll
 const strip=$('.strip');if(strip){const move=()=>{$('.prev').hidden=strip.scrollLeft<5;$('.next').hidden=strip.scrollLeft+strip.clientWidth>=strip.scrollWidth-5};strip.onscroll=move;move()}
 sync();layoutRail()
}
function go(v){
 if(view==='Utforsk'&&v!==view)remember()
 if(v==='Oppdateringer'){
  if(view!==v){returnPage=view;returnScroll=page.scrollTop;returnQuery=query.value}
  $('#bell').classList.add('read')
 }
 closeOverlay();viewer.replaceChildren();selected.clear();choice=false;if(v==='Innstillinger'&&view!==v)previous=view;view=v;if(v!=='Søk')query.value='';page.scrollTop=0;render()}
function sync(){
 const n=selected.size;document.body.classList.toggle('choosing',!!n||choice)
 $$('.tile').forEach(el=>{let yes=selected.has(+el.dataset.id);el.classList.toggle('sel',yes);el.querySelector('.pick').innerHTML=icon(yes?'check':'check_circle')})
 $$('.day button').forEach(b=>b.classList.toggle('marked',b.dataset.a.slice(4).split(',').every(x=>selected.has(+x))))
 const bar=$('#actions')
 if(!n&&!choice){bar.replaceChildren();return}
 const allFav=n&&[...selected].every(id=>photo(id).fav)
 const group=buttons=>'<div class="actionGroup">'+buttons+'</div>'
 const start=btn('cancel','close','Avbryt valg')+'<b aria-live="polite">'+(n?'<span>'+n+'</span> valgt':'Velg bilder')+'</b>'
 let actions=''
 if(!n)actions=row('all','select_all','Velg alle','primary')
 else if(view==='Papirkurv')actions=row('restore','restore','Gjenopprett','primary')
 else actions=btn('favorite','favorite',allFav?'Fjern fra favoritter':'Legg til i favoritter',allFav?'isFav':'')+
  row('share','share','Del','shareSelection')+
  group(btn('link','link','Del lenke','wide')+btn('download','download','Last ned','wide'))+
  group(btn('add','add_photo_alternate','Legg i album')+(n>1?btn('stack','layers','Slå sammen','wide'):'')+
   btn('lock','lock',view==='Låste mapper'?'Flytt tilbake':'Flytt til låst mappe','wide')+
   btn('archive','archive',view==='Arkivert'?'Ta ut av arkivet':'Arkiver','wide')+btn('more','more_horiz','Mer','compact'))+
  btn('delete','delete','Slett')
 bar.innerHTML=start+actions
}
function pick(id){choice=false;selected.has(id)?selected.delete(id):selected.add(id);sync()}
let periods=[],dragId=null
function layoutRail(){
 periods=$$('.period').map(el=>{
  const year=el.dataset.year,label=el.querySelector('h1').textContent
  return {year,label:label.includes(year)?label:label+' '+year,top:el.offsetTop-page.offsetTop}
 })
 const max=page.scrollHeight-page.clientHeight
 rail.replaceChildren()
 if(!periods.length||max<=0)return
 const years=periods.filter((p,i)=>!i||p.year!==periods[i-1].year)
 const gap=Math.min(32,rail.clientHeight/Math.max(1,years.length-1))
 let bottom=-gap
 for(const [i,p] of years.entries()){
  const top=Math.min(rail.clientHeight-(years.length-1-i)*gap,Math.max(bottom+gap,p.top/max*rail.clientHeight))
  if(gap<24&&i%Math.ceil(24/gap))continue
  const button=document.createElement('button')
  button.dataset.a='year:'+p.year
  button.textContent=p.year
  button.style.top=top+'px'
  button.setAttribute('aria-label','Gå til '+p.year)
  rail.append(button)
  bottom=top
 }
 rail.append(document.createElement('output'))
 mark()
}
function mark(){
 if(!rail.childElementCount)return
 const max=page.scrollHeight-page.clientHeight
 const ratio=Math.min(1,Math.max(0,page.scrollTop/Math.max(1,max)))
 const period=ratio>=.999?periods.at(-1):periods.filter(p=>p.top<=page.scrollTop+page.clientHeight*.26).at(-1)||periods[0]
 rail.style.setProperty('--progress',ratio*100+'%')
 rail.querySelector('output').textContent=period.label
 for(const b of rail.querySelectorAll('button'))b.classList.toggle('now',b.textContent===period.year)
}
page.onscroll=mark
new ResizeObserver(layoutRail).observe(page)
function seek(e){
 const r=rail.getBoundingClientRect()
 page.scrollTop=(page.scrollHeight-page.clientHeight)*Math.min(1,Math.max(0,(e.clientY-r.top)/r.height))
 mark()
}
rail.onpointerdown=e=>{
 if(e.button!==0||dragId!==null)return
 dragId=e.pointerId
 rail.setPointerCapture(dragId)
 rail.classList.add('dragging')
 if(e.target.dataset.a){jump(e.target.textContent);mark()}else seek(e)
}
rail.onpointermove=e=>{if(e.pointerId===dragId)seek(e)}
rail.onlostpointercapture=()=>{dragId=null;rail.classList.remove('dragging')}
rail.onwheel=e=>{e.preventDefault();page.scrollTop+=e.deltaY*(e.deltaMode===1?18:e.deltaMode===2?page.clientHeight:1)}
let pos=0,edit='',press
const photo=id=>photos.find(p=>p.id===id)
function openImage(ids,i=0){subset=ids.filter(id=>photo(id)&&!photo(id).trash);if(!subset.length)return toast('Ingen tilgjengelige bilder');pos=i;info=false;paint()}
function paint(){
 let p=photo(subset[pos]);if(!p)return
 SkjoldPhoto.render(viewer,subset.map(photo),pos,info)
}
function done(msg){closeOverlay();selected.clear();choice=false;viewer.replaceChildren();render();toast(msg)}
const list=()=>selected.size?[...selected]:viewer.childElementCount?[subset[pos]]:[]
function apply(f,msg){list().map(photo).forEach(f);done(msg)}
function jump(year){let e=$$('.period').find(el=>el.dataset.year===year);if(e)page.scrollTop=e.offsetTop-page.offsetTop-20}
function act(val){
 const [a,...rest]=val.split(':'),x=rest.join(':'),id=+x,p=photo(id),ids=list()
 switch(a){case 'close':closeOverlay();break;
 case 'go':return go(x)
 case 'next':case 'prev':$('.strip').scrollBy({left:(a==='next'?1:-1)*($('.story').offsetWidth+12),behavior:'smooth'});break
 case 'story':closeOverlay();memory.open(id);break
 case 'memory':memory.action(x);break
 case 'person':active=id;go('Person');break
 case 'album':active=id;albums[id].used=Date.now();go('Samling');break
 case 'year':jump(x);break
 case 'size':size=(size+1)%6;render();break
 case 'options':menu('Visning',[['choose','check_circle','Velg bilder'],['all','select_all','Velg alle'],['order','sort',order?'Nyeste først':'Eldste først'],['theme',light?'dark_mode':'light_mode',light?'Mørkt tema':'Lyst tema']]);break
 case 'order':order=!order;closeOverlay();render();break
 case 'theme':light=!light;document.body.classList.toggle('light',light);closeOverlay();render();break
 case 'choose':choice=true;closeOverlay();sync();break
 case 'all':selected=new Set(shown);choice=false;closeOverlay();sync();break
 case 'pick':pick(id);break
 case 'day':{const all=x.split(',').map(Number),off=all.every(k=>selected.has(k));all.forEach(k=>off?selected.delete(k):selected.add(k));choice=false;sync();break}
 case 'cancel':selected.clear();choice=false;sync();break
 case 'favorite':{const yes=!ids.every(k=>photo(k).fav);apply(p=>p.fav=yes,yes?'Lagt til i Favoritter':'Fjernet fra Favoritter');break}
 case 'vmore':{
  const item=photo(subset[pos])
  SkjoldPhoto.toggleMenu(viewer,[
   ['download','Last ned','D'],
   ['link','Del lenke'],
   ['zoom',$('.picture').classList.contains('zoomed')?'Vis hele bildet':'Zoom inn'],
   ['vfav',item.fav?'Fjern fra favoritter':'Legg til i favoritter'],
   ['add','Legg i album'],
   ...(!item.video?[['export','Endre størrelse og format']]:[]),
   ['archive',item.archived?'Ta ut av arkivet':'Arkiver','A'],
   ['lock',item.lock?'Flytt tilbake':'Flytt til låst mappe'],
   ['delete','Slett']
  ])
  break
 }
 case 'more':{
  modal('Flere valg','<div class="duo">'+row('link','link','Del lenke')+row('download','download','Last ned')+'</div><div class="list">'+(ids.length>1?row('stack','layers','Slå sammen'):'')+row('lock','lock',view==='Låste mapper'?'Flytt tilbake':'Flytt til låst mappe')+row('archive','archive',view==='Arkivert'?'Ta ut av arkivet':'Arkiver')+'</div>');break
 }
 case 'share':menu('Del',[['link','link','Del lenke'],['shared','group','Legg i Deling']]);break
 case 'link':modal('Del lenke','<p>Dette er en lokal demo. Ingen delingslenke blir opprettet.</p>'+row('shared','group','Vis i Deling','primary'));break
 case 'shared':apply(p=>p.shared=true,'Lagt til i Deling i demoen');break
 case 'download':closeOverlay();ids.forEach(k=>{const a=document.createElement('a');a.href=photo(k).url;a.download=photo(k).local?photo(k).name:'Skjold-'+k+'.'+a.href.split('.').at(-1);a.click()});break
 case 'delete':modal('Flytt til papirkurven?','<p>Du kan gjenopprette utvalget i denne demoen.</p>'+row('trash','delete','Flytt til papirkurven','primary'));break
 case 'trash':apply(p=>p.trash=true,'Flyttet til papirkurven');break
 case 'restore':apply(p=>p.trash=false,'Gjenopprettet');break
 case 'archive':apply(p=>p.archived=view!=='Arkivert','Arkivet er oppdatert');break
 case 'lock':modal('Låst mappe','<p>Viser hvordan flytting ser ut i demoen. Ingen filer låses på enheten.</p>'+row('move','folder','Flytt','primary'));break
 case 'move':apply(p=>p.lock=view!=='Låste mapper','Flyttet i demoen');break
 case 'stack':if(ids.length<2)return toast('Velg minst to bilder');albums.push(['Bildestabel',ids]);done('Samlet i albumet Bildestabel');break
 case 'add':menu('Legg i album',[['new','add','Nytt album'],...albums.map(([t],j)=>['to:'+j,'photo_album',t])]);break
 case 'to':albums[id][1]=[...new Set([...albums[id][1],...ids])];done('Lagt i '+albums[id][0]);break
 case 'new':modal('Nytt album','<input autofocus id="name" placeholder="Albumnavn" maxlength="64">'+row('create','add','Opprett album','primary'));break
 case 'create':if(!$('#name').value.trim())return $('#name').focus();if(view==='Samling')active++;term='';filterIndex=0;albums.unshift([$('#name').value.trim(),ids]);albums[0].used=Date.now();done('Album opprettet');break
 case 'profile':menu(account,[['storage','cloud','648 GB av 1 TB brukt'],['settings','settings','Innstillinger'],['go:Administrasjon','admin_panel_settings','Administrasjon'],['reset','restart_alt','Tilbakestill demo']]);break
 case 'pencil':editing=!editing;apps();break
 case 'service':if(editing){stars=stars.includes(x)?stars.filter(t=>t!==x):[...stars,x];apps();break}
 launcher.hidePopover();if(x==='Drive')return window.open('drive.html','_blank','noopener');return act(x==='Bilder'?'go:Bilder':x==='Konto'?'profile':'demo')
 case 'scope':filterIndex=id;render();break
 case 'sortAlbum':menu('Sorter album',sorts.map((t,i)=>['sortBy:'+i,i===sortIndex?'check':'sort',t]));break
 case 'sortBy':sortIndex=id;closeOverlay();render();break
 case 'layout':asList=!asList;render();break
 case 'density':size=id;render();break
 case 'pref':prefs[id]=!prefs[id];render();break
 case 'preview':toast('Kun forhåndsvisning i den lokale demoen');break
 case 'hidden':showHidden=true;go('Personer');break
 case 'visible':showHidden=!showHidden;render();break
 case 'hidePerson':hiddenPeople.has(active)?hiddenPeople.delete(active):hiddenPeople.add(active);go('Personer');break
 case 'account':case 'rename':modal('Endre navn','<input id="rename" maxlength="60" autofocus value="'+esc(a==='account'?account:names[active])+'">'+row('saveName:'+a,'check','Lagre','primary'));break
 case 'saveName':{const name=$('#rename').value.trim();if(!name)return;if(x==='account')account=name;else names[active]=name;closeOverlay();render();break}
 case 'connect':if(linked.has(active)){linked.delete(active);render()}else menu('Koble til Skjold-bruker',[['bind','person',account+' · Demo']]);break
 case 'bind':linked.add(active);closeOverlay();render();break
 case 'mergePerson':menu('Slå sammen med',names.flatMap((name,j)=>j===active||!name?[]:[['combine:'+j,'person',name]]));break
 case 'combine':photos.forEach(p=>{if(p.person===id)p.person=active});names[id]='';hiddenPeople.delete(id);closeOverlay();render();break
 case 'zoom':closeOverlay();SkjoldPhoto.toggleZoom(viewer);break


 case 'demo':toast('Denne tjenesten er ikke tilgjengelig i demoen');closeOverlay();break
 case 'storage':modal('Lagringsplass','<h2>648 GB <small>av 1 TB</small></h2><div class="meter"></div><p>352 GB ledig på demoserveren</p>'+row('go:Papirkurv','delete','Åpne papirkurven','tonal'));break
 case 'updates':go('Oppdateringer');break
 case 'updatesBack':query.value=returnQuery;go(returnPage);page.scrollTop=returnScroll;break
 case 'updateOptions':menu('Oppdateringer',[['unread','mark_email_unread','Merk som ulest'],['settings','settings','Innstillinger']]);break
 case 'unread':$('#bell').classList.remove('read');closeOverlay();toast('Merket som ulest');break
 case 'allAlbums':filterIndex=0;term='';go('Album');break
 case 'compose':{
  const d=x?drafts[id]:null
  modal('Ny samtale','<select aria-label="Mottaker" id="recipient">'+names.filter((n,i)=>n&&!hiddenPeople.has(i)).map(n=>'<option '+(n===d?.name?'selected':'')+'>'+esc(n)+'</option>').join('')+'</select><textarea aria-label="Melding" placeholder="Skriv en melding">'+esc(d?.text||'')+'</textarea><p>Utkastet blir bare lagret i denne fanen.</p>'+row('draft:'+x,'edit','Lagre utkast','primary'));break
 }
 case 'draft':{
  const d={name:$('#recipient').value,text:dialog.querySelector('textarea').value.trim()}
  if(!d.text||!d.name)return
  if(x)drafts[id]=d;else drafts.unshift(d)
  closeOverlay();render();break
 }
 case 'sortExplore':oldest=!oldest;go('Utforsk');break
 case 'forget':recent=[];render();break
 case 'recent':searchText=recent[id];remember();go('Utforsk');break
 case 'clearExplore':clearExplore();go('Utforsk');break
 case 'allPeople':showHidden=false;go('Personer');break
 case 'place':picked[1]=x;go('Utforsk');break
 case 'latest':go(x==='taken'?'Nylig tatt':'Nylig lagt til');break
 case 'type':if(!id||picked[4]===types[id])delete picked[4];else picked[4]=types[id];go('Utforsk');break
 case 'facets':menu('Søkefiltre',[...facets.map((t,i)=>['facet:'+i,facetIcons[i],t]),['clearExplore','restart_alt','Nullstill']]);break
 case 'facet':{
  const options=id===4?types.slice(1):[...new Set(normal().map(p=>attributes(p)[id]).filter(Boolean))]
  menu(facets[id],[['refine:'+id,'clear_all','Alle'],...options.map(t=>['refine:'+id+':'+t,picked[id]===t?'check':facetIcons[id],t])]);break
 }
 case 'refine':{
  const [k,...parts]=rest
  if(parts.length)picked[k]=parts.join(':');else delete picked[k]
  go('Utforsk');break
 }
 case 'jobs':modal('Jobber','<p>0 i gang · 0 i kø · 0 feilet</p><div class="list">'+['Videobilder','Ansikter','Tekst i bilder','Ting'].map(t=>'<p class="label">'+icon('check_circle')+t+' · 100 %</p>').join('')+'</div>');break
 case 'settings':go('Innstillinger');break
 case 'credits':window.open('assets/credits.json','_blank','noopener');break
 case 'reset':clearExplore();recent=['Fjell','Oslo'];drafts=[];photos.filter(p=>p.local).forEach(p=>URL.revokeObjectURL(p.url));reset();names=['Liv Vik','Amir Berg','Emma Lie','Ola Dahl','Sebastian'];hiddenPeople.clear();linked.clear();showHidden=false;account='Liv Vik';stars=services.slice(0,6);term='';filterIndex=sortIndex=0;asList=false;prefs=[true,true];size=0;order=false;go('Bilder');break
 case 'upload':case 'folder':
  if(importing){importStatus.hidden=false;break}
  $(a==='upload'?'#files':'#folder').click();break
 case 'hideImport':importStatus.hidden=true;break

 case 'filter':menu('Søkefiltre',[['go:Favoritter','favorite','Favoritter'],['go:Videoer','videocam','Videoer'],['search:Oslo','location_on','Oslo'],['search:Fjell','landscape','Fjell'],['search:2025','calendar_today','2025']]);break
 case 'search':selectSearch(x);break
 case 'clearQuery':query.value='';go('Bilder');query.focus();suggest();break
 case 'jump':pos=id;paint();break
 case 'exit':viewer.replaceChildren();render();break
 case 'forward':case 'back':pos=(pos+(a==='forward'?1:-1)+subset.length)%subset.length;paint();break
 case 'info':info=!info;paint();break
 case 'vfav':{
 const item=photo(subset[pos])
 item.fav=!item.fav
 closeOverlay()
 toast(item.fav?'Lagt til i Favoritter':'Fjernet fra Favoritter')
 break
 }
 case 'edit':case 'export':{
 closeOverlay()
 const source=photo(subset[pos])
 if(source.video)return toast('Velg et stillbilde for å redigere')
 SkjoldPhoto.edit(source,a==='export'?3:0,(url,name)=>{
 const copy={...source,url,name,id:photos.length,local:true,fav:false,shared:false,filter:''}
 photos.unshift(copy)
 if(view==='Samling')albums[active][1].unshift(copy.id)
 subset=[copy.id,...subset];pos=0;paint();toast('Kopien er lagret i denne fanen')
 })
 break
 }
 }}
const importStatus=$('#importStatus')
let importTimer,importing=false
// Read every batch. Large folders may arrive in several readEntries calls.
async function collectDrop(roots){
 const files=[]
 let skipped=0
 async function visit(entry){
  try{
   if(entry.isDirectory){
    const reader=entry.createReader()
    while(true){
     const batch=await new Promise((resolve,reject)=>reader.readEntries(resolve,reject))
     if(!batch.length)break
     for(const child of batch)await visit(child)
    }
   }else if(entry.isFile){
    files.push(await new Promise((resolve,reject)=>entry.file(resolve,reject)))
   }else if(entry instanceof File)files.push(entry)
   else skipped++
  }catch{skipped++}
 }
 for(const entry of roots)await visit(entry)
 return {files,skipped}
}
const dropZone=$('#dropZone')
let dragDepth=0
function clearDrop(){
 dragDepth=0
 dropZone.hidden=true
}
function acceptsDrop(e){
 if(!e.dataTransfer?.types.includes('Files'))return false
 e.preventDefault()
 // Keep open dialogs and unsaved edits intact.
 if(importing||document.querySelector('dialog[open]')){
  e.dataTransfer.dropEffect='none'
  return false
 }
 e.dataTransfer.dropEffect='copy'
 return true
}
document.addEventListener('dragenter',e=>{
 if(!acceptsDrop(e))return
 dragDepth++
 dropZone.hidden=false
})
document.addEventListener('dragover',e=>{
 if(acceptsDrop(e))dropZone.hidden=false
})
document.addEventListener('dragleave',()=>{
 if(--dragDepth<=0)clearDrop()
})
window.addEventListener('dragend',clearDrop)
window.addEventListener('blur',clearDrop)
document.addEventListener('drop',e=>{
 clearDrop()
 if(!acceptsDrop(e))return
 // Capture handles before the browser clears the drag data store.
 const items=Array.from(e.dataTransfer.items||[]).filter(item=>item.kind==='file')
 const roots=items.length?items.map(item=>item.webkitGetAsEntry?.()||item.getAsFile()):Array.from(e.dataTransfer.files)
 importMedia(collectDrop(roots))
})
function chooseMedia(event){
 const files=Array.from(event.target.files)
 event.target.value=''
 if(files.length)importMedia({files,skipped:0})
}
async function importMedia(source){
 clearTimeout(importTimer)
 importing=true
 const status=importStatus.querySelector('strong')
 const details=importStatus.querySelector('small')
 const progress=importStatus.querySelector('progress')
 const symbol=importStatus.querySelector('i')
 const added=[]
 importStatus.hidden=false
 importStatus.classList.remove('finished')
 symbol.textContent='cloud_upload'
 status.textContent='Ser etter bilder og videoer'
 details.textContent='Leser filer og mapper'
 progress.removeAttribute('value')
 const {files,skipped:unreadable}=await source
 progress.max=files.length||1
 progress.value=0
 for(let start=0;start<files.length;start+=16){
  status.textContent='Leser inn '+start+' av '+files.length
  details.textContent=files[start].name
  const batch=files.slice(start,start+16)
  const results=await Promise.all(batch.map(async file=>{
   if(!file.size||! /^(image|video)\//.test(file.type))return
   try{
    // Sjekk lesetilgang uten å laste hele videoer inn i minnet.
    await file.slice(0,64).arrayBuffer()
    return {n:-1,local:true,video:file.type.startsWith('video/'),url:URL.createObjectURL(file),
     tags:file.name,name:file.name,place:'Denne enheten',d:'Tirsdag 22. desember',y:2026,day:-1}
   }catch{return}
  }))
  added.push(...results.filter(Boolean))
  progress.value=start+batch.length
  await new Promise(resolve=>setTimeout(resolve,0))
 }
 if(added.length){
  added.forEach((item,i)=>item.id=photos.length+i)
  memory.close()
  photos=added.concat(photos)
  order=false
  go('Bilder')
 }
 importing=false
 const skipped=unreadable+files.length-added.length
 importStatus.classList.add('finished')
 symbol.textContent=added.length?'check':'info'
 status.textContent=added.length?added.length+(added.length===1?' fil lagt til':' filer lagt til'):'Ingen lesbare bilder eller videoer'
 details.textContent=(skipped?skipped+' hoppet over · ':'')+'Bare i denne fanen'
 importTimer=setTimeout(()=>importStatus.hidden=true,4500)
}
$('#files').onchange=chooseMedia
$('#folder').onchange=chooseMedia

const suggestions=$('#suggestions')
let highlighted=-1
function dismissSearch(){
 suggestions.hidden=true
 query.setAttribute('aria-expanded','false')
 query.removeAttribute('aria-activedescendant')
 highlighted=-1
}
function suggest(){
 const value=query.value.trim().toLowerCase()
 const parts=terms(value)
 const people=names.flatMap((name,i)=>name&&!hiddenPeople.has(i)&&name.toLowerCase().includes(value)?[i]:[])
 const albumsFound=albums.flatMap(([name],i)=>name.toLowerCase().includes(value)?[i]:[])
 const option=(action,symbol,title,cls='')=>'<button type="button" role="option" tabindex="-1" class="'+cls+'" data-a="'+esc(action)+'" aria-label="'+esc(title)+'">'+symbol+'<span>'+esc(title)+'</span></button>'
 const find=t=>option('search:'+t,icon('search'),t)
 let html=''
 if(!value){
  const examples=[...new Set([...recent,'Fjell','Oslo','Sebastian ved sort bil'])].slice(0,3)
  html='<div>'+examples.map(find).join('')+'</div><div>'+option('go:Favoritter',icon('star'),'Favoritter')+'</div>'
  if(people.length)html+='<div class="suggestPeople">'+people.reverse().map(i=>option('person:'+i,avatar(i),names[i])).join('')+'</div>'
  html+=option('allPeople',icon('arrow_forward'),'Se alle personer','seePeople')
 }else{
  html=people.map(i=>option('person:'+i,avatar(i),names[i])).join('')+albumsFound.slice(0,4).map(i=>option('album:'+i,icon('photo_album'),albums[i][0])).join('')
  const other=[...new Set([...recent,...normal().map(p=>p.place)])].filter(t=>t.toLowerCase().startsWith(value)&&t.toLowerCase()!==value)
  if(!html||parts.length>1)html+=find(query.value.trim())
  if(!people.length)html+=other.slice(0,3).map(find).join('')
 }
 suggestions.innerHTML=html
 suggestions.hidden=false
 suggestions.scrollTop=0
 highlighted=-1
 query.setAttribute('aria-expanded','true')
 query.removeAttribute('aria-activedescendant')
 $$('#suggestions button').forEach((el,i)=>el.id='suggestion-'+i)
}
function selectSearch(value){
 dismissSearch()
 query.blur()
 if(!value.trim())return
 query.value=value.trim()
 recent=[query.value,...recent.filter(t=>t!==query.value)].slice(0,5)
 go('Søk')
}
query.onfocus=suggest
query.onclick=suggest
query.oninput=()=>{go(query.value.trim()?'Søk':'Bilder');suggest()}
query.onkeydown=e=>{
 if(e.isComposing)return
 if(e.key==='Escape'){e.preventDefault();e.stopPropagation();dismissSearch();query.blur();return}
 if(!['ArrowUp','ArrowDown','Enter'].includes(e.key))return
 e.preventDefault()
 if(suggestions.hidden)suggest()
 const opts=$$('#suggestions button')
 if(e.key==='Enter'){
  if(highlighted>=0)opts[highlighted].click()
  else selectSearch(query.value)
  return
 }
 highlighted=highlighted<0?(e.key==='ArrowDown'?0:opts.length-1):(highlighted+(e.key==='ArrowDown'?1:-1)+opts.length)%opts.length
 opts.forEach((el,i)=>el.setAttribute('aria-selected',String(i===highlighted)))
 query.setAttribute('aria-activedescendant',opts[highlighted].id)
 opts[highlighted].scrollIntoView({block:'nearest'})
}
$('.search').addEventListener('focusout',e=>{if(!e.currentTarget.contains(e.relatedTarget))dismissSearch()})
document.addEventListener('pointerdown',e=>{if(!e.target.closest('.search'))dismissSearch()})
suggestions.onmousedown=e=>e.preventDefault()
suggestions.onclick=()=>{dismissSearch();query.blur()}

let held=false
page.onpointerdown=e=>{const t=e.target.closest('.tile');clearTimeout(press);held=false;if(!t||e.target.closest('button'))return;press=setTimeout(()=>{held=true;pick(+t.dataset.id)},450)}
for(const ev of ['pointerup','pointercancel','pointerleave'])page.addEventListener(ev,()=>clearTimeout(press))
document.onclick=e=>{const b=e.target.closest('[data-a]'),t=e.target.closest('.tile');if(b)return act(b.dataset.a);if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeOverlay()}if(!t||held)return;let n=+t.dataset.id;if(choice||selected.size||e.shiftKey||view==='Papirkurv')pick(n);else openImage(shown,shown.indexOf(n))}
document.addEventListener('keydown',viewerShortcut,true)
function viewerShortcut(e){
 if(!viewer.childElementCount||document.querySelector('dialog[open]'))return
 if(!e.shiftKey||e.altKey||e.ctrlKey||e.metaKey||e.repeat||e.target.matches('input,textarea'))return
 const action={D:'download',A:'archive'}[e.key.toUpperCase()]
 if(!action)return
 e.preventDefault()
 e.stopPropagation()
 viewer.querySelector('.photoMenu')?.dismiss()
 act(action)
}
document.onkeydown=e=>{if($('#editor')||launcher.matches(':popover-open'))return;if(dialog.open){if(e.key==='Enter'&&$('#name'))act('create');return}if(e.key==='Escape'){query.blur();return act(viewer.childElementCount?'exit':selected.size||choice?'cancel':'go:Bilder')}if(e.target.matches('input,textarea'))return;if(e.key==='Enter'&&e.target.matches('.tile'))e.target.click();if(viewer.childElementCount){if(e.key==='ArrowRight')act('forward');if(e.key==='ArrowLeft')act('back')}else if(e.key==='/'){e.preventDefault();query.focus()}}
let resize;window.onresize=()=>{clearTimeout(resize);resize=setTimeout(render,90)}
const memory=createMemories()
const previewRoutes={utforsk:'Utforsk',oppdateringer:'Oppdateringer',editor:'Bilder',eksport:'Bilder',album:'Album',person:'Person',innstillinger:'Innstillinger',bilde:'Bilder',valg:'Bilder',tjenester:'Bilder'}
function preview(){
 memory.close()
 $('#editor')?.close()
 const key=location.hash.slice(1)
 if(key==='person')active=0
 go(previewRoutes[key]||'Bilder')
 if(key==='editor'||key==='eksport'){openImage(shown);act(key==='editor'?'edit':'export')}
 if(key==='bilde'||key==='meny')openImage(shown)
 if(key==='meny')act('vmore')
 if(key==='valg')$('.day button')?.click()
 if(key==='sok')query.focus()
 if(key==='bil')selectSearch('Sebastian ved sort bil')
 if(key==='minne')memory.open(0)
 if(key==='tjenester')launcher.showPopover()
}
window.onhashchange=preview
preview()

const tip=document.createElement('div')
tip.id='hint'
tip.popover='manual'
tip.setAttribute('role','tooltip')
document.body.append(tip)
let hintTimer,anchor
function hideTip(){
 clearTimeout(hintTimer)
 anchor?.removeAttribute('aria-describedby')
 anchor=null
 tip.hidePopover()
}
function hint(b,delay){
 if(!b||anchor===b||b.disabled||suggestions.contains(b)||rail.contains(b))return
 hideTip()
 anchor=b
 hintTimer=setTimeout(()=>{
  if(!b.isConnected)return hideTip()
  const [a,x]=(b.dataset.a||'').split(':')
  const on=b.getAttribute('aria-pressed')==='true'
  const text=({save:'Lagre som en ny kopi i denne fanen',download:'Last ned den ferdige bildefilen',compare:on?'Vis redigert bilde':'Sammenlign med originalen',bw:'Slå svart-hvitt av eller på',auto:'Juster lys og kontrast automatisk'})[b.dataset.e]||({exit:'Tilbake til bildene',share:'Del eller opprett en lenke',edit:'Beskjær, juster farger og legg på filtre',info:info?'Lukk bildeinformasjon':'Vis bildeinformasjon',delete:'Flytt til papirkurven',vmore:'Flere valg og eksport',pick:selected.has(+x)?'Fjern markeringen':'Velg bilde',fav:photo(+x)?.fav?'Fjern fra favoritter':'Legg til i favoritter',year:'Gå til '+x,service:editing?'Endre favorittstatus for '+x:'Åpne '+x,sortAlbum:'Sorter album',filter:'Avgrens søket',upload:'Velg bilder eller videoer',folder:'Velg en mappe med bilder og videoer',day:'Velg eller fjern hele gruppen',stack:'Slå sammen valgte bilder',jump:'Vis bilde '+(+x+1)})[a]||b.dataset.tip||b.getAttribute('aria-label')
  if(!text)return
  tip.textContent=text
  b.setAttribute('aria-describedby','hint')
  tip.showPopover()
  const r=b.getBoundingClientRect()
  tip.style.left=Math.max(6,Math.min(innerWidth-tip.offsetWidth-6,r.left+(r.width-tip.offsetWidth)/2))+'px'
  tip.style.top=(r.bottom+tip.offsetHeight+12<innerHeight?r.bottom+8:r.top-tip.offsetHeight-8)+'px'
 },delay)
}
document.addEventListener('pointerover',e=>{if(e.pointerType==='mouse')hint(e.target.closest('button'),380)})
document.addEventListener('pointerout',e=>{if(anchor&&!anchor.contains(e.relatedTarget))hideTip()})
document.addEventListener('focusin',e=>hint(e.target.closest('button:focus-visible'),100))
for(const event of ['pointerdown','focusout','scroll','click'])document.addEventListener(event,hideTip,true)
window.addEventListener('blur',hideTip)
window.addEventListener('resize',hideTip)
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&tip.matches(':popover-open')){e.preventDefault();e.stopPropagation();hideTip()}},true)
