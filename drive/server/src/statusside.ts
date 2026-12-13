/**
 * Skjold-statussiden: en pen side i stedet for rå JSON når en nettleser treffer en tjeneste som bytter server,
 * oppdaterer, har vedlikehold eller ikke svarer. API-kall og apper får fortsatt JSON.
 *
 * Denne fila er LAGET av scripts/statusside/lag-statusside.mjs. Ikke endre kopien; endre malen og kjør skriptet.
 * Se docs/statusside.md.
 */

export type StatusVariant = 'bytter' | 'oppdaterer' | 'vedlikehold' | 'nede';

export interface StatusValg {
  /** Tjenesten: musikk, media, bilder, drive, kontor, skriv, notat, glimt, stack, backup eller lab. */
  tjeneste: string;
  variant: StatusVariant;
  /** Navnet som vises, f.eks. «Skjold Musikk». Standard: fra tjenesten. */
  navn?: string;
  tittel?: string;
  tekst?: string;
  /** Sekunder før siden sjekker igjen (dobles litt for hvert forsøk, maks 60). */
  sekunder?: number;
  /** Adresse siden sjekker (same origin). Standard: siden selv. */
  helse?: string;
  /** Vedlikehold: når det er ferdig (ISO-tid eller millisekunder), gir nedtelling. */
  slutt?: string | number | Date;
  /** Referanse som vises nederst og står i loggen. Standard: ny tilfeldig. */
  ref?: string;
}

