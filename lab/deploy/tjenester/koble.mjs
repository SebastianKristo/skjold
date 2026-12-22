// Engangsoppsett etter flytt.mjs. Kjør som eier av datamappene med Lab montert skrivebeskyttet.
import Database from 'better-sqlite3';
import { existsSync, writeFileSync } from 'node:fs';
import { setTimeout as vent } from 'node:timers/promises';
const [, , issuer, kalender, finans] = process.argv;
function krev(ok, tekst) { if (!ok) throw Error(tekst); }
krev(issuer?.startsWith('https://') && new URL(issuer).origin === issuer, 'Oppgi HTTPS-adressen til Cloud');
const kilde = new Database('/kilde/homelab.db', { readonly:true });
const eiere = kilde.prepare("SELECT user_id,sub,username FROM skjold_konto JOIN users ON users.id=user_id WHERE role='admin'").all();
kilde.close();
krev(eiere.length, 'Koble administrator til Cloud før flytting');
const apper = Object.entries({kalender, finans}).map(([rolle, origin]) => {
  krev(/^https?:/.test(origin) && new URL(origin).origin === origin, 'Oppgi appadresse');
  const fil = '/' + rolle + '/innlogging.json';
  krev(!existsSync(fil), 'Appen er allerede konfigurert');
  const db = new Database('/' + rolle + '/homelab.db', {fileMustExist:true});
  const kind = 'skjold-' + rolle;
  return {rolle, origin, fil, db, kind, server:{kind, name:rolle==='kalender'?'Skjold Kalender':'Skjold Finans',
    port:3000, urls:{local:[origin]}, remote:{enabled:false}, redirect_uris:[origin+'/api/auth/skjold/callback']}};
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
const planer = apper.map(({rolle, origin, fil, db, kind})=>{
  const s = svar.servers.find(v=>v.kind===kind);
  const e = eiere.find(v=>v.sub===s?.account?.sub);
  krev(e && db.prepare("SELECT 1 FROM users WHERE id=? AND username=? AND role='admin'").get(e.user_id,e.username),'Eier stemmer ikke');
  krev(s.oidc?.issuer===issuer && s.oidc.client_id && s.oidc.client_secret,'Mangler innloggingsklient');
  const lagre = db.prepare('INSERT INTO skjold_konto(user_id,sub,email,name,linked_at) VALUES(?,?,?,?,?)');
  return ()=>{
    lagre.run(e.user_id,e.sub,s.account.email||'',s.account.name||'',Date.now());
    db.close();
    writeFileSync(fil, JSON.stringify({rolle, origin, issuer, clientId:s.oidc.client_id, hemmelighet:s.oidc.client_secret}),
      {flag:'wx',mode:0o600});
  };
});
for (const lagre of planer) lagre();
console.log('Koblet begge apper');
