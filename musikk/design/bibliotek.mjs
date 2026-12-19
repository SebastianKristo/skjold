export const utganger = [
  { id: 'lms:demo', name: 'Lesekrok', model: 'fab4', kind: 'squeezebox', connected: false, playing: false },
  { id: 'dlna:demo', name: 'Vinterhage', kind: 'dlna', connected: false, playing: false },
];
// Eksempeldata for en isolert iOS-simulator. Ingen forespørsler til musikkserveren.
export const bruker = { id: 1, username: 'demo', displayName: 'Prøverom', skjold: true, ring: true, role: 'admin' };
export function bibliotek(mappe) {
  const navn = ['Sjøglass', 'Etter regnet', 'Lysløypa', 'Bak månen', 'Vidde', 'Sommerfugl'];
  const artister = ['Eira', 'Myr', 'Nordavind', 'Liv Sivert', 'Fjordlys', 'Linnea'];
  const sourceId = 'demo';
  const lyd = mappe + 'lyd.wav';
  const bilde = id => mappe + id + '.png';
  const artists = artister.map((name,i)=>({name,id:'artist'+i,sourceId,coverId:'cover'+i,albumCount:1}));
  const albums = navn.map((title,i)=>({title,sourceId,id:'album'+i,artist:artister[i],artistId:artists[i].id,
    year:2026-i,trackCount:3,durationMs:180000,coverId:artists[i].coverId,genre:['Pop','Jazz','Elektronika'][i%3]}));
  const tracks = albums.flatMap((a,i)=>[a.title,'Nordlys','Skumring'].map((title,j)=>({
    id:'spor'+i+'-'+j,sourceId,title,track:j+1,artist:a.artist,artistId:a.artistId,album:a.title,albumId:a.id,
    durationMs:60000,coverId:a.coverId,genre:a.genre,starred:j===0
  })));
  const playlists = ['Rolig morgen','På vei','Kveld i stua'].map((name,i)=>({id:'liste'+i,sourceId,name,trackCount:6,coverId:'cover'+(5-i)}));
  const genres = albums.slice(0,3).map(a=>({name:a.genre,albums:2,coverIds:albums.filter(b=>a.genre===b.genre).map(b=>b.coverId)}));
  const show = {title:'Mellom tonene',author:'Skjold Studio',feedUrl:'https://example.org/podkast',image:bilde('cover4')};
  const episode = {guid:'episode',feedUrl:show.feedUrl,show:show.title,title:'Lyden av et rom',durationSec:60,audioUrl:lyd,image:show.image};
  const bok = {id:'bok1',kind:'lydbok',source:'lokal',title:'Vinterlys',author:'Eira',durationSec:60,hasCover:true,
    addedAt:'2026-01-01',partCount:1,chapterCount:1,chapters:[{title:'Prolog',startSec:0,endSec:60}],
    parts:[{index:0,title:'Prolog',durationSec:60,startSec:0,mime:'audio/wav',ext:'wav'}]};
  const data = {
    apps:{cloud_url:null,apps:[]},cluster:{enabled:false},
    cloud:{state:'off',paired:false,auto:false,envKey:false,keySaved:false,pairedAt:null,account:null,
      remoteUrl:null,remoteError:null,tunnel:'off',oidc:false,members:0,message:null,cloudUrl:'https://example.org'},
    'sources/status':{status:[{id:sourceId,ok:true,version:'Demo'}]},
    'system/update':{installed:false,version:'Demo',pending:false,log:null,status:null},
    'outputs/settings':{lmsUrl:null,skjoldHosts:'',streamBase:null},
    'outputs/dlna':{spillere:[],manuelle:[],ssdp:false,finner:null,sok:{sist:null,nettsok:null,nett:[]},lyrion:[]},
    'books/settings':{audioDir:null,ebookDir:null,absUrl:null,absToken:false},
    'naa/innstillinger':{pa:false,posisjon:null,navn:null,fraEnv:false,tidssone:'Europe/Oslo'},
    lyttekart:{pa:false,periode:'aar',steder:[],kart:{steder:[],ukjente:[],medSted:0}},
    podme:{configured:false,email:null,loggedIn:false,error:null},
    'podcasts/lagring':{configured:false,dir:null,jobber:[],lagret:[],regler:[],bruk:{podkaster:0,episoder:0,bytes:0}},
    'radio/opptak':{configured:false,dir:null,pagaende:[],sanger:[],planer:[],kategorier:[],kanalKategorier:{}},
    'playlist-sync':{enabled:false,running:false,report:[],last:null},
    'lyrics-scan':{running:false,albums:6,albumsDone:6,tracks:18,found:18,fromSource:18,missing:0,skipped:0,
      stored:{total:18,found:18,synced:18},auto:false},
    me:bruker,users:{users:[bruker]},'auth/passkeys':{passkeys:[]},
    home:{quickTracks:tracks.filter(t=>t.starred),jumpBackIn:albums,favoriteArtists:artists,recentlyAdded:albums,
      mostPlayed:albums.slice().reverse(),random:albums.slice(2),playlists,warnings:[]},
    new:{added:albums,fromArtists:[],forYou:[],profile:[],forgotten:tracks.slice(3,8),rediscover:albums,genres,warnings:[]},
    naa:{vaer:null,sted:null,lister:[]},albums:{albums,warnings:[]},artists:{artists},genres:{genres},charts:{charts:[]},
    favorites:{tracks:tracks.filter(t=>t.starred),warnings:[]},playlists:{playlists,warnings:[]},
    'playlists/containing':{containing:[],editable:playlists.map(p=>p.id)},
    'me/recent-searches':{items:[{kind:'album',id:albums[0].id,title:albums[0].title,
      subtitle:albums[0].artist,coverId:albums[0].coverId}],queries:['Eira','Jazz'],at:1},
    history:{items:tracks.map((track,i)=>({track,playedAt:new Date(Date.now()-i*600000).toISOString()}))},
    browse:{artists:artists.length,albums:albums.length,playlists:playlists.length,genres:genres.length},
    'browse/artists':{artists},'browse/albums':{albums},
    podcasts:{shows:[show],latest:[episode],inProgress:[]},'podcasts/feed':{...show,episodes:[episode],subscribed:true,progress:{}},
    'podcasts/search':{shows:[show]},books:{configured:{audio:true,ebook:true,audiobookshelf:false},scanning:false,scannedAt:null,error:null,audiobooks:[bok],ebooks:[],progress:{}},
    'books/audio/bok1':bok,settings:{duplicatePreference:'quality',version:'Demo',yubalUrl:null,ytmusicSearch:false,publicUrl:null},
    sources:{sources:[{id:sourceId,kind:'navidrome',name:'Prøvebibliotek',url:'https://example.org',username:null,hasPassword:false,hasToken:false,enabled:true,priority:1}]},
    yubal:{configured:false,online:false,jobs:[]},outputs:{configured:true,outputs:utganger},
    'radio/favoritter':{favoritter:[]},'radio/norske':{kanaler:[]},'radio/topp':{kanaler:[]},'radio/egne':{kanaler:[]},'radio/sjangre':{sjangre:[]}
  };
  for (const a of albums) data['albums/'+a.id]={...a,tracks:tracks.filter(t=>t.albumId===a.id)};
  for (const a of artists) data['artists/'+a.id]={...a,albums:albums.filter(b=>b.artistId===a.id)};
  playlists.forEach((p,i)=>{data['playlists/'+p.id]={...p,tracks:tracks.slice(6*i,6*i+6)}});
  for (const g of genres) data['genres/'+encodeURIComponent(g.name)]={name:g.name,albums:albums.filter(a=>a.genre===g.name)};
  function svar(sti,valg={}) {
    if(sti==='/api/me/recent-searches' && valg.method==='PUT'){
      data['me/recent-searches']=JSON.parse(JSON.stringify(valg.body));
      return {ok:true};
    }
    if (valg.method && valg.method!=='GET') throw Error('Endringer på serveren er slått av i Prøverom.');
    const url = new URL(sti,'https://example.org');
    const key=url.pathname.replace(/^\/api\//,'');
    if(/^recap[/][0-9]{4}([/][0-9]{1,2})?$/.test(key)){
      const year=Number(key.split('/')[1]);
      return {year,month:Number(key.split('/')[2] || url.searchParams.get('month'))||null,minutes:180,plays:180,
        bySource:[{sourceId,minutes:180}],topGenre:'Jazz',firstPlay:null,yubal:{albums:0,first:null},
        topArtists:artists.map(a=>({...a,minutes:30,plays:30})),
        topTracks:tracks.slice(0,5).map(t=>({...t,trackId:t.id,plays:10})),
        topAlbums:albums.map(a=>({...a,albumId:a.id,plays:30}))};
    }
    if(key.startsWith('lyrics/'))return {synced:true,lines:['Lyset hviler over fjorden','En tone bryter gjennom','Vi følger den mot land','Til dagen våkner igjen'].map((text,i)=>({text,startMs:i*15000}))};
    if(key==='search'){
      const q=(url.searchParams.get('q')||'').trim().toLowerCase();
      const treff=x=>[x.title,x.name,x.artist,x.genre].some(s=>s?.toLowerCase().includes(q));
      return {tracks:tracks.filter(treff),albums:albums.filter(treff),artists:artists.filter(treff),remote:[],warnings:[]};
    }
    if(!Object.hasOwn(data,key)) throw Error('Ikke tilgjengelig i prøvebiblioteket.');
    return JSON.parse(JSON.stringify(data[key]));
  }
  return {svar,lyd,bilde};
}