const MAL = "<!doctype html>\n<html lang=\"nb\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1, viewport-fit=cover\">\n<meta name=\"color-scheme\" content=\"dark light\">\n<meta name=\"theme-color\" content=\"#0B0B0C\" media=\"(prefers-color-scheme: dark)\">\n<meta name=\"theme-color\" content=\"#F6F4EF\" media=\"(prefers-color-scheme: light)\">\n<meta name=\"robots\" content=\"noindex\">\n<title>{{tittel}} · {{navn}}</title>\n<noscript><meta http-equiv=\"refresh\" content=\"{{sekunder}}\"></noscript>\n<style>\n:root{--bg:#0B0B0C;--fg:#F2F2EE;--dim:rgba(242,242,238,.62);--faint:rgba(242,242,238,.38);--line:rgba(242,242,238,.12);--chip:rgba(242,242,238,.06);--gull:#D9A441;--gull2:#F0C46A;--knapp:#F2F2EE;--knapptekst:#0B0B0C;--prikk:{{farge}};--glod:.6;--aksent:#F0C46A}\n@media (prefers-color-scheme:light){:root{--bg:#F6F4EF;--fg:#141414;--dim:rgba(20,20,20,.66);--faint:rgba(20,20,20,.42);--line:rgba(20,20,20,.12);--chip:rgba(20,20,20,.05);--knapp:#141414;--knapptekst:#F6F4EF;--glod:.42;--aksent:#A5761C}}\n*{box-sizing:border-box;margin:0}\nhtml,body{height:100%}\nbody{background:var(--bg);color:var(--fg);font-family:Sora,\"Sora Variable\",system-ui,-apple-system,\"Segoe UI\",Roboto,\"Helvetica Neue\",Arial,sans-serif;-webkit-font-smoothing:antialiased;overflow-x:hidden}\n.mono{font-family:\"IBM Plex Mono\",ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}\n.glod{position:fixed;left:-10vw;right:-10vw;top:-28vh;height:70vh;pointer-events:none;background:radial-gradient(38% 55% at 30% 45%,rgba(91,96,214,.55),transparent 70%),radial-gradient(44% 60% at 70% 45%,rgba(217,164,65,.8),transparent 72%);filter:blur(30px);opacity:var(--glod);animation:pust 7s ease-in-out infinite;transform-origin:50% 0}\n@keyframes pust{0%,100%{opacity:calc(var(--glod)*.7);transform:scale(1)}50%{opacity:var(--glod);transform:scale(1.06)}}\n.side{position:relative;min-height:100%;display:flex;flex-direction:column;padding:max(22px,env(safe-area-inset-top)) max(20px,env(safe-area-inset-right)) max(20px,env(safe-area-inset-bottom)) max(20px,env(safe-area-inset-left));max-width:760px;margin:0 auto}\nheader{display:flex;align-items:center;gap:10px}\nheader svg{width:34px;height:auto;color:var(--fg)}\nheader b{font-weight:600;letter-spacing:.22em;font-size:13px}\nmain{flex:1;display:flex;flex-direction:column;justify-content:center;padding:48px 0 32px}\n.tjeneste{display:inline-flex;align-items:center;gap:10px;align-self:flex-start;padding:7px 14px 7px 8px;border:1px solid var(--line);background:var(--chip);border-radius:999px;font-size:14px;font-weight:500}\n.tjeneste .ikon{width:28px;height:28px;border-radius:9px;display:grid;place-items:center;background:var(--gull);color:#0B0B0C}\n.tjeneste .ikon svg{width:17px;height:17px}\n.status{display:inline-flex;align-items:center;gap:8px;margin-top:28px;font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:var(--dim)}\n.status i{width:8px;height:8px;border-radius:50%;background:var(--prikk);box-shadow:0 0 0 0 var(--prikk);animation:ring 2.4s ease-out infinite}\n@keyframes ring{0%{box-shadow:0 0 0 0 color-mix(in srgb,var(--prikk) 60%,transparent)}100%{box-shadow:0 0 0 10px transparent}}\nh1{margin-top:12px;font-size:clamp(40px,9vw,72px);line-height:1.02;font-weight:700;letter-spacing:-.035em}\np.tekst{margin-top:18px;max-width:34em;font-size:clamp(16px,2.4vw,18px);line-height:1.55;color:var(--dim)}\n.stolper{display:flex;align-items:flex-start;gap:7px;height:46px;margin-top:40px}\n.stolper span{width:9px;border-radius:5px;background:var(--fg);opacity:.85;animation:stolpe 1.8s ease-in-out infinite;transform-origin:50% 0}\n.stolper span:nth-child(1),.stolper span:nth-child(5){height:24px}\n.stolper span:nth-child(2),.stolper span:nth-child(4){height:36px}\n.stolper span:nth-child(3){height:46px;background:var(--gull);opacity:1}\n.stolper span:nth-child(2){animation-delay:.15s}.stolper span:nth-child(3){animation-delay:.3s}.stolper span:nth-child(4){animation-delay:.45s}.stolper span:nth-child(5){animation-delay:.6s}\n@keyframes stolpe{0%,100%{transform:scaleY(1)}50%{transform:scaleY(.45)}}\n@media (prefers-reduced-motion:reduce){.glod,.stolper span,.status i{animation:none}}\n.rad{display:flex;flex-wrap:wrap;align-items:center;gap:14px 20px;margin-top:28px}\nbutton{font:inherit;font-weight:600;font-size:16px;border:0;border-radius:999px;padding:14px 26px;background:var(--knapp);color:var(--knapptekst);cursor:pointer;min-height:48px}\nbutton:focus-visible{outline:2px solid var(--gull);outline-offset:3px}\nbutton:disabled{opacity:.6;cursor:default}\n.igjen{font-size:14px;color:var(--dim)}\n.nedtelling{margin-top:22px;font-size:15px;color:var(--fg)}\n.nedtelling span{color:var(--aksent)}\nfooter{display:flex;flex-wrap:wrap;gap:6px 18px;font-size:12px;color:var(--faint);border-top:1px solid var(--line);padding-top:14px}\n@media (max-width:520px){main{padding:36px 0 24px}button{width:100%}.rad{flex-direction:column;align-items:stretch}.igjen{text-align:center}}\n</style>\n</head>\n<body>\n<div class=\"glod\" aria-hidden=\"true\"></div>\n<div class=\"side\">\n<header>\n<svg viewBox=\"-22.06 -22.06 213.24 161.76\" aria-hidden=\"true\"><rect x=\"0\" y=\"0\" width=\"22.06\" height=\"58.82\" rx=\"11.03\" fill=\"currentColor\"/><rect x=\"36.76\" y=\"0\" width=\"22.06\" height=\"88.24\" rx=\"11.03\" fill=\"currentColor\"/><rect x=\"73.53\" y=\"0\" width=\"22.06\" height=\"117.65\" rx=\"11.03\" fill=\"#D9A441\"/><rect x=\"110.29\" y=\"0\" width=\"22.06\" height=\"88.24\" rx=\"11.03\" fill=\"currentColor\"/><rect x=\"147.06\" y=\"0\" width=\"22.06\" height=\"58.82\" rx=\"11.03\" fill=\"currentColor\"/></svg>\n<b>SKJOLD</b>\n</header>\n<main>\n<div class=\"tjeneste\"><span class=\"ikon\" aria-hidden=\"true\">{{ikon}}</span>{{navn}}</div>\n<div class=\"status mono\" role=\"status\"><i aria-hidden=\"true\"></i>{{merkelapp}}</div>\n<h1>{{tittel}}</h1>\n<p class=\"tekst\">{{tekst}}</p>\n{{nedtelling}}\n<div class=\"stolper\" aria-hidden=\"true\"><span></span><span></span><span></span><span></span><span></span></div>\n<div class=\"rad\">\n<button id=\"prov\" type=\"button\" onclick=\"location.reload()\">Prøv nå</button>\n<span class=\"igjen mono\" id=\"igjen\" aria-live=\"polite\">Prøver igjen om {{sekunder}} s …</span>\n</div>\n</main>\n<footer class=\"mono\"><span id=\"tid\">{{tid}}</span><span>Ref. {{ref}}</span></footer>\n</div>\n<script id=\"skjold-status\" type=\"application/json\">{{cfg}}</script>\n<script>\n(function(){\nvar c={};try{c=JSON.parse(document.getElementById('skjold-status').textContent)}catch(e){}\nvar vent=Math.max(2,c.sekunder||10),igjen=document.getElementById('igjen'),knapp=document.getElementById('prov'),t=vent,timer;\ntry{document.getElementById('tid').textContent=new Date(c.tid).toLocaleString('nb-NO',{dateStyle:'medium',timeStyle:'medium'})}catch(e){}\nvar slutt=c.slutt?new Date(c.slutt).getTime():0,ned=document.getElementById('ned');\nfunction nedtelling(){if(!ned||!slutt)return;var s=Math.round((slutt-Date.now())/1000);if(s<=0){ned.textContent='nå';return}var m=Math.floor(s/60),r=s%60,h=Math.floor(m/60);ned.textContent=h?h+' t '+(m%60)+' min':m?m+' min '+(r<10?'0':'')+r+' s':r+' s'}\nfunction vis(){igjen.textContent=t>0?'Prøver igjen om '+t+' s …':'Sjekker …'}\nfunction sjekk(){\nclearInterval(timer);t=0;vis();knapp.disabled=true;\nvar url=c.helse||location.href;\nfetch(url,{cache:'no-store',credentials:'same-origin',headers:{accept:c.helse?'application/json':'text/html'}}).then(function(r){\nif(r.ok||(!c.helse&&r.status<500)){location.reload();return}\nthrow 0;\n}).catch(function(){vent=Math.min(60,Math.round(vent*1.5));t=vent;knapp.disabled=false;start()});\n}\nfunction start(){vis();timer=setInterval(function(){t--;nedtelling();if(t<=0)sjekk();else vis()},1000)}\nknapp.onclick=sjekk;nedtelling();start();\n})();\n</script>\n</body>\n</html>\n";

