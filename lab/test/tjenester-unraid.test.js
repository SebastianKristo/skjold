import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {tjeneste} from '../deploy/tjenester/app.mjs';

async function start(t,server) {
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
  t.after(()=>server.close());
  return 'http://127.0.0.1:'+server.address().port;
}

for (const app of ['kalender','finans']) test(app+': egen app, delte API og innlogging',async t=>{
  const origin=await start(t,createServer((req,res)=>{
    if(req.url==='/'+app+'/'){
      res.writeHead(302,{location:'/login?next=/'+app+'/'});res.end();return;
    }
    res.end(JSON.stringify([req.url,req.headers['cf-connecting-ip'],req.headers.cookie]));
  }));
  const u=await start(t,tjeneste(app,origin));
  const get=p=>fetch(u+p,{redirect:'manual'});
  assert.equal((await get('/')).headers.get('location'),'/'+app+'/');
  assert.equal((await get('/'+app+'/')).headers.get('location'),'/login?next=/'+app+'/');
  assert.equal((await get('/'+(app==='finans'?'kalender':'finans')+'/')).status,404);
  assert.equal((await get('/api/admin/cloud')).status,404);
  assert.equal((await get('/healthz')).status,200);
  assert.equal((await (await get('/'+app+'/manifest.webmanifest')).json()).start_url.startsWith('/'+app+'/'),true);
  const url='/api/me/layout?tab=2';
  assert.deepEqual(await (await fetch(u+url,{headers:{cookie:'a=b','cf-connecting-ip':'192.0.2.5'}})).json(),[url,'127.0.0.1','a=b']);
});
