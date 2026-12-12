// Skjold Stack (tidl. Labdeck) backend — Skjold Lab: statiske filer, config-lagring, secrets og proxy. Ingen avhengigheter.
const http=require('http'),fs=require('fs'),path=require('path');
const PORT=+process.env.PORT||7575,DATA=process.env.DATA_DIR||'/app/data',PUB=path.join(__dirname,'public');
const SEC_KEY='labdeck-secrets',KV_FILE=path.join(DATA,'config.json'),SEC_FILE=path.join(DATA,'secrets.json');
fs.mkdirSync(DATA,{recursive:true});
const rd=(f,d)=>{try{return JSON.parse(fs.readFileSync(f,'utf8'))}catch(e){return d}};
const wr=(f,o)=>{fs.writeFileSync(f+'.tmp',JSON.stringify(o,null,2));fs.renameSync(f+'.tmp',f)};
let kv=rd(KV_FILE,{}),secrets=rd(SEC_FILE,{});
// Miljøvariabler (f.eks. fra Unraid-template) brukes som fallback, men kun for kjente secret-navn
const DEF=['PLEX_URL','PLEX_TOKEN','SONARR_URL','SONARR_KEY','RADARR_URL','RADARR_KEY','SPEEDTEST_URL','SPEEDTEST_TRACKER_API_TOKEN','CLOUDFLARE_API_TOKEN','CLOUDFLARE_ZONE_ID','IMMICH_URL','IMMICH_API_KEY','QBITTORRENT_IP','PROWLARR_URL','PROWLARR_API_URL','PROWLARR_KEY','PORTAINER_URL','PORTAINER_ENDPOINT_ID','PORTAINER_API_KEY','SONARR_API_URL','RADARR_API_URL','PROWLARR_COLLAPSE_AFTER','CLOUDFLARE_API_KEY','CLOUDFLARE_ACCOUNT_ID','CLOUDFLARE_TUNNEL_ID','ADGUARD_PASSWORD','DNS_URL','DNS_USER','DNS_PASSWORD','PIHOLE_URL','PIHOLE_PASSWORD','GLANCES_URL','PROXMOX_URL','PROXMOX_TOKEN','UNRAID_URL','UNRAID_API_KEY','DOCKER_HOST_IP','DOCKER_HOSTS','MINECRAFT_HOST','MINECRAFT_CONSOLE_URL','NRK_URL','NRK_TOKEN','BACKUP_URL','BACKUP_KEY'];
const known=n=>DEF.includes(n)||n in secrets;
const sec=n=>!known(n)?'':secrets[n]!=null&&secrets[n]!==''?secrets[n]:(process.env[n]||'');
const sub=s=>String(s).replace(/\$\{(\w+)\}/g,(_,n)=>sec(n));
// Pi-hole-adresser lagres ofte som http://ip/admin, men API-et ligger på /api
const target=u=>sub(u).replace(/\/admin\/+api\/(auth|stats|history)/,'/api/$1');
const masked=()=>{const o={};new Set([...DEF,...Object.keys(secrets)]).forEach(n=>o[n]=sec(n)?'${'+n+'}':'');return o};
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.json':'application/json','.webmanifest':'application/manifest+json','.woff2':'font/woff2','.txt':'text/plain; charset=utf-8'};
// Høyst 5 MB (oppsettet med alle fanene er langt mindre). Større forespørsler avbrytes.
const body=req=>new Promise((r,nei)=>{const c=[];let n=0;req.on('data',d=>{n+=d.length;if(n>5e6){req.destroy();return nei(new Error('For stor forespørsel'))}c.push(d)});req.on('end',()=>r(Buffer.concat(c)))});
const json=(res,code,o)=>{res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(o))};
// ── Skjold Cloud: automatisk kobling med SKJOLD_CLOUD_KEY (se cloud.js) ──────
// Hemmelighetene ligger i <data>/cloud.json og sendes aldri til nettleseren.
const {createCloud,createTunnel,createRoutes,cloudTile}=require('./cloud');
const cloudLog=m=>console.log('[Skjold Cloud] '+m);
// Reserve på hytta (reserve.js): STED er hjem eller hytta; på hytta kobler Stack seg aldri til Skjold Cloud på nytt.
const reserve=require('./reserve'),STED=reserve.stedFraMiljø(process.env),VAKT=reserve.vaktFraMiljø(process.env,'stack');
const cloud=createCloud({reserve:STED==='hytta',sted:STED,dataDir:DATA,version:process.env.STACK_VERSION||'',port:PORT,log:cloudLog,tunnel:createTunnel({log:cloudLog}),localHost:()=>sec('DOCKER_HOST_IP')});
const appvelger=require('./appvelger').lagAppvelger({her:'stack',kobling:()=>cloud.kobling()});
const cloudApi=createRoutes(cloud);
// Stack per bolig (bolig.js): /api/bolig/ping svarer mellomsiden i Skjold Cloud (https://hjem.skjold-lab.com/stack) når
// nettleseren er på et lokalt nett her. Andre Cloud-opphav: SKJOLD_CLOUD_URL og STACK_BOLIG_OPPHAV (kommaseparert).
const boligPing=require('./bolig').lagPing({bolig:()=>cloud.bolig(),
  opphav:()=>[cloud.status().cloudUrl,process.env.SKJOLD_CLOUD_URL||'',...String(process.env.STACK_BOLIG_OPPHAV||'').split(/[,\s]+/)].filter(Boolean)});
// «Logg inn med Skjold» for alt som kommer via Skjold-adressen (tunnelen). Hjemmenettet er åpent som før.
// På hjemmenettet virker innloggingen også, så andre kan få sine egne sider (brukere.js).
const VALG_FILE=path.join(DATA,'brukervalg.json');let brukervalg=rd(VALG_FILE,{});
const login=require('./skjold-login').createLogin({dataDir:DATA,cloud,log:cloudLog,krevLan:()=>!!brukervalg.krevLan});
// Flere brukere: hver Skjold-konto får sine egne sider, og faner kan deles (brukere.js). Eieren bruker config.json som før.
const brukere=require('./brukere').createBrukere({dataDir:DATA,eierKv:()=>kv,lagreEierKv:(k,v)=>{if(v===undefined)delete kv[k];else kv[k]=v;wr(KV_FILE,kv);warmIcons()},
  eier:()=>cloud.eier(),standardValg:require('./brukere').lesStandardValg(fs.readFileSync(path.join(PUB,'index.html'),'utf8'))});
// Hvem spør? Innlogget med Skjold, ellers eieren (hjemmenettet uten innlogging, eller Stack uten Skjold Cloud).
const hvem=req=>brukere.hvem(login.session(req),!login.viaTunnel(req)&&!(brukervalg.krevLan&&cloud.oidc()))||brukere.hvem(null,true);
const {fraAnnenSide}=require('./kryss');
// ── Forhåndslasting ──────────────────────────────────────────────────────────
// Alle GET-kall via proxyen og alle status-pinger huskes (uten secrets, med ${NAVN})
// og hentes på nytt i bakgrunnen. Nettleseren får alltid siste svar umiddelbart.
const WARM_FILE=path.join(DATA,'warm.json');
const TTL=+process.env.CACHE_TTL||30000;          // svar eldre enn dette fornyes i bakgrunnen
const PING_TTL=+process.env.PING_TTL||60000;
const IDLE=24*3600e3;                              // slutt å varme det som ikke er brukt på et døgn
const cache=new Map(),pings=new Map(),inflight=new Map();
function fillHeaders(hd){const o={};for(const k in hd){let v=String(hd[k]);
  // Basic auth bygget i nettleseren inneholder base64 av ${NAVN} – dekod, bytt inn secrets og kod på nytt
  const m=/^Basic\s+(.+)$/i.exec(v);if(m){const raw=Buffer.from(m[1],'base64').toString();if(raw.includes('${'))v='Basic '+Buffer.from(sub(raw)).toString('base64')}
  o[k]=sub(v)}return o}
// manuell: følg ikke omdirigeringer (for andre enn eieren, så en adresse utenfor ikke kan sende proxyen inn på hjemmenettet).
// offentlig: bare offentlige adresser, sjekket ved selve tilkoblingen (DNS-rebinding, trygg-tilkobling.js).
const {offentligFetch,offentligOppslag,privatIp}=require('./trygg-tilkobling');
async function upstream(u,hd,manuell,offentlig){
  const r=await (offentlig?offentligFetch:fetch)(new URL(target(u)).href,{headers:fillHeaders(hd),signal:AbortSignal.timeout(15000),redirect:manuell?'manual':'follow'});
  return{t:Date.now(),status:r.status,type:r.headers.get('content-type')||'application/octet-stream',buf:Buffer.from(await r.arrayBuffer())}}
