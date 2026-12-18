// Eksempeldata for en isolert iOS-simulator. Ingen forespørsler til musikkserveren.
export const bruker = { id: 1, username: 'demo', displayName: 'Prøverom', role: 'admin' };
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
    me:bruker,users:{users:[bruker]},'auth/passkeys':{passkeys:[]},
    home:{quickTracks:tracks.filter(t=>t.starred),jumpBackIn:albums,favoriteArtists:artists,recentlyAdded:albums,
      mostPlayed:albums.slice().reverse(),random:albums.slice(2),playlists,warnings:[]},
    new:{added:albums,fromArtists:[],forYou:[],profile:[],forgotten:tracks.slice(3,8),rediscover:albums,genres,warnings:[]},
    naa:{vaer:null,sted:null,lister:[]},albums:{albums,warnings:[]},artists:{artists},genres:{genres},charts:{charts:[]},
    favorites:{tracks:tracks.filter(t=>t.starred),warnings:[]},playlists:{playlists,warnings:[]},
    'playlists/containing':{containing:[],editable:playlists.map(p=>p.id)},
    'me/recent-searches':{items:[],queries:['Eira','Jazz'],at:1},
    history:{items:tracks.map((track,i)=>({track,playedAt:new Date(Date.now()-i*600000).toISOString()}))},
    browse:{artists:artists.length,albums:albums.length,playlists:playlists.length,genres:genres.length},
    'browse/artists':{artists},'browse/albums':{albums},
    podcasts:{shows:[show],latest:[episode],inProgress:[]},'podcasts/feed':{...show,episodes:[episode],subscribed:true,progress:{}},
    'podcasts/search':{shows:[show]},books:{configured:{audio:true,ebook:true,audiobookshelf:false},scanning:false,scannedAt:null,error:null,audiobooks:[bok],ebooks:[],progress:{}},
    'books/audio/bok1':bok,settings:{duplicatePreference:'quality',version:'Demo',yubalUrl:null,ytmusicSearch:false,publicUrl:null},
    sources:{sources:[{id:sourceId,kind:'navidrome',name:'Prøvebibliotek',url:'https://example.org',username:null,hasPassword:false,hasToken:false,enabled:true,priority:1}]},
    yubal:{configured:false,online:false,jobs:[]},outputs:{configured:false,outputs:[]},
    'radio/favoritter':{favoritter:[]},'radio/norske':{kanaler:[]},'radio/topp':{kanaler:[]},'radio/egne':{kanaler:[]},'radio/sjangre':{sjangre:[]}
  };
  for (const a of albums) data['albums/'+a.id]={...a,tracks:tracks.filter(t=>t.albumId===a.id)};
  for (const a of artists) data['artists/'+a.id]={...a,albums:albums.filter(b=>b.artistId===a.id)};
  playlists.forEach((p,i)=>{data['playlists/'+p.id]={...p,tracks:tracks.slice(6*i,6*i+6)}});
  function svar(sti,valg={}) {
    if (valg.method && valg.method!=='GET') throw Error('Endringer på serveren er slått av i Prøverom.');
    const url = new URL(sti,'https://example.org');
    const key=url.pathname.replace(/^\/api\//,'');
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
