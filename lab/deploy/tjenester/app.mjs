// Egne nettapper med én felles innlogging og datakilde i Lab.
import { createServer, request } from 'node:http';
import { request as secureRequest } from 'node:https';
import { getRequestListener } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { installCacheBust } from '../../server/cache-bust.js';

const hop = ['connection','proxy-connection','keep-alive','te','trailer','transfer-encoding','upgrade','proxy-authorization','proxy-authenticate'];
function clean(headers) {
  const h = {...headers};
  for (const name of [...hop, ...(h.connection || '').toLowerCase().split(',')]) delete h[name.trim()];
  return h;
}

export function tjeneste(app, origin) {
  if (!['kalender','finans'].includes(app)) throw Error('Ukjent app');
  const base = new URL(origin);
  if (!['http:','https:'].includes(base.protocol) || base.origin !== origin) throw Error('Ugyldig Lab-adresse');
  const assets = new Hono();
  installCacheBust(assets);
  assets.use('/assets/*',serveStatic({root:'./public'}));
  assets.use('/assets/*',serveStatic({root:'./public',rewriteRequestPath:p=>p.slice(7)}));
  assets.get('/'+app+'/manifest.webmanifest',serveStatic({root:'./public'}));
  if (app === 'finans') assets.get('/finans/sw.js',serveStatic({root:'./public'}));
  const local = getRequestListener(assets.fetch);
  return createServer((req,res)=>{
    const path = req.url.split('?')[0];
    const finish = (code,body='')=>{res.writeHead(code,{'cache-control':'no-store'});res.end(body)};
    let decoded;
    try { decoded = decodeURIComponent(path); } catch { return finish(400); }
    if (/%(?:2f|5c)/i.test(path) || !path.startsWith('/') || /[\\%]|\/\/|(?:^|\/)\.{1,2}(?:\/|$)/.test(decoded)) return finish(400);
    if (path === '/healthz') return finish(200,app);
    if (path === '/' || path === '/'+app) {
      res.setHeader('Location','/'+app+'/'+req.url.slice(path.length));
      return finish(302);
    }
    if (path.startsWith('/assets/') || path==='/version.json' || path==='/'+app+'/manifest.webmanifest' ||
        (app==='finans' && path==='/finans/sw.js')) return local(req,res);
    // Lab eier sesjoner, personalisert HTML, tilgangskontroll, data og AI-jobber.
    const shared = /^\/(?:login|logout|app-auth|sw\.js|favicon\.ico|manifest\.webmanifest|vendor|api)(?:\/|$)/;
    if ((!shared.test(decoded) && !path.startsWith('/'+app+'/')) || /^\/api\/(admin|setup)(\/|$)/.test(decoded) && path!=='/api/setup/status') return finish(404);
    const headers = clean(req.headers);
    for (const k of Object.keys(headers)) if (/^(?:x-forwarded-|cf-|forwarded$|x-real-ip$)/.test(k)) delete headers[k];
    headers['cf-connecting-ip'] = req.socket.remoteAddress.replace(/^::ffff:/,'');
    headers.host = req.headers.host;
    const upstream = (base.protocol==='https:'?secureRequest:request)(base,{
      method:req.method,path:req.url,headers
    },r=>{
      res.writeHead(r.statusCode,clean(r.headers));
      r.on('error',()=>res.destroy());
      r.pipe(res);
    });
    upstream.on('error',()=>res.headersSent?res.destroy():finish(502,'Kan ikke nå Skjold Lab'));
    res.on('close',()=>upstream.destroy());
    req.pipe(upstream);
  });
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const app = process.env.SKJOLD_APP;
  tjeneste(app,process.env.LAB_ORIGIN).listen(3000,'0.0.0.0');
  if (app==='finans') {
    const { synk } = await import('../../server/cloud/finanspost.js');
    const { readFile } = await import('node:fs/promises');
    async function lesPost() {
      try {
        if (existsSync('/data/finanspost.json')) await synk(JSON.parse(await readFile('/data/finanspost.json','utf8')));
      } catch { console.error('Kunne ikke hente bilag. Kontroller Cloud og Bridge.'); }
      finally { setTimeout(lesPost,120000); }
    }
    void lesPost();
  }
}