function refresh(key,e){if(inflight.has(key))return inflight.get(key);
  const p=upstream(e.u,e.hd,e.manuell,e.offentlig).then(v=>{if(v.status<400||!e.v)e.v=v;else e.v.t=Date.now();return e.v})
    .catch(err=>{if(!e.v)throw err;e.v.t=Date.now();return e.v}).finally(()=>inflight.delete(key));
  inflight.set(key,p);return p}
async function proxy(req,res,u,{manuell=false,offentlig=false}={}){
  try{new URL(sub(u))}catch(e){return json(res,400,{error:'Ugyldig URL'})}
  let hd={};try{hd=JSON.parse(req.headers['x-proxy-headers']||'{}')}catch(e){}
  if(req.method!=='GET'){ // POST o.l. (Pi-hole login) går rett gjennom
    const h=fillHeaders(hd),b=sub((req._body||await body(req)).toString());
    if(!Object.keys(h).some(k=>k.toLowerCase()==='content-type')&&req.headers['content-type'])h['Content-Type']=req.headers['content-type'];
    try{const r=await (offentlig?offentligFetch:fetch)(new URL(target(u)).href,{method:req.method,headers:h,body:b,signal:AbortSignal.timeout(15000),redirect:manuell?'manual':'follow'});
      res.writeHead(r.status,{'Content-Type':r.headers.get('content-type')||'application/json'});return res.end(Buffer.from(await r.arrayBuffer()))}
    catch(e){return json(res,502,{error:String(e.cause&&e.cause.message||e.message)})}}
  const key=u+'\n'+JSON.stringify(hd)+(manuell?'\nm':'')+(offentlig?'\no':'');
  let e=cache.get(key);if(!e){e={u,hd,manuell,offentlig,v:null,used:0};cache.set(key,e);saveWarm()}
  e.used=Date.now();
  try{
    if(!e.v)await refresh(key,e);else if(Date.now()-e.v.t>TTL)refresh(key,e).catch(()=>{});
    const v=e.v;res.writeHead(v.status,{'Content-Type':v.type,'Cache-Control':'no-store'});res.end(v.buf);
  }catch(err){cache.delete(key);json(res,502,{error:String(err.cause&&err.cause.message||err.message)})}
  if(cache.size>600){const old=[...cache.entries()].sort((a,b)=>a[1].used-b[1].used)[0];cache.delete(old[0])}
}
async function doPing(u){const t0=Date.now();
  try{const r=await fetch(new URL(sub(/^https?:\/\//.test(u)?u:'http://'+u)),{method:'GET',signal:AbortSignal.timeout(6000),redirect:'manual'});r.body&&r.body.cancel().catch(()=>{});
    return{ok:r.status<500,status:r.status,ms:Date.now()-t0,t:Date.now()}}
  catch(e){return{ok:false,error:e.name==='TimeoutError'?'timeout':'down',t:Date.now()}}}
async function ping(res,u){
  let e=pings.get(u);if(!e){e={v:null,used:0,p:null};pings.set(u,e);saveWarm()}
  e.used=Date.now();
  const run=()=>e.p||(e.p=doPing(u).then(v=>(e.v=v)).finally(()=>{e.p=null}));
  if(!e.v)await run();else if(Date.now()-e.v.t>PING_TTL)run();
  json(res,200,e.v)}
// Husk hva som brukes, så cachen kan varmes opp igjen etter omstart
let warmT=null;
function saveWarm(){clearTimeout(warmT);warmT=setTimeout(()=>{try{wr(WARM_FILE,{proxy:[...cache.values()].filter(e=>/json|text/.test(e.v?.type||'json')).map(e=>({u:e.u,hd:e.hd,...(e.manuell?{manuell:true}:{}),...(e.offentlig?{offentlig:true}:{})})),ping:[...pings.keys()]})}catch(e){}},2000)}
function warmTick(){const now=Date.now();
  for(const[k,e]of cache){if(now-e.used>IDLE){cache.delete(k);continue}if(!e.v||(now-e.v.t>TTL&&/json|text/.test(e.v.type)))refresh(k,e).catch(()=>{})}
  for(const[u,e]of pings){if(now-e.used>IDLE){pings.delete(u);continue}if(!e.v||now-e.v.t>PING_TTL)e.p||(e.p=doPing(u).then(v=>(e.v=v)).finally(()=>{e.p=null}))}}
{const w=rd(WARM_FILE,{proxy:[],ping:[]}),now=Date.now();
  (w.proxy||[]).forEach(x=>cache.set(x.u+'\n'+JSON.stringify(x.hd)+(x.manuell?'\nm':'')+(x.offentlig?'\no':''),{u:x.u,hd:x.hd,manuell:!!x.manuell,offentlig:!!x.offentlig,v:null,used:now}));
  (w.ping||[]).forEach(u=>pings.set(u,{v:null,used:now,p:null}));
  setTimeout(warmTick,500);setInterval(warmTick,10000)}

// Er verten på hjemmenettet (eller maskinen selv)? IP-adresser sjekkes direkte, navn slås opp (alle adressene).
// Ukjente navn regnes som private, så et navn som bare finnes i det lokale DNS-et ikke slipper gjennom.
// Dette gir en tydelig feilmelding. Selve vernet er ved tilkoblingen (offentligFetch/offentligOppslag).
async function privatVert(h){h=String(h||'').replace(/^\[|\]$/g,'');if(require('net').isIP(h))return privatIp(h);
  try{const l=await require('dns').promises.lookup(h,{all:true});return!l.length||l.some(x=>privatIp(x.address))}catch(e){return true}}
// Minecraft Java Server List Ping (protokoll -1), med SRV-oppslag og 30 s cache
const net=require('net'),dns=require('dns').promises;
const varint=n=>{const b=[];do{let x=n&0x7f;n>>>=7;if(n)x|=0x80;b.push(x)}while(n);return Buffer.from(b)};
const pkt=(id,...parts)=>{const body=Buffer.concat([varint(id),...parts]);return Buffer.concat([varint(body.length),body])};
const mcStr=s=>{const b=Buffer.from(s,'utf8');return Buffer.concat([varint(b.length),b])};
function readVarint(buf,o){let n=0,shift=0,b;do{if(o>=buf.length)return null;b=buf[o++];n|=(b&0x7f)<<shift;shift+=7}while(b&0x80);return[n,o]}
function slp(host,port,offentlig){return new Promise((resolve,reject)=>{
  const sock=net.createConnection({host,port,...(offentlig?{lookup:offentligOppslag}:{})});let buf=Buffer.alloc(0);const done=(e,v)=>{sock.destroy();e?reject(e):resolve(v)};
  sock.setTimeout(5000,()=>done(new Error('timeout')));sock.on('error',done);
  sock.on('connect',()=>{const p=Buffer.alloc(2);p.writeUInt16BE(port);sock.write(pkt(0,Buffer.from([0xff,0xff,0xff,0xff,0x0f]),mcStr(host),p,varint(1)));sock.write(pkt(0))});
  sock.on('data',d=>{buf=Buffer.concat([buf,d]);const a=readVarint(buf,0);if(!a)return;const[len,o]=a;if(buf.length<o+len)return;
    const b=readVarint(buf,o),c=readVarint(buf,b[1]);const json=buf.slice(c[1],c[1]+c[0]).toString('utf8');try{done(null,JSON.parse(json))}catch(e){done(e)}});
})}
const flat=c=>typeof c==='string'?c:c?(c.text||'')+(c.extra||[]).map(flat).join(''):'';
const mcCache=new Map();
async function minecraft(res,raw,{offentlig=false}={}){
  raw=sub(raw||'${MINECRAFT_HOST}').replace(/^\w+:\/\//,'').replace(/\/.*$/,'');
  if(!raw)return json(res,400,{error:'MINECRAFT_HOST mangler'});
  const nøkkel=raw+(offentlig?'\no':''),hit=mcCache.get(nøkkel);if(hit){json(res,200,hit.v);if(Date.now()-hit.t<30000||hit.busy)return;hit.busy=true;res={writeHead(){},end(){}}}
  let[host,p]=raw.split(':'),port=+p||25565,v;
  if(!p){try{const r=await dns.resolveSrv('_minecraft._tcp.'+host);if(r[0]){host=r[0].name;port=r[0].port}}catch(e){}}
  try{const s=await slp(host,port,offentlig);
    v={host:raw,online:true,now:s.players?.online||0,max:s.players?.max||0,version:s.version?.name||'—',motd:flat(s.description).replace(/§./g,'').replace(/\n/g,' · ').trim(),icon:s.favicon||'',list:(s.players?.sample||[]).map(x=>x.name)}}
  catch(e){v={host:raw,online:false,now:0,max:0,version:'—',motd:'',icon:'',list:[]}}
  mcCache.set(nøkkel,{t:Date.now(),v});json(res,200,v);
}
// Statiske filer: gzip + cache i minnet. index.html får oppsettet bakt inn, så siden slipper et ekstra kall.
const zlib=require('zlib'),staticCache=new Map();
function loadStatic(f){const st=fs.statSync(f),c=staticCache.get(f);if(c&&c.m===st.mtimeMs)return c;
  const buf=fs.readFileSync(f),v={m:st.mtimeMs,buf,gz:/\.(html|js|css|svg|json|txt)$/.test(f)?zlib.gzipSync(buf):null};staticCache.set(f,v);return v}
function serveStatic(req,res,f,u){
  const ext=path.extname(f),type=MIME[ext]||'application/octet-stream',gz=/gzip/.test(req.headers['accept-encoding']||'');
  if(f===path.join(PUB,'index.html')){
    const kvj=JSON.stringify(brukere.kvFor(u||hvem(req),masked)).replace(/</g,'\\u003c');
    const pre=iconUrls().filter(u=>{const v=imgGet(u);return v&&!v.miss}).slice(0,120).map(u=>'<link rel="preload" as="image" href="/api/img?url='+encodeURIComponent(u).replace(/'/g,'%27')+'">').join('');
    const html=loadStatic(f).buf.toString().replace('<script src="./shim.js">',pre+'<script>window.__LABDECK_KV__='+kvj+'</script>\n<script src="./shim.js">');
    const out=gz?zlib.gzipSync(html):Buffer.from(html);
    // Ingen innramming fra andre sider (klikkapring mot dashbordet med hemmelighetene).
    res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store','X-Frame-Options':'SAMEORIGIN',...(gz?{'Content-Encoding':'gzip'}:{}),'Vary':'Accept-Encoding'});return res.end(out)}
  const v=loadStatic(f),long=/\/(vendor|fonts)\//.test(f);
  res.writeHead(200,{'Content-Type':type,'Cache-Control':long?'public, max-age=31536000, immutable':'no-cache',...(gz&&v.gz?{'Content-Encoding':'gzip'}:{}),'Vary':'Accept-Encoding'});
  res.end(gz&&v.gz?v.gz:v.buf)}
// Bildecache for ikoner (CDN) – lagres på disk i <data>/img-cache og holdes i minnet.
// Ikoner lastes ned så snart de legges inn i oppsettet, så dashbordet aldri venter på nettet.
const crypto=require('crypto'),IMG_DIR=path.join(DATA,'img-cache');fs.mkdirSync(IMG_DIR,{recursive:true});
const IMG_OK=/^https:\/\/(cdn\.jsdelivr\.net|raw\.githubusercontent\.com|avatars\.githubusercontent\.com|mc-heads\.net|developers\.cloudflare\.com)\//;
const IMG_AGE=7*864e5,MISS_AGE=864e5,imgBusy=new Map(),imgMem=new Map();
const imgHash=u=>crypto.createHash('sha1').update(u).digest('hex');
// Leses fra minnet, ellers disk. {buf,type,t} eller {miss:true,t}
function imgGet(u){const h=imgHash(u);if(imgMem.has(h))return imgMem.get(h);const f=path.join(IMG_DIR,h);
  try{if(fs.existsSync(f+'.miss')){const v={miss:true,t:fs.statSync(f+'.miss').mtimeMs};imgMem.set(h,v);return v}
    if(fs.existsSync(f)){const v={buf:fs.readFileSync(f),type:fs.readFileSync(f+'.type','utf8'),t:fs.statSync(f).mtimeMs};imgMem.set(h,v);return v}}catch(e){}
  return null}
// Alternativer når en adresse ikke finnes: svg→png (og omvendt) og samme navn i selfhst/icons.
function imgAlts(u){const out=[u],m=/^(https:\/\/cdn\.jsdelivr\.net\/gh\/)(homarr-labs\/dashboard-icons|selfhst\/icons)\/(svg|png|webp)\/([^/?#]+)\.(svg|png|webp)$/.exec(u);
  if(!m)return out;const[,cdn,repo,,name]=m,other=repo==='selfhst/icons'?'homarr-labs/dashboard-icons':'selfhst/icons';
  for(const r of[repo,other])for(const ext of['svg','png'])out.push(`${cdn}${r}/${ext}/${name}.${ext}`);
  return[...new Set(out)]}
function fetchImg(u){const h=imgHash(u);if(imgBusy.has(h))return imgBusy.get(h);
  const f=path.join(IMG_DIR,h);
  const p=(async()=>{let last=404;
    for(const alt of imgAlts(u)){let r;try{r=await fetch(alt,{signal:AbortSignal.timeout(10000)})}catch(e){last=502;break}
      if(r.status===404||r.status===403){last=r.status;continue}
      if(!r.ok){last=r.status;break}
      const buf=Buffer.from(await r.arrayBuffer()),type=r.headers.get('content-type')||'image/png';
      fs.writeFileSync(f+'.tmp',buf);fs.renameSync(f+'.tmp',f);fs.writeFileSync(f+'.type',type);try{fs.unlinkSync(f+'.miss')}catch(e){}
      const v={buf,type,t:Date.now()};imgMem.set(h,v);return v}
    if(last===404||last===403){fs.writeFileSync(f+'.miss','');const v={miss:true,t:Date.now()};imgMem.set(h,v);return v}
    const e=new Error('HTTP '+last);e.status=last;throw e})().finally(()=>imgBusy.delete(h));
  imgBusy.set(h,p);return p}
function sendImg(res,v){if(v.miss){res.writeHead(404,{'Cache-Control':'public, max-age=3600'});return res.end()}
  // Ikonene kommer fra adresser alle kan legge filer på (jsDelivr, GitHub). En SVG med skript åpnet rett i nettleseren
  // skal ikke kjøre her (samme opprinnelse som proxyen med hemmelighetene): ingen skript, sandkasse.
  res.writeHead(200,{'Content-Type':v.type,'Content-Length':v.buf.length,'Cache-Control':'public, max-age=2592000, stale-while-revalidate=604800',
    'Content-Security-Policy':"default-src 'none'; img-src data:; style-src 'unsafe-inline'; sandbox"});res.end(v.buf)}
async function image(res,u){
  if(!IMG_OK.test(u))return res.writeHead(400).end();
  const v=imgGet(u);
  if(v){sendImg(res,v);if(Date.now()-v.t>(v.miss?MISS_AGE:IMG_AGE))fetchImg(u).catch(()=>{});return}
  try{sendImg(res,await fetchImg(u))}
  catch(e){res.writeHead(e.status||502,{'Cache-Control':'no-store'});res.end()}
}
// Alle ikon-adresser i oppsettet (fliser, widgets osv.)
const iconUrls=()=>[...new Set((JSON.stringify(kv).match(/https:\/\/[^"'\s\\)]+/g)||[]).filter(u=>IMG_OK.test(u)&&/\.(svg|png|webp|jpe?g|gif|ico)(\?|$)|avatars\.githubusercontent\.com/.test(u)))];
// Last ned ikoner som mangler (ved oppstart og når oppsettet lagres)
let iconT=null;
function warmIcons(){clearTimeout(iconT);iconT=setTimeout(async()=>{for(const u of iconUrls()){const v=imgGet(u);if(!v||Date.now()-v.t>(v.miss?MISS_AGE:IMG_AGE))await fetchImg(u).catch(()=>{})}},1500)}
warmIcons();
// ── Oppdagelse: CT-er og VM-er fra Proxmox, containere fra Portainer ─────────
// GET /api/discover gir en liste med {key,name,url,icon,source,where,note}. Bare lesing.
// Proxmox-token trenger kun rollen PVEAuditor. Selvsignerte sertifikater godtas (LAN).
const https=require('https');
function getJSON(u,headers={},ms=8000){return new Promise((resolve,reject)=>{let url;try{url=new URL(u)}catch(e){return reject(e)}
  const mod=url.protocol==='https:'?https:http;
  const rq=mod.request(url,{headers,rejectUnauthorized:false,timeout:ms},r=>{const c=[];r.on('data',d=>c.push(d));r.on('end',()=>{
    if(r.statusCode>=400)return reject(new Error('HTTP '+r.statusCode));try{resolve(JSON.parse(Buffer.concat(c).toString()))}catch(e){reject(e)}})});
  rq.on('timeout',()=>rq.destroy(new Error('timeout')));rq.on('error',reject);rq.end()})}
function postJSON(u,body,headers={},ms=8000){return new Promise((resolve,reject)=>{let url;try{url=new URL(u)}catch(e){return reject(e)}
  const mod=url.protocol==='https:'?https:http,data=JSON.stringify(body);
  const rq=mod.request(url,{method:'POST',headers:{'Content-Type':'application/json','Content-Length':Buffer.byteLength(data),...headers},rejectUnauthorized:false,timeout:ms},r=>{const c=[];r.on('data',d=>c.push(d));r.on('end',()=>{
    if(r.statusCode>=400)return reject(new Error('HTTP '+r.statusCode));try{resolve(JSON.parse(Buffer.concat(c).toString()))}catch(e){reject(e)}})});
  rq.on('timeout',()=>rq.destroy(new Error('timeout')));rq.on('error',reject);rq.end(data)})}
const DOCKER_SOCK=process.env.DOCKER_SOCK||'/var/run/docker.sock';
function sockJSON(p,ms=5000){return new Promise((resolve,reject)=>{const rq=http.request({socketPath:DOCKER_SOCK,path:p,timeout:ms},r=>{const c=[];r.on('data',d=>c.push(d));r.on('end',()=>{
    if(r.statusCode>=400)return reject(new Error('HTTP '+r.statusCode));try{resolve(JSON.parse(Buffer.concat(c).toString()))}catch(e){reject(e)}})});
  rq.on('timeout',()=>rq.destroy(new Error('timeout')));rq.on('error',reject);rq.end()})}
const portOpen=(host,port,ms=700)=>new Promise(r=>{const s=net.createConnection({host,port});const d=v=>{s.destroy();r(v)};s.setTimeout(ms,()=>d(false));s.on('connect',()=>d(true));s.on('error',()=>d(false))});
const norm=s=>String(s||'').toLowerCase().replace(/[^a-z0-9]/g,'');
// Kjente tjenester: navn, porter (første som svarer brukes), sti, ikon. hide = ingen web-side.
const S=(name,ports,o={})=>({name,ports,...o});
const KNOWN={
  homeassistant:S('Home Assistant',[8123],{icon:'home-assistant'}),haos:S('Home Assistant',[8123],{icon:'home-assistant'}),hass:S('Home Assistant',[8123],{icon:'home-assistant'}),
  adguard:S('AdGuard Home',[80,3000],{icon:'adguard-home'}),adguardhome:S('AdGuard Home',[80,3000],{icon:'adguard-home'}),
  pihole:S('Pi-hole',[80],{path:'/admin',icon:'pi-hole'}),homebridge:S('Homebridge',[8581]),
  jellyfin:S('Jellyfin',[8096]),emby:S('Emby',[8096]),plex:S('Plex',[32400],{path:'/web'}),plexmediaserver:S('Plex',[32400],{path:'/web',icon:'plex'}),
  portainer:S('Portainer',[9443,9000]),portainerce:S('Portainer',[9443,9000],{icon:'portainer'}),
  ollama:S('Ollama',[11434]),openwebui:S('Open WebUI',[8080,3000],{icon:'open-webui'}),
  frigate:S('Frigate',[8971,5000]),proxmoxbackupserver:S('Proxmox Backup',[8007],{icon:'proxmox'}),pbs:S('Proxmox Backup',[8007],{icon:'proxmox'}),
  sonarr:S('Sonarr',[8989]),radarr:S('Radarr',[7878]),prowlarr:S('Prowlarr',[9696]),lidarr:S('Lidarr',[8686]),readarr:S('Readarr',[8787]),bazarr:S('Bazarr',[6767]),
  qbittorrent:S('qBittorrent',[8080]),qbittorrentnox:S('qBittorrent',[8080],{icon:'qbittorrent'}),sabnzbd:S('SABnzbd',[8080]),nzbget:S('NZBGet',[6789]),
  transmission:S('Transmission',[9091]),deluge:S('Deluge',[8112]),overseerr:S('Overseerr',[5055]),jellyseerr:S('Jellyseerr',[5055]),tautulli:S('Tautulli',[8181]),
  flaresolverr:S('FlareSolverr',[8191],{hide:true}),
  uptimekuma:S('Uptime Kuma',[3001],{icon:'uptime-kuma'}),nginxproxymanager:S('Nginx Proxy Manager',[81],{icon:'nginx-proxy-manager'}),npm:S('Nginx Proxy Manager',[81],{icon:'nginx-proxy-manager'}),
  grafana:S('Grafana',[3000]),prometheus:S('Prometheus',[9090]),influxdb:S('InfluxDB',[8086]),nodered:S('Node-RED',[1880],{icon:'node-red'}),
  zigbee2mqtt:S('Zigbee2MQTT',[8080]),esphome:S('ESPHome',[6052]),unifi:S('UniFi',[8443]),immich:S('Immich',[2283]),immichserver:S('Immich',[2283],{icon:'immich'}),
  nextcloud:S('Nextcloud',[443,80]),vaultwarden:S('Vaultwarden',[80]),paperless:S('Paperless',[8000],{icon:'paperless-ngx'}),paperlessngx:S('Paperless',[8000],{icon:'paperless-ngx'}),
  syncthing:S('Syncthing',[8384]),homarr:S('Homarr',[7575]),homepage:S('Homepage',[3000]),dashy:S('Dashy',[4000]),skjoldstack:S('Skjold Stack',[8080],{icon:'/icons/skjold-stack.svg'}),labdeck:S('Skjold Stack',[80,7575],{icon:'/icons/skjold-stack.svg'}),
  glances:S('Glances',[61208]),speedtesttracker:S('Speedtest Tracker',[80,8080],{icon:'speedtest-tracker'}),musicassistant:S('Music Assistant',[8095],{icon:'music-assistant'}),
  lyrion:S('Lyrion',[9000],{icon:'lyrion-music-server'}),lms:S('Lyrion',[9000],{icon:'lyrion-music-server'}),scrypted:S('Scrypted',[10443]),go2rtc:S('go2rtc',[1984]),
  silo:S('Silo',[80,3000,8080]),navidrome:S('Navidrome',[4533]),skjoldbackup:S('Skjold Backup',[8090],{icon:'/icons/skjold-backup.svg'}),hyttebackup:S('Skjold Backup',[8090],{icon:'/icons/skjold-backup.svg'}),hytte:S('Skjold Backup',[8090],{icon:'/icons/skjold-backup.svg'}),backup:S('Skjold Backup',[8090],{icon:'/icons/skjold-backup.svg'}),backupgui:S('Skjold Backup',[8090],{icon:'/icons/skjold-backup.svg'}),subwave:S('SUB/WAVE',[3000,8080],{icon:'/icons/subwave.png'}),subway:S('SUB/WAVE',[3000,8080],{icon:'/icons/subwave.png'}),'nrk-dl':S('NRK-opptak',[8020],{icon:'/icons/nrk-opptak.svg'}),nrkdl:S('NRK-opptak',[8020],{icon:'/icons/nrk-opptak.svg'}),nrk:S('NRK-opptak',[8020],{icon:'/icons/nrk-opptak.svg'}),nrknedlaster:S('NRK-opptak',[8020],{icon:'/icons/nrk-opptak.svg'}),nrkopptak:S('NRK-opptak',[8020],{icon:'/icons/nrk-opptak.svg'}),skjoldlab:S('Skjoldlab',[3000,80],{icon:'/icons/skjold-lab.svg'}),homelabos:S('Skjoldlab',[3000,80],{icon:'/icons/skjold-lab.svg'}),skjoldcloud:S('Skjold Cloud',[443],{icon:'/icons/skjold-cloud.svg'}),dispatcharr:S('Dispatcharr',[9191]),minio:S('MinIO',[9001]),n8n:S('n8n',[5678]),
  // Uten web-side: skjules (Skjold Nattkopi og de gamle navnene på den: skjold-backup-bilder/-drive/-dokumenter)
  skjoldnattkopi:S('',[],{hide:true}),skjoldbackupbilder:S('',[],{hide:true}),skjoldbackupdrive:S('',[],{hide:true}),skjoldbackupdokumenter:S('',[],{hide:true}),
  postgres:S('',[],{hide:true}),postgresql:S('',[],{hide:true}),mariadb:S('',[],{hide:true}),mysql:S('',[],{hide:true}),redis:S('',[],{hide:true}),valkey:S('',[],{hide:true}),
  mongo:S('',[],{hide:true}),mongodb:S('',[],{hide:true}),watchtower:S('',[],{hide:true}),gluetun:S('',[],{hide:true}),portaineragent:S('',[],{hide:true}),agent:S('',[],{hide:true}),
  mosquitto:S('',[],{hide:true}),mqtt:S('',[],{hide:true}),tailscale:S('',[],{hide:true}),cloudflared:S('',[],{hide:true}),wireguard:S('',[],{hide:true}),
  whisper:S('',[],{hide:true}),piper:S('',[],{hide:true}),openwakeword:S('',[],{hide:true}),wyomingwhisper:S('',[],{hide:true}),wyomingpiper:S('',[],{hide:true}),
};
const HTTPS_PORTS=new Set([443,8443,9443,8006,8007,8971,10443]);
const PROBE=[80,443,8080,3000,8000,5000,9000,9443,8443,8096,8123,8081,5055,8888,8090];
// Kjenn igjen tjenester som melder hvem de er på /api/health (Skjold Backup, tidligere Hytte Backup: {app:'hytte'})
async function fingerprint(url){try{const r=await fetch(url.replace(/\/$/,'')+'/api/health',{signal:AbortSignal.timeout(1500)});const j=await r.json();if(j&&j.app==='hytte')return{name:'Skjold Backup',icon:'/icons/skjold-backup.svg'}}catch(e){}
  try{const r=await fetch(url.replace(/\/$/,'')+'/api/helse',{signal:AbortSignal.timeout(1500)});const j=await r.json();if(j&&j.app==='nrk-dl')return{name:'NRK-opptak',icon:'/icons/nrk-opptak.svg'}}catch(e){}return null}
const lookup=(...names)=>{for(const n of names){const k=norm(n);if(KNOWN[k])return[k,KNOWN[k]]}
  for(const n of names){const k=norm(n);for(const key in KNOWN)if(key.length>3&&k.startsWith(key))return[key,KNOWN[key]]}return[null,null]};
const pretty=s=>String(s).replace(/[-_.]+/g,' ').replace(/\b\w/g,c=>c.toUpperCase());
const mkUrl=(host,port,path='')=>(HTTPS_PORTS.has(port)?'https://':'http://')+host+((port===80&&!HTTPS_PORTS.has(port))||port===443?'':':'+port)+path;
// Ikoner: slå opp i homarr-labs/dashboard-icons sin indeks (caches et døgn), ellers gjett svg.
let iconIdx={t:0,svg:new Set(),png:new Set()};
async function iconIndex(){if(Date.now()-iconIdx.t<864e5)return iconIdx;
  try{const j=await getJSON('https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/tree.json',{},8000);
    iconIdx={t:Date.now(),svg:new Set((j.svg||[]).map(f=>f.replace(/\.svg$/,''))),png:new Set((j.png||[]).map(f=>f.replace(/\.png$/,'')))}}
  catch(e){iconIdx.t=Date.now()-864e5+3600e3}return iconIdx}
// «silo-media-server» → silo, «nrk-downloader» → nrk, «linuxserver/sonarr» → sonarr
function nameVariants(n){n=String(n||'').toLowerCase().replace(/^.*\//,'');const t=n.split(/[^a-z0-9]+/).filter(Boolean);const strip=t.filter(x=>!/^(server|media|app|web|ui|docker|ce|ee|official|lts|latest|backend|frontend|nedlaster|downloader|dl|svc|service)$/.test(x));
  return[...new Set([strip.join('-'),strip.join(''),strip[0],t[0],t.slice(0,2).join('-')].filter(x=>x&&x.length>1))]}
// Henter ikonet tjenesten selv oppgir (<link rel=icon> / apple-touch-icon / favicon.ico)
const favCache=new Map();
async function favicon(u){if(favCache.has(u))return favCache.get(u);let out='';
  try{const r=await fetch(u,{signal:AbortSignal.timeout(2500),redirect:'follow'});const html=(await r.text()).slice(0,200000),base=r.url||u;
    const links=[...html.matchAll(/<link\b[^>]*>/gi)].map(m=>m[0]).filter(l=>/rel=["']?[^"'>]*(icon|apple-touch-icon)/i.test(l));
    const score=l=>(/apple-touch-icon/i.test(l)?3:0)+(/\.svg/i.test(l)?2:0)+(/(192|180|152|512)/.test(l)?1:0);
    links.sort((a,b)=>score(b)-score(a));
    for(const l of links){const h=(/href=["']?([^"' >]+)/i.exec(l)||[])[1];if(h&&!h.startsWith('data:')){out=new URL(h,base).href;break}}
    if(!out){const f=new URL('/favicon.ico',base).href,fr=await fetch(f,{signal:AbortSignal.timeout(2000)});if(fr.ok&&/image|icon|octet/i.test(fr.headers.get('content-type')||''))out=f}
  }catch(e){}
  favCache.set(u,out);return out}
function iconFor(idx,...cands){const base='https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/';
  const local=cands.find(c=>typeof c==='string'&&(c.startsWith('/')||/^https?:/.test(c)));if(local)return local;
  const list=cands.filter(Boolean).flatMap(c=>{const k=String(c).toLowerCase();return[k,k.replace(/[^a-z0-9]+/g,'-'),norm(k)]});
  if(idx.svg.size){for(const c of list){if(idx.svg.has(c))return base+'svg/'+c+'.svg';if(idx.png.has(c))return base+'png/'+c+'.png'}return ''}
  return list[0]?base+'svg/'+list[1]+'.svg':''}
async function pickPort(host,known,extra=[]){if(!host)return null;const cand=[...new Set([...(known?known.ports:[]),...extra,...(known&&known.ports.length?[]:PROBE)])];
  const res=await Promise.all(cand.map(p=>portOpen(host,p)));const i=res.indexOf(true);return i<0?null:cand[i]}
function tagPort(tags){const m=/(?:^|;)(?:port|web|https)-(\d+)(?:;|$)/.exec(tags||'');return m?{port:+m[1],https:/(?:^|;)https-/.test(tags)}:null}
async function discoverProxmox(idx){
  const base=sec('PROXMOX_URL').replace(/\/$/,''),tok=sec('PROXMOX_TOKEN');if(!base||!tok)return{items:[],error:null,skipped:true};
  const H={Authorization:'PVEAPIToken='+tok},pveHost=new URL(base).hostname;
  const list=(await getJSON(base+'/api2/json/cluster/resources?type=vm',H)).data||[];
  const items=await Promise.all(list.filter(v=>!v.template).map(async v=>{
    const kind=v.type==='lxc'?'CT':'VM',key='pve:'+v.vmid,where=kind+' '+v.vmid+(v.node?' · '+v.node:'');
    if((v.tags||'').split(/[;,]/).includes('nodash'))return null;
    const[,known]=lookup(v.name,...(v.tags||'').split(/[;,]/));if(known&&known.hide)return null;
    const name=known&&known.name||pretty(v.name||kind+' '+v.vmid);
    if(v.status!=='running')return{key,name,url:'',icon:iconFor(idx,known&&known.icon,v.name,...nameVariants(v.name)),source:'proxmox',where,note:'stoppet'};
    let ip='';
    try{if(v.type==='lxc'){const j=await getJSON(`${base}/api2/json/nodes/${v.node}/lxc/${v.vmid}/interfaces`,H);
        const a=(j.data||[]).filter(i=>i.name!=='lo').map(i=>(i.inet||'').split('/')[0]).find(x=>x&&x!=='127.0.0.1');ip=a||''}
      else{const j=await getJSON(`${base}/api2/json/nodes/${v.node}/qemu/${v.vmid}/agent/network-get-interfaces`,H);
        for(const i of (j.data&&j.data.result)||[]){if(i.name==='lo')continue;const a=(i['ip-addresses']||[]).find(x=>x['ip-address-type']==='ipv4'&&!x['ip-address'].startsWith('127.')&&!x['ip-address'].startsWith('172.17.'));if(a){ip=a['ip-address'];break}}}}
    catch(e){}
    if(!ip)return{key,name,url:'',icon:iconFor(idx,known&&known.icon,v.name,...nameVariants(v.name)),source:'proxmox',where,note:kind==='VM'?'fant ikke IP (installer qemu-guest-agent)':'fant ikke IP'};
    const tp=tagPort(v.tags);let port=tp?tp.port:await pickPort(ip,known);
    if(!port)return{key,name,url:'',icon:iconFor(idx,known&&known.icon,v.name,...nameVariants(v.name)),source:'proxmox',where:where+' · '+ip,note:'ingen web-port funnet (legg til tag port-XXXX)'};
    const url=tp&&tp.https?'https://'+ip+':'+port:mkUrl(ip,port,known&&known.path||'');
    const fp=(!known||port===8090||port===8020)&&await fingerprint(url);if(fp)return{key,name:fp.name,url,icon:fp.icon,source:'proxmox',where:where+' · '+ip};
    return{key,name,url,icon:iconFor(idx,known&&known.icon,v.name,...nameVariants(v.name)),source:'proxmox',where:where+' · '+ip}}));
  // Selve Proxmox-noden(e)
  const nodes=[...new Set(list.map(v=>v.node))];
  if(!nodes.length)nodes.push('pve');
  const self=nodes.map(n=>({key:'pve-node:'+n,name:'Proxmox'+(nodes.length>1?' '+n:''),url:base.replace(/\/api2.*$/,''),icon:iconFor(idx,'proxmox'),source:'proxmox',where:'node '+n}));
  return{items:[...self,...items.filter(Boolean)],error:null}}
// Felles for Portainer, Unraid og lokal Docker-socket: gjør Docker-containere om til fliser.
// cs = Docker API-format (Names, Image, Labels, Ports, HostConfig.NetworkMode). c._ip = egen IP (f.eks. br0 på Unraid).
async function dockerItems(cs,host,idx,source,keyOf,whereOf,noHostNote){const out=[];
    const byId=new Map(cs.map(c=>[c.Id,c])),byName=new Map(cs.map(c=>[(c.Names[0]||'').replace(/^\//,''),c]));
    for(const c of cs){const cname=(c.Names[0]||'').replace(/^\//,''),L=c.Labels||{},img=(c.Image||'').split('@')[0].split(':')[0],ib=img.split('/').pop();
      if(/^(true|1)$/i.test(L['labdeck.hide']||''))continue;
      const k=keyOf(cname),where=whereOf(cname);
      const[,known]=lookup(L['labdeck.name'],cname,ib,L['com.docker.compose.service']);
      const name=L['labdeck.name']||L['homepage.name']||known&&known.name||pretty(cname);
      const hp=L['homepage.icon'],ur=L['net.unraid.docker.icon'];
      const icon=L['labdeck.icon']||(hp&&/^(https?:)?\//.test(hp)?hp:'')||iconFor(idx,known&&known.icon,hp&&hp.replace(/\.(svg|png)$/,''),ib,cname,...nameVariants(ib),...nameVariants(cname))||(ur&&/^https?:/.test(ur)?ur:'');
      const href=L['labdeck.url']||L['homepage.href'];
      if(href){out.push({key:k,name,url:href,icon,source,where});continue}
      if(known&&known.hide||known&&known.self)continue;
      if(c._stopped){out.push({key:k,name,url:'',icon,source,where,note:'stoppet'});continue}
      let ports=c.Ports||[],netMode=(c.HostConfig&&c.HostConfig.NetworkMode)||'';
      // Containere som deler nettverk med en annen (f.eks. Gluetun): portene ligger på den andre containeren
      if(netMode.startsWith('container:')){const ref=netMode.slice(10),p=byId.get(ref)||[...byId.values()].find(x=>x.Id.startsWith(ref))||byName.get(ref);ports=p?p.Ports||[]:[]}
      const pub=ports.filter(p=>p.PublicPort&&p.Type==='tcp');
      // Egen IP (macvlan/ipvlan, f.eks. br0 på Unraid): ingen publiserte porter, nås direkte
      if(c._ip&&!pub.length){const port=await pickPort(c._ip,known);if(!port)continue;
        out.push({key:k,name,url:mkUrl(c._ip,port,known&&known.path||''),icon,source,where:where+' · '+c._ip});continue}
      let port=null;
      if(netMode==='host'){port=known&&known.ports.length?(await pickPort(host,known))||known.ports[0]:null}
      else if(known&&known.ports.length){const hit=pub.find(p=>known.ports.includes(p.PrivatePort));port=hit?hit.PublicPort:null;
        if(!port&&!netMode.startsWith('container:')&&pub.length===1)port=pub[0].PublicPort}
      else{const web=pub.find(p=>[80,443,8080,3000,8000,5000,9000].includes(p.PrivatePort))||pub.find(p=>![22,53,25565,1883,8883,5432,3306,6379].includes(p.PrivatePort));port=web?web.PublicPort:null}
      if(!port)continue;   // ingen web-port: sannsynligvis ikke en side man vil åpne
      if(!host){out.push({key:k,name,url:'',icon,source,where,note:noHostNote});continue}
      const priv=(pub.find(p=>p.PublicPort===port)||{}).PrivatePort;
      const url=(HTTPS_PORTS.has(port)||HTTPS_PORTS.has(priv)?'https://':'http://')+host+(port===80?'':':'+port)+(known&&known.path||'');
      out.push({key:k,name,url,icon,source,where})}
  return out}
async function discoverPortainer(idx){
  const base=sec('PORTAINER_URL').replace(/\/$/,''),key=sec('PORTAINER_API_KEY');if(!base||!key)return{items:[],error:null,skipped:true};
  const H={'X-API-Key':key},pHost=new URL(base).hostname;
  const eps=await getJSON(base+'/api/endpoints',H),out=[];
  for(const ep of eps){const edge=ep.Type===4||ep.Type===7;if(!edge&&ep.Status!==1)continue;
    // Vertens adresse: «Public IP» i Portainer, ellers agent-adressen, ellers Portainer selv (lokal socket)
    const pub=(ep.PublicURL||'').replace(/^\w+:\/\//,'').split(/[:/]/)[0],agent=(/^(?:tcp|https?):\/\/([^:/]+)/.exec(ep.URL||'')||[])[1];
    const host=pub||agent||(edge?'':pHost);
    let cs;try{cs=await getJSON(`${base}/api/endpoints/${ep.Id}/docker/containers/json`,H)}catch(e){continue}
    out.push(...await dockerItems(cs,host,idx,'docker',c=>'docker:'+ep.Id+':'+c,c=>'Docker · '+ep.Name+' · '+c,'sett «Public IP» på miljøet i Portainer'))}
  return{items:out,error:null}}
// Unraid 7.2+: GraphQL-API (Innstillinger → Management Access → API Keys, rolle Viewer holder).
// Gir Docker-containere og VM-er. VM-er har ingen IP i API-et, så de får ikke URL automatisk.
const own=ns=>{if(!ns||typeof ns!=='object')return'';const n=ns.Networks||ns.networks||{};
  for(const k in n){if(/^(bridge|host|none)$/.test(k))continue;const ip=n[k]&&(n[k].IPAddress||n[k].ipAddress);if(ip)return ip}return''};
const jsonish=v=>{if(typeof v!=='string')return v||{};try{return JSON.parse(v)}catch(e){return{}}};
async function discoverUnraid(idx){
  const raw=sec('UNRAID_URL').replace(/\/$/,''),key=sec('UNRAID_API_KEY');if(!raw||!key)return{items:[],error:null,skipped:true};
  const base=raw.replace(/\/graphql$/,''),host=new URL(base).hostname,H={'x-api-key':key};
  const q=async query=>{const j=await postJSON(base+'/graphql',{query},H);if(j.errors&&!j.data)throw new Error(j.errors[0].message);return j.data||{}};
  const out=[{key:'unraid-node',name:'Unraid',url:base,icon:iconFor(idx,'unraid'),source:'unraid',where:'server '+host}],errs=[];
  try{const d=await q('{ docker { containers { id names image state ports { privatePort publicPort type } labels networkSettings } } }');
    const cs=((d.docker||{}).containers||[]).map(c=>{const L=jsonish(c.labels),ns=jsonish(c.networkSettings);
      return{Id:c.id,Names:c.names||[],Image:c.image,Labels:L,_stopped:!/running/i.test(c.state||''),_ip:own(ns),
        Ports:(c.ports||[]).map(p=>({PrivatePort:p.privatePort,PublicPort:p.publicPort,Type:String(p.type||'tcp').toLowerCase()})),
        HostConfig:{NetworkMode:(ns.Networks&&Object.keys(ns.Networks).length===1&&Object.keys(ns.Networks)[0]==='host')?'host':''}}});
    out.push(...await dockerItems(cs,host,idx,'unraid',c=>'unraid:'+c,c=>'Docker · Unraid · '+c,''))}
  catch(e){errs.push('Docker: '+e.message)}
  try{const d=await q('{ vms { domains { uuid name state } } }');
    for(const v of (d.vms||{}).domains||[]){if(!v.name)continue;const[,known]=lookup(v.name);if(known&&known.hide)continue;
      out.push({key:'unraid-vm:'+(v.uuid||v.name),name:known&&known.name||pretty(v.name),url:'',icon:iconFor(idx,known&&known.icon,v.name,...nameVariants(v.name)),source:'unraid',
        where:'VM · Unraid · '+v.name,note:/running/i.test(v.state||'')?'kjører – legg inn adressen selv':'stoppet'})}}
  catch(e){errs.push('VM: '+e.message)}
  if(out.length===1&&errs.length)throw new Error(errs.join(', '));
  return{items:out,error:errs.length?'Unraid: '+errs.join(', '):null}}
// Lokal Docker-socket (Labdeck kjører i Docker med /var/run/docker.sock montert, f.eks. på Unraid).
// Brukes når Unraid-API-et ikke er satt opp. Vertens IP: DOCKER_HOST_IP, ellers adressen dashbordet åpnes på.
async function discoverSocket(idx,reqHost){
  if(!fs.existsSync(DOCKER_SOCK))return{items:[],error:null,skipped:true};
  const cs=await sockJSON('/containers/json');
  const host=sec('DOCKER_HOST_IP')||(sec('UNRAID_URL')?new URL(sec('UNRAID_URL')).hostname:'')||reqHost||'';
  for(const c of cs){const n=(c.NetworkSettings||{}).Networks||{};for(const k in n){if(/^(bridge|host|none)$/.test(k))continue;if(n[k].IPAddress){c._ip=n[k].IPAddress;break}}}
  return{items:await dockerItems(cs,host,idx,'unraid',c=>'unraid:'+c,c=>'Docker · denne verten · '+c,'sett DOCKER_HOST_IP under Secrets'),error:null}}
// Docker-verter over nettverket (f.eks. Docker i en Proxmox-CT) via en skrivebeskyttet socket-proxy på port 2375.
// DOCKER_HOSTS = «10.69.1.50:2375, media=10.69.1.60:2375» (navn= er valgfritt).
async function discoverDockerHosts(idx){
  const list=sec('DOCKER_HOSTS').split(/[,\s]+/).filter(Boolean);if(!list.length)return{items:[],error:null,skipped:true};
  const out=[],errs=[];
  await Promise.all(list.map(async entry=>{let[label,addr]=entry.includes('=')?entry.split('='):['',entry];
    addr=addr.replace(/^\w+:\/\//,'').replace(/\/$/,'');if(!/:\d+$/.test(addr))addr+=':2375';const host=addr.split(':')[0];label=label||host;
    try{const cs=await getJSON('http://'+addr+'/containers/json',{},6000);
      for(const c of cs){const n=(c.NetworkSettings||{}).Networks||{};for(const k in n){if(/^(bridge|host|none)$/.test(k)||/_default$/.test(k))continue;if(n[k].IPAddress&&!n[k].IPAddress.startsWith('172.')){c._ip=n[k].IPAddress;break}}}
      out.push(...await dockerItems(cs,host,idx,'docker',c=>'dockerhost:'+host+':'+c,c=>'Docker · '+label+' · '+c,''))}
    catch(e){errs.push(label+' ('+e.message+')')}}));
  return{items:out,error:errs.length?'Docker-verter: '+errs.join(', '):null}}
let discCache=null;
async function discover(res,force,reqHost){
  if(!force&&discCache&&Date.now()-discCache.t<60000)return json(res,200,discCache.v);
  const idx=await iconIndex();
  const run=async(f,label)=>{try{return await f(idx,reqHost)}catch(e){return{items:[],error:label+': '+(e.cause&&e.cause.message||e.message)}}};
  const[p,d,u,h]=await Promise.all([run(discoverProxmox,'Proxmox'),run(discoverPortainer,'Portainer'),run(discoverUnraid,'Unraid'),run(discoverDockerHosts,'Docker-verter')]);
  // Socket bare hvis Unraid-API-et ikke ga containere (samme nøkler, unngår dobbelt)
  const sk=(!u.skipped&&!u.error)?{items:[],skipped:true}:await run(discoverSocket,'Docker-socket');
  const ct=cloudTile(cloud);   // flis for Skjold Cloud når Stack er koblet
  const seen=new Set(),items=[...p.items,...d.items,...u.items,...h.items,...sk.items,...(ct?[ct]:[])].filter(i=>!seen.has(i.key)&&seen.add(i.key));
  await Promise.all(items.filter(i=>i.url&&!i.icon).map(async i=>{i.icon=await favicon(i.url)}));
  const v={t:Date.now(),items,errors:[p.error,d.error,u.error,h.error,sk.error].filter(Boolean),
    sources:{proxmox:!p.skipped,portainer:!d.skipped,unraid:!u.skipped||!sk.skipped,docker:!h.skipped}};
  discCache={t:Date.now(),v};json(res,200,v)}
// ── Helsesjekk med forslag (helse.js) ─────────────────────────────────────────
// Disk, sertifikater, tjenestene på flisene, Docker, minne, last og Skjold Backup (samme HYTTE_URL + HYTTE_API_KEY som widgeten,
// eller BACKUP_URL + BACKUP_KEY).
// Varsler kritiske funn til ntfy/webhook (Helse-panelet eller HELSE_VARSEL_URL), maks én gang per døgn per funn.
// Nye kritiske funn går også til varslingssenteret i Skjold Cloud (samlet og begrenset i skjold-cloud-status.js).
const CS=require('./skjold-cloud-status');
const skyVarsler=CS.lagVarsler({send:v=>cloud.varsel(v),tjeneste:'Skjold Stack',log:cloudLog});
const helse=require('./helse').createHelse({dataDir:DATA,ping:doPing,sub,dockerSock:DOCKER_SOCK,
  skyVarsel:async liste=>{if(!cloud.connected()||cloud.status().reserve)return false;
    for(const f of liste)skyVarsler.varsle({nivå:'kritisk',tittel:f.tittel,tekst:[f.tekst,f.forslag].filter(Boolean).join(' '),lenke:cloud.lenke('/'),nøkkel:f.id});return true},
  tjenester:()=>require('./helse').tjenesterFraKv(kv,discCache?discCache.v.items:[]),
  backup:()=>({url:sec('BACKUP_URL')||sec('HYTTE_URL'),key:sec('BACKUP_KEY')||sec('HYTTE_API_KEY')})});
// Statussiden i Skjold Cloud: diskene i hjerteslaget (helse.disk), ingen oppdatering herfra (Stack oppdateres med
// Docker/compose), og adressene for felles utlogging og «Åpne» fra Mine tjenester (oidc).
cloud.koble({felt:async({offentlig,lokal})=>{const d=helse.disker();
  return{helse:{disk:d.length?d:CS.diskHelse([{navn:'data',sti:DATA}])},oppdatering:{kan_oppdatere:false,kan_rulle_tilbake:false},
    ...(cloud.oidc()?{oidc:CS.oidcFelt({offentlig,lokal})}:{})}}});
// Felles utlogging fra Skjold Cloud (back-channel og front-channel): avslutter Skjold-øktene i skjold-login.js.
const utlogging=CS.lagUtlogging({issuer:()=>(cloud.oidc()||{}).issuer||'',klient:()=>(cloud.oidc()||{}).client_id||'',avslutt:a=>login.avslutt(a),log:cloudLog});
async function helseApi(req,p){
  const inn=async()=>{try{return JSON.parse((await body(req)).toString()||'{}')||{}}catch(e){return{}}};
  if(p==='/api/helse'&&req.method==='GET')return[200,helse.status()];
  if(req.method!=='POST'&&req.method!=='PUT')return[405,{error:'Ikke tillatt'}];
  if(p==='/api/helse/sjekk'){await helse.kjør('alle');return[200,helse.status()]}
  const b=await inn(),r=p==='/api/helse/utsett'?helse.utsett(String(b.id||''),b.dager):p==='/api/helse/ignorer'?helse.ignorer(String(b.id||'')):
    p==='/api/helse/vis'?helse.vis(String(b.id||'')):p==='/api/helse/handling'?await helse.handling(String(b.id||'')):
    p==='/api/helse/varsel'?helse.settVarsel(b.url):p==='/api/helse/test-varsel'?await helse.testVarsel():null;
  if(!r)return[404,{error:'Finnes ikke'}];
  return[r.ok?200:400,{...r,status:helse.status()}]}
// ── Brukere og deling (/api/stack/…) ─────────────────────────────────────────
async function stackApi(req,u,p){
  const inn=async()=>{try{return JSON.parse((await body(req)).toString()||'{}')||{}}catch(e){return{}}};
  if(p==='/api/stack/meg'&&req.method==='GET')return[200,{...brukere.meg(u),innlogget:!!login.session(req),
    kanLoggeInn:!!cloud.oidc(),krevLan:!!brukervalg.krevLan,viaTunnel:login.viaTunnel(req)}];
  if(p==='/api/stack/personer'&&req.method==='GET'){let m=[];try{m=await cloud.members()}catch(e){}return[200,brukere.personer(u,m)]}
  if(p==='/api/stack/deling'&&req.method==='PUT'){const b=await inn();const r=brukere.del(u,String(b.fane||''),b.til||{});return[r.ok?200:400,r]}
  if(p==='/api/stack/ny-delt'&&req.method==='POST'){const b=await inn();const r=brukere.nyDelt(u,b.navn,b.til||{});return[r.ok?200:400,r]}
  if(p==='/api/stack/valg'&&req.method==='PUT'){if(!u.eier)return[403,{error:'Bare eieren'}];const b=await inn();
    // Kreve innlogging på hjemmenettet krever at eieren selv er innlogget, ellers låser eieren seg ute.
    if(b.krevLan&&!login.session(req))return[400,{error:'Logg inn med Skjold først.'}];
    brukervalg={...brukervalg,krevLan:!!b.krevLan};wr(VALG_FILE,brukervalg);return[200,{ok:true,krevLan:brukervalg.krevLan}]}
  // Stack per bolig: denne boligen og de andre på kontoen («Bytt bolig» i toppfeltet, bolig.js i public/).
  if(p==='/api/stack/boliger'&&req.method==='GET'){const b=cloud.bolig(),s=cloud.status();
    const ut={denne:{id:b.id,navn:b.navn},boliger:[],velger:'',cloud:s.cloudUrl,viaTunnel:login.viaTunnel(req),koblet:!!s.connected};
    if(!s.connected)return[200,ut];
    try{const d=await cloud.boliger();return[200,{...ut,boliger:d.boliger,velger:d.velger,denne:{id:d.denne||b.id,navn:b.navn}}]}
    catch(e){return[200,{...ut,feil:'Fikk ikke hentet boligene fra Skjold Cloud.'}]}}
  return[404,{error:'Finnes ikke'}]}
const server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://x'),p=url.pathname;
  // Før innloggingen og uten x-skjold-sted: pingen skal ikke si noe mer enn boligens id og navn.
  try{if(boligPing(req,res,p))return}catch(e){return json(res,500,{error:'Feil'})}
  if(STED)res.setHeader('x-skjold-sted',STED);
  res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','same-origin');
  try{
    if(await utlogging.handle(req,res,url))return;
    if(await login(req,res,url))return;
    // API-et (proxy med hemmeligheter, config) bare fra Stack selv, ikke fra andre nettsider (se kryss.js).
    if(p.startsWith('/api/')&&!p.startsWith('/api/auth/')&&p!=='/api/health'&&fraAnnenSide(req))return json(res,403,{error:'Forespørsler fra andre nettsider godtas ikke'});
    // Appvelgeren («Skjold-tjenestene»): lenker rett til de andre tjenestene på kontoen (appvelger.js).
    if(p==='/api/apps'&&req.method==='GET')return json(res,200,await appvelger.liste());
    const u=hvem(req);
    if(p==='/api/kv'&&req.method==='GET')return json(res,200,brukere.kvFor(u,masked));
    if(p.startsWith('/api/kv/')){
      const k=decodeURIComponent(p.slice(8));
      if(req.method==='DELETE'){if(!u.eier){if(k!==SEC_KEY)brukere.lagre(u,k,undefined);return json(res,200,{ok:true})}
        if(k===SEC_KEY)secrets={},wr(SEC_FILE,secrets);else delete kv[k],wr(KV_FILE,kv);return json(res,200,{ok:true})}
      if(req.method==='PUT'){const v=(await body(req)).toString();
        if(k===SEC_KEY){if(!u.eier)return json(res,403,{error:'Bare eieren kan endre hemmelighetene'});
          let o={};try{o=JSON.parse(v)||{}}catch(e){}const n={};
          for(const name in o){if(!/^[A-Z0-9_]+$/.test(name))continue;n[name]=o[name]==='${'+name+'}'?(secrets[name]||process.env[name]||''):String(o[name])}
          secrets=n;wr(SEC_FILE,secrets);return json(res,200,{ok:true})}
        return json(res,200,brukere.lagre(u,k,v))}
    }
    if(p.startsWith('/api/stack/')){const r=await stackApi(req,u,p);return json(res,r[0],r[1])}
    // Helsesjekken viser detaljer om serveren og kan starte containere på nytt: bare for eieren.
    if(p==='/api/helse'||p.startsWith('/api/helse/')){if(!u.eier)return json(res,403,{error:'Bare eieren'});const r=await helseApi(req,p);return json(res,r[0],r[1])}
    // Andre enn eieren får bare bruke hemmeligheter fra faner eieren har delt med dem.
    if(/^\/api\/(proxy|ping|widgets\/minecraft)$/.test(p)&&!u.eier){
      const tekster=[url.searchParams.get('url')||'',url.searchParams.get('host')||(p==='/api/widgets/minecraft'?'${MINECRAFT_HOST}':''),String(req.headers['x-proxy-headers']||'')];
      try{const m=/^Basic\s+(.+)$/i.exec(Object.values(JSON.parse(req.headers['x-proxy-headers']||'{}')).find(v=>/^Basic\s/i.test(v))||'');if(m)tekster.push(Buffer.from(m[1],'base64').toString())}catch(e){}
      if(!brukere.kanBruke(u,...tekster))return json(res,403,{error:'Denne widgeten bruker eierens innstillinger. Be eieren dele fanen med deg.'});
      let b=null;if(p==='/api/proxy'&&req.method!=='GET'){b=await body(req);if(!brukere.kanBruke(u,b.toString()))return json(res,403,{error:'Ingen tilgang'});tekster.push(b.toString())}
      // Hvor går forespørselen? Med eierens hemmeligheter bare til vertene de hører til (ellers kunne en adresse som
      // https://ond.eksempel.no/?k=${NØKKEL} sendt nøkkelen ut). Uten hemmeligheter: ingen adresser på hjemmenettet
      // utenom dem i fanene som er delt (ellers ble proxyen en vei inn på hjemmenettet for alle som kan logge inn).
      const r=p==='/api/widgets/minecraft'?(url.searchParams.get('host')||'${MINECRAFT_HOST}'):url.searchParams.get('url')||'';
      let mål=null;try{const a=p==='/api/proxy'?target(r):sub(r);mål=new URL(/^[a-z][\w+.-]*:\/\//i.test(a)?a:'http://'+a)}catch(e){}
      if(!mål)return json(res,400,{error:'Ugyldig adresse'});
      const v=brukere.verter(u,sub),vert=mål.host.toLowerCase(),hemmelig=tekster.some(t=>/\$\{\w+\}/.test(t));
      if(hemmelig&&!v.hemmelig.has(vert))return json(res,403,{error:'Eierens innstillinger kan bare sendes til tjenestene i fanen eieren har delt.'});
      // offentlig: adressen sjekkes også ved selve tilkoblingen, så et navn som bytter adresse (DNS-rebinding) stoppes.
      const offentlig=!hemmelig&&!v.alle.has(vert);
      if(offentlig&&p!=='/api/ping'&&await privatVert(mål.hostname))return json(res,403,{error:'Adresser på hjemmenettet kan bare brukes fra faner eieren har delt med deg.'});
      if(p==='/api/proxy')return proxy(b?Object.assign(req,{_body:b}):req,res,r,{manuell:true,offentlig});
      if(p==='/api/widgets/minecraft')return minecraft(res,url.searchParams.get('host'),{offentlig});
    }
    if(p==='/api/proxy')return proxy(req,res,url.searchParams.get('url')||'');
    if(p==='/api/ping')return ping(res,url.searchParams.get('url')||'');
    if(p==='/api/widgets/minecraft')return minecraft(res,url.searchParams.get('host'));
    if(p==='/api/img')return image(res,url.searchParams.get('url')||'');
    if(p==='/api/discover'){if(!u.eier)return json(res,200,{t:Date.now(),items:[],errors:[],sources:{}});
      return discover(res,url.searchParams.has('fresh'),(req.headers.host||'').replace(/:\d+$/,'').replace(/^\[|\]$/g,''))}
    if(p==='/api/health')return json(res,200,{ok:true});
    if(p.startsWith('/api/cloud')&&!u.eier)return json(res,403,{error:'Bare eieren kan endre koblingen til Skjold Cloud'});
    if(await cloudApi(req,res,p))return;
    if(p.includes('{{'))return res.writeHead(404).end();   // mal-plassholdere fra før React har rendret
    let rel='index.html';try{rel=p==='/'?'index.html':decodeURIComponent(p)}catch(e){}
    let f=path.normalize(path.join(PUB,rel));
    if(!f.startsWith(PUB+path.sep)||!fs.existsSync(f)||fs.statSync(f).isDirectory())f=path.join(PUB,'index.html');
    return serveStatic(req,res,f,u);
  }catch(e){json(res,500,{error:e.message})}
});
// Med vakt: vent til Stack får lede her (hvile-serveren svarer 503 på porten så lenge), og stopp hvis et annet sted tar over.
(async()=>{
  if(VAKT){const h=await reserve.hvileServer(PORT,VAKT.sted);await reserve.ventPåLedelse(VAKT,{log:m=>console.log(m)});if(h)await new Promise(r=>{h.close(r);h.closeAllConnections()})}
  server.listen(PORT,()=>{console.log('Skjold Stack kjører på port '+PORT+', data i '+DATA);cloud.start().catch(e=>cloudLog('Feil: '+e.message));helse.start()});
  if(VAKT)reserve.vakt(VAKT,leder=>{console.log('Reserve: '+(leder==='ingen'?'lederen byttes':leder+' leder nå')+'. Skjold Stack stopper her (Docker starter den igjen).');try{cloud.stop&&cloud.stop()}catch(e){}process.exit(0)});
})();
// Stopp tunnelen når containeren stoppes (node er PID 1 og må svare på SIGTERM selv)
for(const sig of['SIGTERM','SIGINT'])process.on(sig,()=>{cloud.stop();helse.stop();process.exit(0)});
