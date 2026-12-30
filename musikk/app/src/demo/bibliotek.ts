import type { Track, User, HomeResponse } from '../types';

export function bibliotek() {
  const user: User = { id:-1, username:'liv',displayName:'Liv Vik',role:'user' };
  const sourceId = 'demo';
  const artists = ['Nordlys','Lysløypa','Lydlandskap'].map((name,i)=>({name,sourceId,id:'artist'+i}));
  const albums = ['Morgenlys','Sommerregn','Ved havet'].map((title,i)=>({
    title, id:'album'+i, artist:artists[i].name, artistId:artists[i].id, sourceId, year:2025, coverId:'motiv'+i
  }));
  const tracks:Track[] = ['Morgengry','Sommerregn','Nattog','Ved havet'].map((title,i)=>{
    const a=albums[[0,1,0,2][i]];
    return {title,id:'demo-'+i,sourceId,artist:a.artist,artistId:a.artistId,album:a.title,albumId:a.id,
      coverId:a.coverId,starred:i===0,durationMs:[23040,18720,29280,48000][i]};
  });
  const lister=[{id:'liste1',sourceId,name:'Langs fjorden',tracks:tracks.slice(1,3)}];
  const historikk: {playedAt:string;track:Track}[]=[];
  function kall(sti:string, metode:string, data:unknown) {
    const url=new URL(sti,'https://demo.invalid');
    const [, , type,id,del]=url.pathname.split('/');
    const b=(data || {}) as Record<string,unknown>;
    const q=url.searchParams.get('q')?.toLowerCase()||'';
    const treff=(s:string)=>s.toLowerCase().includes(q);
    const playlists=lister.map(l=>({...l,trackCount:l.tracks.length}));
    if (type==='home') return {quickTracks:tracks,recentlyAdded:albums,mostPlayed:albums.slice(0,2),random:albums,playlists,favoriteArtists:artists,warnings:[]} satisfies HomeResponse;
    if (type==='search') return {tracks:tracks.filter(t=>treff(t.title+' '+t.artist)),albums:albums.filter(a=>treff(a.title)),artists:artists.filter(a=>treff(a.name)),remote:[],warnings:[]};
    if (type==='albums') return id ? {...albums.find(a=>a.id===id),tracks:tracks.filter(t=>t.albumId===id)} : {albums,warnings:[]};
    if (type==='artists' && del==='similar') return {artists:[]};
    if (type==='artists') return {...artists.find(a=>a.id===id),albums:albums.filter(a=>a.artistId===id),topTracks:tracks.filter(t=>t.artistId===id)};
    if (type==='browse') return id==='albums'?{albums}:id==='artists'?{artists}:{artists:3,albums:3,playlists:lister.length,genres:0};
    if (type==='favorites') return {tracks:tracks.filter(t=>t.starred),warnings:[]};
    if (type==='star') {
      const t=tracks.find(x=>x.id===b.id);
      if (t) t.starred=!!b.on;
      return {ok:true};
    }
    if (type==='playlists') {
      if (id==='containing') {
        const ids=url.searchParams.get('ids')?.split(',');
        return {editable:lister.map(l=>l.id),containing:lister.filter(l=>l.tracks.some(t=>ids?.includes(t.id))).map(l=>l.id)};
      }
      if (!id && metode==='POST') {
        const playlist={id:'liste'+(lister.length+1),sourceId,name:String(b.name),tracks:tracks.filter(t=>Array.isArray(b.trackIds)&&b.trackIds.includes(t.id))};
        lister.push(playlist);return {playlist};
      }
      const l=lister.find(l=>l.id===id);
      if (l && del==='tracks') {
        l.tracks=tracks.filter(t=>(l.tracks.includes(t)||Array.isArray(b.add)&&b.add.includes(t.id)) && !(Array.isArray(b.remove)&&b.remove.includes(t.id)));
        return {ok:true};
      }
      if (l) return {...l,trackCount:l.tracks.length};
      return {playlists,warnings:[]};
    }
    if (type==='plays' && metode==='POST') {
      const track=tracks.find(t=>t.id===b.trackId);
      if (track) historikk.unshift({track,playedAt:new Date().toISOString()});
      return {ok:true};
    }
    if (type==='history') return {items:historikk};
    if (type==='mix') return {tracks:tracks.filter(t=>t.id!==id)};
    if (type==='me' && !id && metode==='GET') return user;
    if (type==='me' && id==='recent-searches') return {items:[],queries:[],at:0};
    if (type==='podcasts') return {shows:[],latest:[],inProgress:[]};
    if (type==='outputs') return {outputs:[]};
    if (type==='sources') return {sources:[],status:[]};
    throw Error('Denne funksjonen krever en tilkoblet musikkserver.');
  }
  return {user,kall};
}
