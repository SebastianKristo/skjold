// Alle felt og passkeys behandles på Cloud-domenet. Bare den opprinnelige
// OIDC-/appflyten bestemmer hvor brukeren sendes etter innlogging.
const stil = `
@font-face{font-family:Sora;src:url(/api/inn/sora-latin-400-normal.woff2)}
@font-face{font-family:Sora;font-weight:600;src:url(/api/inn/sora-latin-600-normal.woff2)}
*{box-sizing:border-box}body{margin:0;background:#021316;color:white;font:15px/1.5 Sora,sans-serif;--pad:clamp(22px,6vw,72px);--gold:#f0c46a}
body{--photo:url(/api/inn/fjord.jpg)}
body:before{content:"";position:fixed;inset:0;z-index:-1;background:linear-gradient(#00131555,transparent 23%,#01131622 32%,#011316c9 52%,#011316ed 65%,#011316 95%),var(--photo) center top / max(100%,55vh) auto no-repeat}
body.inner:after{content:"";position:fixed;inset:0;background:linear-gradient(#01131655,#011316ed 50%);z-index:-1}
header,section,.row,.brand,button,.choice{display:flex;align-items:center}header{justify-content:space-between;padding:max(24px,env(safe-area-inset-top)) var(--pad) 14px}
.brand{font-size:17px;font-weight:600;letter-spacing:2px;gap:11px;text-shadow:0 1px 5px #0005}.brand svg{color:#0B0B0C;width:35px}.brand rect:nth-of-type(3){fill:var(--gold)}
main{min-height:100svh;display:flex;flex-direction:column}section{flex:1;padding:30px var(--pad) max(30px,env(safe-area-inset-bottom));justify-content:center;align-items:end}article{width:min(100%,440px)}
button,input,select{font:inherit;color:inherit}button,select{cursor:pointer}button{background:none;border:none;padding:0;justify-content:center;gap:10px;font-weight:600;min-height:44px}button:hover,select:hover{filter:brightness(1.13);text-decoration:underline}button:active{transform:scale(.98)}:focus-visible{outline:3px solid var(--gold);outline-offset:3px}
svg{width:22px;flex-shrink:0}.circle,.choice,.row,select,input{border:1px solid #ffffff36;background:#d9ffff10;border-radius:17px;backdrop-filter:blur(18px)}.circle{background:#00191f61;border-radius:50%;width:44px}
h1{font-size:clamp(34px,10vw,50px);letter-spacing:-.05em;line-height:1.13;margin:0 0 14px;overflow-wrap:anywhere;font-weight:600}h1:focus{outline:none}
p{color:#d2dede;margin:0 0 26px;line-height:1.6}b{font-weight:600}.primary{background:white;color:#07191b;border-radius:50px;width:100%;height:57px;font-size:16px;margin-top:22px}.primary svg{width:27px}
.divider{display:flex;align-items:center;gap:14px;font-size:12px;color:#b5c7c9;margin:21px 0 16px}.divider:before,.divider:after{content:"";height:1px;background:#ffffff30;flex:1}
.options{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}.choice{flex-direction:column;font-size:13px;font-weight:400;height:82px;gap:8px}.choice svg{width:25px}.link{margin:15px auto 0;color:var(--gold);font-size:14px;font-weight:400}
.row,select,input{width:100%;padding:15px;margin-top:10px;border-radius:14px}.row{justify-content:start;text-align:left;font-size:14px}.row svg:last-child{margin-left:auto;width:17px}
label{display:block;font-size:14px;margin-top:17px}input{font-size:16px;margin-top:7px}select{color:white;background:#193438}small,.step{display:block;color:var(--gold);font-size:12px;margin:12px 0}.step{letter-spacing:1.5px;font-weight:600;text-transform:uppercase}
.field{position:relative}.field button{position:absolute;right:4px;top:5px;width:46px}.field input{padding-right:54px}.field input[type=text]{font-family:monospace}
#code{letter-spacing:.35em;font-size:24px;text-align:center}.qr{display:block;width:182px;margin:auto;border-radius:18px}.center{text-align:center}.error{color:#ffb8a7}.inner h1{font-size:clamp(30px,8vw,40px)}.inner article{overflow-wrap:anywhere}
@media(min-width:650px) and (orientation:portrait){section{justify-content:start;padding-bottom:7vh}body:before{background-position:center,center -8vh}.choice{height:92px}}
@media(min-width:950px) and (orientation:landscape){
body:before{background-position:center, left 16%;background-size:100% 100%,61% auto;background-image:linear-gradient(90deg,transparent 25%,#02131620 38%,#021316 61%),var(--photo)}
body.inner:after{display:none}header{padding-top:40px}section{justify-content:end;align-items:center;padding:35px 7vw 9vh}article{width:min(37vw,435px)}h1{font-size:clamp(39px,3.8vw,56px)}.brand{font-size:20px}.brand svg{width:41px}}
@media(max-height:720px){section{padding-block:14px}header{padding-top:15px}.choice{height:68px}.divider{margin:14px 0}.link{margin-top:7px}p{margin-bottom:16px}}

.primary[data-to="cloud"]{height:44px;background:linear-gradient(135deg,#F0C46A,#D9A441);color:#0B0B0C;font-size:15px;gap:8px;text-decoration:none;transition:transform .12s,filter .12s}
.primary[data-to="cloud"] svg{width:auto;height:14px}
.primary[data-to="cloud"]:hover{filter:brightness(1.04)}
.primary[data-to="cloud"]:active{filter:brightness(.9)}
@media(pointer:coarse),(max-width:949px){
.primary[data-to="cloud"]{height:52px;font-size:16px;gap:10px}
.primary[data-to="cloud"] svg{height:16px}}
.apple .circle{border:none;background:linear-gradient(145deg,#ffffff33,#ffffff09 55%,#ffffff1a),#00151b44;-webkit-backdrop-filter:blur(10px) saturate(180%);backdrop-filter:blur(10px) saturate(180%);box-shadow:inset 0 0 0 1px #ffffff30,inset 1px 1px 1px #ffffff73,inset -1px -1px 1px #ffffff40,0 3px 14px #0003;transition:transform .2s,background-color .2s}
.apple .circle:active{transform:scale(1.08);background-color:#ffffff30}
.apple .circle svg{stroke-width:2.4}
@media(prefers-reduced-transparency:reduce){.apple .circle{background:#203439}}
@media(prefers-reduced-motion:reduce){.apple .circle:active{transform:none}}

.recovery .primary{background:linear-gradient(135deg,#F0C46A,#D9A441);color:#0B0B0C;height:52px;text-decoration:none}
.recovery .link{margin:6px auto 0}.recovery .row{min-height:60px}
.recovery .row svg:first-child{color:var(--gold)}
.recovery .step{margin-bottom:18px}

/* iOS tegner domenelinjen selv. La himmelen gå over i samme farge øverst. */
 @media (pointer:coarse){
  body{background-color:#304551}
  body:before{background-color:#021316}
  main:before{content:"";position:fixed;inset:0 0 auto;height:calc(env(safe-area-inset-top,0px) + 124px);pointer-events:none;z-index:-1;background:linear-gradient(#304551,#30455199 32%,transparent)}
  main{isolation:isolate}
  .brand svg{filter:drop-shadow(0 0 4px #ffffff55)}
  #start h1,#start p{text-shadow:0 2px 12px #001315aa}
}
main{min-height:100dvh}
input,select,button{scroll-margin-block:12px}
@media(pointer:coarse),(max-width:949px){
main{position:fixed;inset:var(--offset,0px) 0 auto;height:var(--visible,100dvh);min-height:0;overflow-y:auto;overscroll-behavior:contain}
main>section,main>header{flex-shrink:0;padding-left:max(var(--pad),env(safe-area-inset-left));padding-right:max(var(--pad),env(safe-area-inset-right))}
main>section{flex-basis:auto}
.compact header{padding-block:max(5px,env(safe-area-inset-top)) 4px}
.compact section{padding-block:8px 16px}
.compact .step{margin:0 0 6px}
.compact h1{font-size:26px;margin-bottom:8px}
.compact p{font-size:14px;line-height:1.4;margin-bottom:10px}
.compact label,.compact .primary{margin-top:10px}
.compact input{padding-block:12px;margin-top:4px}
.compact .field button{top:2px}
.compact small{margin:6px 0}
.compact select{font-size:16px}
}

[hidden]{display:none!important}
a{color:var(--gold)}
#f:not(:empty),#pv:not(:empty){padding:10px;background:#141e23;border-radius:10px;color:#ffd2c9}
button:disabled{opacity:.6;cursor:wait}
#start h1{font-size:clamp(34px,10vw,50px)}
#start p{overflow-wrap:anywhere}
#postadresse{overflow-wrap:anywhere}
#kode{text-align:center;letter-spacing:.35em;font-size:23px}
#meny .row svg{margin:0;width:19px}#meny .row{gap:10px;font-weight:600;justify-content:center;border-radius:32px;min-height:48px;text-decoration:none;color:white;padding:12px}
#meny .primary{margin:16px 0 12px}
.kontovalg{display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:0 6px;font-size:13px;color:#c6d5d5;margin-top:8px}
.kontovalg button{color:var(--gold)}
#start .kontovalg,#passord .kontovalg{margin-top:0}
#soknad input{border-radius:20px;padding:16px}
#skyv{display:none}
@media(pointer:coarse),(max-width:600px){
 #soknad.medSkyv #skyv{display:block;margin-top:22px}
 #soknad.medSkyv #sendSoknad{background:none;color:var(--gold);font-size:14px;height:44px;margin:6px auto 0}
 #spor{position:relative;display:flex;height:60px;align-items:center;justify-content:center;background:linear-gradient(115deg,#f6cc72,#dfa942);border-radius:32px;color:#171109;touch-action:pan-y;user-select:none;-webkit-user-select:none;overflow:hidden;box-shadow:inset 0 1px #fff6}
 #spor span{font-weight:600;font-size:clamp(12px,3.6vw,15px);padding-inline:48px 16px;opacity:var(--synlig,1)}
 #spor i{position:absolute;left:5px;top:5px;display:grid;place-items:center;width:50px;height:50px;background:#091c20;color:#ffe1a2;border-radius:50%;box-shadow:0 2px 7px #381b1540;transform:translateX(var(--x,0px));cursor:grab;touch-action:none}
 #spor i svg{width:24px;stroke-width:2.2}
 #spor[data-drar] i{cursor:grabbing;background:#123339}
 #spor[data-klar] i{color:white;background:#10604c}
 @media(prefers-reduced-motion:no-preference){#spor:not([data-drar]) i{transition:transform .22s ease-out}}
}
@media(min-width:950px) and (pointer:fine){
 #meny{position:fixed;right:var(--pad);top:98px;background:#11272de8;border:1px solid #fff3;border-radius:22px;padding:22px;width:365px;max-height:calc(100dvh - 110px);overflow:auto;backdrop-filter:blur(24px);box-shadow:0 16px 70px #0006}
 #meny h1{font-size:25px}
}
`;