const NAVN: Record<string, string> = {
  musikk: 'Skjold Musikk', media: 'Skjold Media', bilder: 'Skjold Bilder', drive: 'Skjold Drive', kontor: 'Skjold Kontor',
  skriv: 'Skjold Skriv', notat: 'Skjold Notat', glimt: 'Skjold Glimt', stack: 'Skjold Stack', backup: 'Skjold Backup', lab: 'Skjoldlab',
};

const s = (d: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const IKON: Record<string, string> = {
  musikk: s('<path d="M9 17V6l10-2.2v11"/><circle cx="6.5" cy="17" r="2.5"/><circle cx="16.5" cy="14.8" r="2.5"/>'),
  media: s('<rect x="3" y="5" width="18" height="14" rx="3.5"/><path d="M10.2 9.4v5.2l4.4-2.6z" fill="currentColor"/>'),
  bilder: s('<rect x="3" y="4" width="18" height="16" rx="3.5"/><circle cx="9" cy="10" r="1.7"/><path d="M4.5 17.5l4.7-4.4 3.6 3.2 2.8-2.4 4 3.6"/>'),
  drive: s('<rect x="7" y="4" width="13" height="10.5" rx="2.6"/><path d="M4 8.5v8.2A2.8 2.8 0 0 0 6.8 19.5H16"/>'),
  kontor: s('<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>'),
  skriv: s('<path d="M4 20h5L19.5 9.5a2.5 2.5 0 0 0-3.5-3.5L5.5 16.5z"/><path d="M14.5 7.5l2 2"/>'),
  notat: s('<rect x="5" y="3" width="14" height="18" rx="3"/><path d="M9 8h6M9 12h6M9 16h3"/>'),
  glimt: s('<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M18 6l-2.5 2.5M8.5 15.5L6 18"/>'),
  stack: s('<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>'),
  backup: s('<path d="M12 4a8 8 0 1 1-6.9 4"/><path d="M4 4.5l1.2 3.7 3.7-1"/><rect x="9" y="10" width="6" height="5.5" rx="1.4"/>'),
  lab: s('<path d="M9.5 3h5M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4A2 2 0 0 0 19 18l-5-9V3"/><path d="M7.5 15h9"/>'),
};
const SKJOLD = s('<path d="M6 4v7M10 4v11M14 4v15M18 4v11"/>');

const STANDARD: Record<StatusVariant, { merkelapp: string; tittel: string; tekst: string; sekunder: number; farge: string }> = {
  bytter: { merkelapp: 'Bytter server', tittel: 'Bytter server', tekst: '{navn} flyttes over til en annen server akkurat nå. Det tar vanligvis bare noen sekunder, og siden kommer tilbake av seg selv.', sekunder: 5, farge: '#D9A441' },
  oppdaterer: { merkelapp: 'Oppdaterer', tittel: 'Oppdaterer', tekst: '{navn} starter en ny versjon. Det tar som regel under et minutt. Siden lastes inn igjen når den er klar.', sekunder: 8, farge: '#F0C46A' },
  vedlikehold: { merkelapp: 'Vedlikehold', tittel: 'Vedlikehold', tekst: '{navn} er tatt ned for vedlikehold. Vi er tilbake så snart det er gjort.', sekunder: 30, farge: '#8B90F0' },
  nede: { merkelapp: 'Svarer ikke', tittel: 'Svarer ikke', tekst: '{navn} svarer ikke akkurat nå. Vi prøver igjen automatisk, så du trenger ikke gjøre noe.', sekunder: 15, farge: '#E5675A' },
};

const esc = (v: string) => v.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

/** En kort referanse uten interne detaljer, f.eks. «MUS-7F3A2C». */
export function lagRef(tjeneste = 'skjold'): string {
  const tall = Math.floor(Math.random() * 0xffffff).toString(16).toUpperCase().padStart(6, '0');
  return `${tjeneste.slice(0, 3).toUpperCase()}-${tall}`;
}

/** Hele statussiden som HTML. */
export function statusside(v: StatusValg): string {
  const std = STANDARD[v.variant] ?? STANDARD.nede;
  const navn = v.navn ?? NAVN[v.tjeneste] ?? 'Skjold';
  const sekunder = Math.max(2, Math.round(v.sekunder ?? std.sekunder));
  const ref = v.ref ?? lagRef(v.tjeneste);
  const nå = new Date();
  const slutt = v.slutt == null ? null : new Date(v.slutt);
  const sluttOk = slutt && !Number.isNaN(slutt.getTime()) && slutt.getTime() > nå.getTime();
  const cfg = JSON.stringify({ sekunder, helse: v.helse ?? null, tid: nå.toISOString(), slutt: sluttOk ? slutt.toISOString() : null }).replace(/</g, '\\u003c');
  const felt: Record<string, string> = {
    navn: esc(navn),
    tittel: esc(v.tittel ?? std.tittel),
    tekst: esc((v.tekst ?? std.tekst).replace('{navn}', navn)),
    merkelapp: esc(std.merkelapp),
    farge: std.farge,
    ikon: IKON[v.tjeneste] ?? SKJOLD,
    sekunder: String(sekunder),
    ref: esc(ref),
    tid: esc(`${nå.toISOString().slice(0, 19).replace('T', ' ')} UTC`),
    nedtelling: sluttOk ? '<p class="nedtelling">Ferdig om ca. <span id="ned" class="mono">…</span></p>' : '',
    cfg,
  };
  return MAL.replace(/\{\{(\w+)\}\}/g, (_m: string, k: string) => felt[k] ?? '');
}

/** Minste del av en forespørsel vi trenger (passer node:http, Fastify og Express). */
export interface StatusForespørsel { method?: string; url?: string; headers: Record<string, string | string[] | undefined> }
/** Minste del av et svar vi trenger (node:http ServerResponse). */
export interface StatusSvar { headersSent?: boolean; writeHead(kode: number, hoder: Record<string, string>): unknown; end(data?: string): unknown }

/**
 * Sann når forespørselen er en vanlig sidevisning i en nettleser: GET/HEAD, Accept med text/html,
 * ikke fetch fra en app (Sec-Fetch-Mode annet enn navigate) og ikke /api/ eller /rest/.
 */
export function vilHaHtml(req: StatusForespørsel): boolean {
  const metode = (req.method ?? 'GET').toUpperCase();
  if (metode !== 'GET' && metode !== 'HEAD') return false;
  const accept = String(req.headers.accept ?? '');
  if (!accept.includes('text/html')) return false;
  const modus = req.headers['sec-fetch-mode'];
  if (modus && modus !== 'navigate' && modus !== 'nested-navigate') return false;
  const sti = String(req.url ?? '/');
  return !/^\/(api|rest|v1|dav|webdav)(\/|$|\?)/.test(sti);
}

/**
 * Svarer med statussiden til nettlesere og med JSON til alle andre. `json` er det API-et svarte før.
 * Setter alltid Retry-After. Ekstra hoder (f.eks. x-skjold-node) legges på begge.
 */
export function svarStatus(req: StatusForespørsel, res: StatusSvar, kode: number, valg: StatusValg, json: unknown, hoder: Record<string, string> = {}): void {
  const std = STANDARD[valg.variant] ?? STANDARD.nede;
  const retry = String(Math.max(2, Math.round(valg.sekunder ?? std.sekunder)));
  if (vilHaHtml(req)) {
    const html = statusside(valg);
    res.writeHead(kode, { ...hoder, 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'retry-after': retry, 'x-robots-tag': 'noindex' });
    res.end((req.method ?? 'GET').toUpperCase() === 'HEAD' ? undefined : html);
    return;
  }
  res.writeHead(kode, { ...hoder, 'content-type': 'application/json; charset=utf-8', 'retry-after': retry });
  res.end(JSON.stringify(json));
}
