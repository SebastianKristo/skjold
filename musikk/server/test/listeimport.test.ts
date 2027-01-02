import { expect, it, vi } from 'vitest';
import { parseList, readList, reconcile } from '../src/listeimport.js';
import type { MediaSource } from '../src/types.js';

const yt = parseList('https://music.youtube.com/playlist?list=PL1234567890&si=foo');
const spotify = parseList('https://open.spotify.com/playlist/1234567890123456789012');
it('avviser fremmede domener og ugyldige lenker', () => {
  for (const s of ['https://youtube.com.evil.test/?list=PL1234567890','http://localhost','https://open.spotify.com/album/1234567890123456789012']) expect(()=>parseList(s)).toThrow();
});
it('henter bare YouTube-metadata og følger sidepekere', async () => {
  const get = vi.fn(async (url:string) => Response.json(url.includes('playlists?') ? {items:[{snippet:{title:'Liste'}}]} :
    url.endsWith('a%2Bb') ? {items:[{snippet:{title:'Sang',videoOwnerChannelTitle:'Artist - Topic'}}]} :
    {items:[{snippet:{title:'A - B (Official Video)'}}],nextPageToken:'a+b'}));
  expect((await readList(yt,1,get as typeof fetch,{YOUTUBE_DATA_API_KEY:'test'})).songs).toEqual([{artist:'A',title:'B'},{artist:'Artist',title:'Sang'}]);
  expect(get).toHaveBeenCalledTimes(3);
});
it('skiller brukerne og krever eierskap hos Spotify',async()=>{
  const env = { SPOTIFY_CLIENT_ID:'test',SPOTIFY_REFRESH_2:'test' };
  const get = vi.fn(async (url:string) => Response.json(url.endsWith('token') ? {access_token:'test'} : url.endsWith('me') ? {id:'2'} : {owner:{id:'1'}}));
  await expect(readList(spotify,1,get as typeof fetch,env)).rejects.toThrow();
  expect(get).not.toHaveBeenCalled();
  await expect(readList(spotify,2,get as typeof fetch,env)).rejects.toThrow(/eier/);
  expect(get).toHaveBeenCalledTimes(3);
});
it('Spotify støtter begge svarformatene og paginering',async()=>{
  const t = {name:'Test',artists:[{name:'A'}]};
  const get = async (url:string)=>Response.json(url.endsWith('token') ? {access_token:'test'} : url.endsWith('me') ? {id:'2'} :
    url.includes('fields') ? {name:'Min',owner:{id:'2'}} : url.endsWith('offset=0') ? {items:[{item:t}],next:'fortsett'} : {items:[{track:t}]});
  expect((await readList(spotify,2,get as typeof fetch,{SPOTIFY_CLIENT_ID:'test',SPOTIFY_REFRESH_2:'test'})).songs).toHaveLength(2);
});
it('bevarer lokale tillegg, hopper over tvetydige treff og duplikater', async()=>{
  const songs = ['En','To','To','Tre'].map(title=>({artist:'A',title}));
  const src = {config:{name:'Lokalt'}, playlist:async()=>({tracks:[{id:'n:En'},{id:'n:Ekstra'}]}),
    search:async(title:string)=>({tracks:Array(title==='Tre'?2:1).fill({artist:'a',title,id:'n:'+title})}),
    createPlaylist:vi.fn(async()=>({id:'n:1'})),addToPlaylist:vi.fn()} ;
  const save=vi.fn();
  for (const id of [undefined,'n:1']) {
    const result=await reconcile({name:'Min',songs},src as unknown as MediaSource,id,save,vi.fn());
    expect(result.missing).toEqual(['A – Tre']);
    expect(src.addToPlaylist).toHaveBeenLastCalledWith('1',['To']);
  }
  expect(save).toHaveBeenCalledTimes(1);
  expect(src.createPlaylist).toHaveBeenCalledWith('Min',['En']);
});

import { buildApp } from '../src/app.js';
import { Db } from '../src/db.js';

it('beskytter import, viser bare egne koblinger og avviser fremmede adresser før oppslag',async()=>{
  const db = new Db(':memory:');
  const {app} = await buildApp({
    config:{port:4747,host:'127.0.0.1',dataDir:':memory:',password:'test-pass',ytmusicSearch:false},
    db,lyrionFinn:false,cloud:{localUrls:[],schedule:()=>()=>undefined}
  });
  try {
    const url='/api/listeimport';
    for (const method of ['GET','POST'] as const) expect((await app.inject({method,url})).statusCode).toBe(401);
    const session=(await app.inject({method:'POST',url:'/api/auth/login',payload:{password:'test-pass'}})).json();
    const uid=session.user.id;
    const headers={authorization:'Bearer '+session.token};
    const own={local:'x:1',link:'https://www.youtube.com/playlist?list=PL1234567890',name:'Min'};
    db.setPlaylistOwner(own.local,uid);
    db.setSetting('listevalg.'+uid,JSON.stringify([own,{...own,local:'x:2',name:'Annen'}]));
    expect((await app.inject({url,headers})).json().links).toEqual([own]);
    expect((await app.inject({method:'POST',url,headers,payload:{link:'http://localhost/'}})).statusCode).toBe(400);
  } finally { await app.close(); }
});