export function fjordSide({ soknad, tittel, merke, tjeneste, tekst, neste, epostLenke, js, start }) {
  const logo = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 169.12 117.65" role="img" aria-label="Skjold"><rect x="0" y="0" width="22.06" height="58.82" rx="11.03" fill="currentColor"/><rect x="36.76" y="0" width="22.06" height="88.24" rx="11.03" fill="currentColor"/><rect x="73.53" y="0" width="22.06" height="117.65" rx="11.03" fill="currentColor"/><rect x="110.29" y="0" width="22.06" height="88.24" rx="11.03" fill="currentColor"/><rect x="147.06" y="0" width="22.06" height="58.82" rx="11.03" fill="currentColor"/></svg>';
  const knapp = (id, navn, klasse="row") => `<button type="button" class="${klasse}" data-side="${id}">${navn}</button>`;
  const konto = soknad ? '<div class="kontovalg">Har du ikke konto? <button type="button" data-side="soknad">Be om konto</button></div>' : "";
  const ikon = (d) => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
  return `<!doctype html><html lang="nb" class="apple"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover,interactive-widget=resizes-content">
<meta name="theme-color" media="(pointer:coarse)" content="#304551">
<meta name="robots" content="noindex"><title>${tittel}</title><style>${stil}</style>
<body data-start="${start}"><main id="main"><header>
<div id="merke" class="brand">${logo}SKJOLD</div>
<button id="tilbake" type="button" class="circle" aria-label="Tilbake" hidden>${ikon("m15 4-8 8 8 8")}</button>
<button id="valg" ${epostLenke ? "" : "hidden"} type="button" class="circle" aria-label="Meny">${ikon("M4 8h16M4 16h16")}</button>
</header><section><article>
<div id="start">
<h1>${epostLenke ? "Velkommen til<br>"+tjeneste : tittel}</h1>
<p>${tekst}</p>
<button type="button" id="pk" class="primary" data-to="cloud" title="Logg inn med passkey">${logo}${epostLenke ? "Logg inn med Skjold" : "Logg inn med passkey"}</button>
<div ${epostLenke ? "" : "hidden"}><div class="divider">eller logg inn med</div>
<div class="options">
<button id="nøkkel" class="choice">${ikon("M13 14a6 6 0 1 0-3-3L2 19v3h4v-3h3v-2h1z M16 7h.1")}Passkey</button>
${knapp("qr",ikon("M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h3v3h4m-7 0v4h3m4 0h.01M21 14h.01")+"QR-kode","choice")}
<button type="button" id="pa" class="choice">${ikon("M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3M12 15v2")}Passord</button>
</div>${knapp("reset","Glemt passordet?","link")}${konto}</div>
</div>
<div id="metode" hidden><h1>Logg inn med Skjold</h1>
<button id="brukpk" class="primary">Logg inn med passkey</button>
${knapp("qr","QR-kode")}${knapp("passord","Brukernavn og passord")}
${epostLenke ? `<a class="row" href="${epostLenke}">Logg inn med e-postkode</a>` : ""}${konto}</div>
<form id="soknad" hidden><h1>Be om konto</h1>
<p>Oppgi e-postadressen din. Du får en invitasjon når administratoren godkjenner søknaden.</p>
<label>E-postadresse<input required type="email" id="soker" maxlength="254" autocomplete="email" placeholder="navn@eksempel.no"></label>
<div id="skyv" aria-hidden="true"><div id="spor"><span>Skyv for å sende</span><i>${ikon("M4 12h16m-7-7 7 7-7 7")}</i></div></div>
<button type="submit" id="sendSoknad" class="primary">Send søknad</button></form>
<div id="sendt" hidden><h1>Søknad sendt</h1><p>Hvis adressen er ny, får du en invitasjon når administratoren godkjenner søknaden.</p>${knapp("start","Til innlogging","primary")}</div>
<div id="meny" hidden><h1>Innlogging</h1>
${knapp("metode",logo+"Logg inn med Skjold","primary")}
${epostLenke ? `<a class="row" href="${epostLenke}">${ikon("M3 5h18v14H3z M3 6l9 7 9-7")}Logg inn med e-postkode</a>` : ""}
${knapp("reset",ikon("M6 10h12v11H6z M8 10V7a4 4 0 0 1 8 0v3")+"Glemt passordet?")}
${konto}</div>
<div id="qr" hidden><h1>Skann med telefonen</h1>
<p>Skann koden med telefonen. Velg samme kode i Skjold Musikk. I nettleseren skriver du inn sifrene. Koden gjelder i to minutter.</p>
<svg id="ruter" class="qr" style="background:white;aspect-ratio:1" role="img" aria-label="Skann med telefonens kamera"></svg>
<b id="sifre" class="center" style="display:block;margin:10px;font-size:20px;letter-spacing:2px"></b>
<button class="primary" id="bekreftQr" hidden></button><button class="primary" id="nyQr" hidden>Hent ny QR-kode</button>
<button id="hybrid" class="link">Bruk passkey fra en annen enhet</button>${konto}</div>
<form id="pf"><div id="passord" hidden><h1>Logg inn med passord</h1>
<label>Brukernavn eller e-post<input id="bn" name="username" autocomplete="username webauthn" required autocapitalize="none" spellcheck="false"></label>
<label>Passord<input id="pw" name="password" type="password" autocomplete="current-password" maxlength="200" required></label>
<button class="primary">Logg inn</button><small id="pv" role="alert"></small>
${knapp("reset","Glemt passordet?","link")}${konto}</div></form>
<div id="hjelp" hidden><h1>Slik får du nytt passord</h1>
<p>1. Oppgi e-postadressen til Skjold-kontoen din.</p><p>2. Skriv inn koden fra Skjold innen 10 minutter.</p><p>3. Velg nytt passord og logg inn igjen. Totrinnsbekreftelsen beholdes.</p>
${knapp("reset","Tilbakestill passord","primary")}</div>
<form id="reset" hidden><div class="step">Nytt passord · 1 av 3</div><h1>Glemt passordet?</h1>
<p>Vi sender en kode hvis Skjold-kontoen har et passord. Lokale serverpassord endres i tjenesten.</p>
<label>E-postadresse<input id="adresse" type="email" autocomplete="email" required maxlength="254"></label>
<button class="primary">Send kode</button>${knapp("hjelp","Slik får du nytt passord","link")}</form>
<form id="sjekk" hidden><div class="step">Nytt passord · 2 av 3</div><h1>Sjekk e-posten</h1>
<p>Bruk den siste koden sendt til <b id="postadresse"></b>. Koden gjelder i 10 minutter.</p>
<label>Sekssifret kode<input id="kode" autocomplete="one-time-code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required></label>
<button class="primary">Bekreft kode</button>${knapp("mangler","Har du ikke fått koden?","link")}${knapp("reset","Endre e-postadresse","link")}</form>
<div id="mangler" hidden><h1>Mangler du koden?</h1><p>Sjekk søppelposten og e-postadressen. Vent minst 45 sekunder før du ber om en ny kode.</p>
${knapp("reset","Be om en ny kode","primary")}${knapp("start","Velg en annen metode","link")}</div>
<form id="nytt" hidden><div class="step">Nytt passord · 3 av 3</div><h1>Velg nytt passord</h1>
<p>Bruk minst 10 tegn. Du må logge inn igjen på enhetene dine.</p>
<label>Nytt passord<input type="password" id="ny" autocomplete="new-password" minlength="10" maxlength="200" required></label>
<label>Gjenta passordet<input type="password" id="gjenta" autocomplete="new-password" minlength="10" maxlength="200" required></label>
<button class="primary">Lagre nytt passord</button></form>
<div id="ferdig" hidden><h1>Passordet er endret</h1><p>Logg inn igjen med det nye passordet.</p>${knapp("passord","Til innlogging","primary")}</div>
<button class="link" id="el" type="button" style="display:none"></button>
<a class="b" id="vi" href="${neste}" style="display:none">Fortsett</a>
<small id="f" role="status"></small>
</article></section></main>
<script>${js}
const sider=['start','soknad','sendt','meny','qr','passord','reset','sjekk','nytt','mangler','hjelp','ferdig','metode'];
let side='start',historikk=[],billett='',adresse='',venter=false;
let qrAktiv=null;
async function visQr(){
 const forsok=qrAktiv={};
 $('bekreftQr').hidden=true;$('nyQr').hidden=true;
 $('ruter').replaceChildren();$('sifre').textContent='Henter QR-kode …';
 try{
  const {id,hemmelig,kode,bilde}=await p('/api/inn/qr/start',{});
  if(qrAktiv!==forsok)return;
  const svg=$('ruter'), sti=document.createElementNS(svg.namespaceURI,'path');
  svg.setAttribute('viewBox','0 0 '+bilde.n+' '+bilde.n);
  sti.setAttribute('d',bilde.d);svg.append(sti);$('sifre').textContent=kode.slice(0,3)+' '+kode.slice(3);
  for(let i=0;i<42;i++){
   await new Promise(ok=>setTimeout(ok,3000));
   if(qrAktiv!==forsok)return;
   const svar=await p('/api/inn/qr/status',{id,hemmelig});
   if(qrAktiv!==forsok)return;
   if(svar.venter)continue;
   $('sifre').textContent='Telefonen har godkjent';
   const knapp=$('bekreftQr');
   knapp.hidden=false;knapp.disabled=false;
   knapp.textContent='Fortsett som '+svar.konto;
   knapp.onclick=async()=>{
    knapp.disabled=true;
    try{await p('/api/inn/qr/fullfor',{id,hemmelig});videre()}
    catch(e){m.textContent=e.message;$('nyQr').hidden=false}
   };
   return;
  }
  throw Error('QR-koden er utløpt.');
 }catch(e){
  if(qrAktiv!==forsok)return;
  $('ruter').replaceChildren();$('sifre').textContent='';m.textContent=e.message;$('nyQr').hidden=false;
 }
}
$('nyQr').onclick=()=>{m.textContent='';visQr()};
// Samme form og nettverkskall for skyving, tastatur og vanlig trykk.
const spor=$('spor'), handtak=spor.querySelector('i'), soknadForm=$('soknad');
let drag=null;
function vibrer(ms){try{navigator.vibrate?.(ms)}catch{}}
function nullstillSkyv(){
 drag=null;
 spor.removeAttribute('data-drar');spor.removeAttribute('data-klar');
 spor.style.removeProperty('--x');spor.style.removeProperty('--synlig');
}
if(window.PointerEvent && soknadForm.requestSubmit){
 soknadForm.classList.add('medSkyv');
 spor.onpointerdown=e=>{
  if(e.clientX-spor.getBoundingClientRect().left>60&&!handtak.contains(e.target))return;
  if(venter||drag||!e.isPrimary||e.button!==0)return;
  if(!$('soker').reportValidity())return;
  spor.setPointerCapture(e.pointerId);
  drag={id:e.pointerId,x:e.clientX,bredde:spor.clientWidth-handtak.offsetWidth-10,klar:false};
  spor.setAttribute('data-drar','');vibrer(8);
 };
 spor.onpointermove=e=>{
  if(!drag||drag.id!==e.pointerId||drag.bredde<=0)return;
  const x=Math.min(drag.bredde,Math.max(0,e.clientX-drag.x)),andel=x/drag.bredde;
  spor.style.setProperty('--x',x+'px');
  spor.style.setProperty('--synlig',Math.max(0,1-andel*2.5));
  const klar=andel>=.92;
  if(klar&&!drag.klar)vibrer(16);
  drag.klar=klar;spor.toggleAttribute('data-klar',klar);
 };
 spor.onpointerup=e=>{
  if(!drag||drag.id!==e.pointerId)return;
  spor.onpointermove(e);
  const send=drag.klar&&side==='soknad'&&!venter;
  nullstillSkyv();
  if(send)soknadForm.requestSubmit($('sendSoknad'));
 };
 spor.onlostpointercapture=spor.onpointercancel=nullstillSkyv;
 window.addEventListener('blur',nullstillSkyv);
}
function vis(n,retur=false){
 if(venter||!sider.includes(n))return;
 nullstillSkyv();
 if(ac)ac.abort();
 k.disabled=false;
 if(n==='start'||n==='ferdig')historikk=[];
 else if(!retur&&n!==side)historikk.push(side);
 if(billett&&n!=='nytt'&&n!=='meny'){$('nytt').reset();billett='';historikk=historikk.filter(id=>id!=='nytt');}
 if(n==='reset'){$('sjekk').reset();billett='';}
 if(side==='passord')$('pw').value='';
 qrAktiv=null;side=n;
 for(const id of sider)$(id).hidden=id!==n;
 m.textContent='';$('pv').textContent='';el.style.display='none';
 $('merke').hidden=n!=='start';$('tilbake').hidden=n==='start';
 $('valg').ariaLabel=n==='meny'?'Lukk meny':'Meny';
 document.body.className=n==='start'?'':'inner recovery';
 const h=$(n).querySelector('h1');h.tabIndex=-1;h.focus({preventScroll:true});
 document.querySelector('main').scrollTop=0;window.scrollTo(0,0);
 if(n==='qr')visQr();
}
function tilbake(){if(!venter)vis(historikk.pop()||'start',true)}
$('tilbake').onclick=tilbake;
$('valg').onclick=()=>side==='meny'?tilbake():vis('meny');
document.onkeydown=e=>{if(e.key==='Escape')tilbake()};
for(const knapp of document.querySelectorAll('[data-side]'))knapp.onclick=()=>vis(knapp.dataset.side);
pa.onclick=()=>vis('passord');
k.onclick=()=>$('valg').hidden?inn():vis('metode');
$('nøkkel').onclick=$('brukpk').onclick=()=>inn();
$('hybrid').onclick=()=>inn(undefined,true);
el.onclick=()=>inn(eldre);
for(const form of document.forms)form.onsubmit=async e=>{
 e.preventDefault();
 if(venter)return;
 const send=form.querySelector('button');
 venter=send.disabled=true;
 if(ac)ac.abort();
 m.textContent='';
 let neste='';
 try{
  if(form.id==='pf'){
   await p('/api/inn/passord',{bruker:bn.value,passord:$('pw').value});
   videre();
  }else if(form.id==='soknad'){
   nullstillSkyv();spor.querySelector('span').textContent='Sender …';
   await p('/api/inn/soknad',{epost:$('soker').value});
   form.reset();neste='sendt';
  }else if(form.id==='reset'){
   adresse=$('adresse').value.trim();
   await p('/api/inn/reset/send',{epost:adresse});
   $('postadresse').textContent=adresse;neste='sjekk';
  }else if(form.id==='sjekk'){
   const svar=await p('/api/inn/reset/kode',{epost:adresse,kode:$('kode').value});
   billett=svar.billett;$('kode').value='';historikk=['start'];neste='nytt';
  }else if(form.id==='nytt'){
   if($('ny').value!==$('gjenta').value)throw new Error('Passordene er ikke like.');
   await p('/api/inn/reset/lagre',{epost:adresse,billett,passord:$('ny').value});
   bn.value=adresse;neste='ferdig';
  }
 }catch(err){m.textContent=err.message;m.scrollIntoView({block:'nearest'})}
 finally{spor.querySelector('span').textContent='Skyv for å sende';venter=send.disabled=false;if(neste)vis(neste)}
};
const start=document.body.dataset.start;
if(start!=='start')vis(start);
else if(window.PublicKeyCredential){if(A)inn();else betinget();}
const viewport=window.visualViewport, main=$('main')
let frame
function fit(){
cancelAnimationFrame(frame)
frame=requestAnimationFrame(()=>{
const height=viewport?.height||innerHeight
const root=document.documentElement
root.style.setProperty('--visible',height+'px')
root.style.setProperty('--offset',(viewport?.offsetTop||0)+'px')
const field=document.activeElement
const editing=field?.matches('input,select')
root.classList.toggle('compact',height<560||!!(editing&&height<720)||height<innerHeight-100)
if(!editing||!main.contains(field)||main.scrollHeight<=main.clientHeight)return
const box=main.getBoundingClientRect()
const top=(field.closest('label')||field.closest('.field')||field).getBoundingClientRect().top-10
const bottom=field.getBoundingClientRect().bottom+12
const submit=field.form?.querySelector('.primary')?.getBoundingClientRect().bottom
const end=submit&&submit+12-top<=box.height?submit+12:bottom
if(top<box.top)main.scrollTop+=top-box.top
else if(end>box.bottom)main.scrollTop+=end-box.bottom
})
}
for(const event of ['resize','scroll'])viewport?.addEventListener(event,fit)
window.addEventListener('resize',fit)
document.addEventListener('focusin',fit)
document.addEventListener('focusout',fit)
fit()

</script></body></html>`;
}
