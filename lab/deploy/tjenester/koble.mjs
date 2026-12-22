// Engangsoppsett etter flytt.mjs. Kjør som eier av datamappene med Lab montert skrivebeskyttet.
import { randomBytes } from 'node:crypto';
import Database from 'better-sqlite3';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { setTimeout as vent } from 'node:timers/promises';
const [, , issuer, kalender, finans] = process.argv;
function krev(ok, tekst) { if (!ok) throw Error(tekst); }
krev(issuer?.startsWith('https://') && new URL(issuer).origin === issuer, 'Oppgi HTTPS-adressen til Cloud');
const nett = {kalender:process.argv[5],finans:process.argv[6]};
const kilde = new Database('/kilde/homelab.db', { readonly:true });
const eiere = kilde.prepare("SELECT user_id,sub,username FROM skjold_konto JOIN users ON users.id=user_id WHERE role='admin'").all();
const gammel = JSON.parse(kilde.prepare("SELECT value FROM kv WHERE user='owner' AND key='skjold_cloud'").pluck().get() || '{}');
kilde.close();
krev(eiere.length, 'Koble administrator til Cloud før flytting');
const apper = Object.entries({kalender, finans}).map(([rolle, origin]) => {
  krev(/^https?:/.test(origin) && new URL(origin).origin === origin, 'Oppgi appadresse');
  const fil = '/' + rolle + '/innlogging.json';
  const offentlig = nett[rolle];
  if (offentlig) krev(offentlig.startsWith('https://') && new URL(offentlig).origin===offentlig,'Ugyldig offentlig adresse');
  const gammelFil = existsSync(fil) ? readFileSync(fil,'utf8') : null;
  if (gammelFil) {
    const o = JSON.parse(gammelFil);
    krev(offentlig && o.origin===origin && o.issuer===issuer && o.rolle===rolle && !o.serverId,'Appen er allerede konfigurert');
  }
  const instance_id = offentlig && rolle==='kalender' ? gammel.instanser?.kalender : randomBytes(16).toString('hex');
  krev(/^[A-Za-z0-9]{32}$/.test(instance_id || ''),'Mangler tidligere kalender-ID');
  const db = new Database('/' + rolle + '/homelab.db', {fileMustExist:true});
  const kind = 'skjold-' + rolle;
  const koblet = db.prepare('SELECT user_id,sub FROM skjold_konto').all();
  if (gammelFil) {
    krev(koblet.some(k=>eiere.some(e=>k.user_id===e.user_id && k.sub===e.sub)), 'Ulik eier');
    writeFileSync(fil+'.lokal-'+Date.now(),gammelFil,{mode:0o600,flag:'wx'});
  }
  return {rolle, origin, fil, db, kind, instance_id, offentlig, server:{kind, instance_id, upstream:'127.0.0.1', name:rolle==='kalender'?'Skjold Kalender':'Skjold Finans',
    port:3000, urls:{local:[origin]}, remote:offentlig?{enabled:true,name:'@'}:{enabled:false}, redirect_uris:[origin+'/api/auth/skjold/callback']}};
});
async function post(sti, data) {
  const r = await fetch(issuer+'/api/cloud/pair/'+sti,{method:'POST', redirect:'error', headers:{'Content-Type':'application/json'},
    body:JSON.stringify(data),signal:AbortSignal.timeout(15000)});
  if (sti==='poll' && [428,429].includes(r.status)) return null;
  krev(r.ok,'Cloud svarte med ' + r.status);
  return r.json();
}
const start = await post('start',{servers:apper.map(a=>a.server)});
console.log(issuer+'/koble?kode='+encodeURIComponent(start.user_code));
const slutt = Date.now()+start.expires_in*1000;
let svar;
while (!svar && Date.now()<slutt) {
  await vent(Math.max(5,start.interval)*1000);
  svar = await post('poll',{device_code:start.device_code});
}
krev(svar?.servers?.length===apper.length,'Kobling utløpt eller ufullstendig');
const planer = apper.map(({rolle, origin, fil, db, kind, instance_id, offentlig})=>{
  const s = svar.servers.find(v=>v.kind===kind);
  const e = eiere.find(v=>v.sub===s?.account?.sub);
  krev(e && db.prepare("SELECT 1 FROM users WHERE id=? AND username=? AND role='admin'").get(e.user_id,e.username),'Eier stemmer ikke');
  krev(s.oidc?.issuer===issuer && s.oidc.client_id && s.oidc.client_secret,'Mangler innloggingsklient');
  krev(s.server_secret && s.server_id && s.instance_id===instance_id,'Mangler serverkobling');
  const lenke = db.prepare('SELECT user_id,sub FROM skjold_konto WHERE user_id=? OR sub=?').all(e.user_id,e.sub);
  krev(lenke.every(k=>k.user_id===e.user_id && k.sub===e.sub),'Ulik kontokobling');
  const lagre = db.prepare('INSERT INTO skjold_konto(user_id,sub,email,name,linked_at) VALUES(?,?,?,?,?)');
  return ()=>{
    if (!lenke.length) lagre.run(e.user_id,e.sub,s.account.email||'',s.account.name||'',Date.now());
    db.close();
    writeFileSync(fil+'.ny', JSON.stringify({rolle, origin, issuer, offentlig, instance_id,
      serverId:s.server_id, serverSecret:s.server_secret, remote:s.remote, clientId:s.oidc.client_id, hemmelighet:s.oidc.client_secret}),
      {flag:'wx',mode:0o600});
    renameSync(fil+'.ny',fil);
    if (offentlig && (!s.remote?.tunnel_token || new URL(s.remote.url).origin!==offentlig))
      console.error('Kontroller fjerntilgang for '+rolle);
  };
});
for (const lagre of planer) lagre();
console.log('Koblet begge apper');
