// Samme stilark i QR-svaret og kontosidens valg av andre faktor.
export const bekreftStil = `
@font-face{font-family:Fjord;src:url(/api/inn/sora-latin-400-normal.woff2);font-display:swap}
@font-face{font-family:Fjord;src:url(/api/inn/sora-latin-600-normal.woff2);font-weight:600;font-display:swap}
.bekreft{
 --natt:#021316;--lys:#fff;--rav:#f0c46a;--oker:#d9a441;--blekk:#0b0b0c;
 --tekst:var(--lys);--demp:#c6d6d7;--gull:var(--rav);--kant:hsl(180 80% 95% / .2);
 --glass:hsl(185 28% 50% / .14);--handling:linear-gradient(112deg,var(--rav),var(--oker));
 --bredde:440px;--luft:clamp(20px,6vw,68px);
 position:relative;isolation:isolate;color:var(--tekst);font:15px/1.5 Fjord,system-ui,sans-serif;
 min-height:100vh;min-height:100dvh;display:flex;flex-direction:column;align-items:center;
 padding:max(26px,env(safe-area-inset-top)) var(--luft) max(25px,env(safe-area-inset-bottom));
 overflow-wrap:anywhere;color-scheme:dark;background:var(--natt)
}
.bekreft,.bekreft *{box-sizing:border-box}
.bekreft:before{content:"";position:fixed;inset:0;z-index:-1;background:linear-gradient(#02131655,transparent 13%,#021316c9 37%,#021316f2 63%,var(--natt) 95%),url(/api/inn/fjord.jpg) center top/cover}
.bekreft .merke{display:flex;align-items:center;gap:11px;font-size:17px;font-weight:600;letter-spacing:2px;text-shadow:0 1px 5px #0005;align-self:start}
.bekreft .merke i{display:block;width:4.5px;border-radius:4px;background:var(--blekk)!important}
.bekreft .merke i:nth-child(3){background:var(--rav)!important}
.bekreft .merke span{display:flex;gap:3.3px;align-items:start;height:28px}
.bekreft article{width:min(100%,var(--bredde));margin-top:auto;padding-top:35px}
.bekreft h1{font:600 clamp(30px,8.4vw,41px)/1.13 Fjord,sans-serif;letter-spacing:-.05em;margin:0 0 14px;text-wrap:balance}
.bekreft p{margin:0 0 21px;color:var(--demp);line-height:1.55}
.bekreft button,.bekreft input,.bekreft .hoved{font:inherit;color:inherit;width:100%;margin:0;border:1px solid var(--kant);background:var(--glass);border-radius:18px;min-height:52px;padding:12px 16px}
.bekreft button,.bekreft .hoved{display:flex;align-items:center;justify-content:center;cursor:pointer;text-decoration:none;font-weight:600;border-radius:40px}
.bekreft .hoved{background:var(--handling);color:var(--blekk);border:0;font-size:16px;min-height:54px}
.bekreft .valg,.bekreft form:not([hidden]){display:grid;gap:12px}
.bekreft .valg button{border-radius:20px;gap:14px;text-align:left;min-height:78px;padding:16px;backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px)}
.bekreft .valg span{flex:1}
.bekreft .valg b{display:block;line-height:1.35;font-weight:600}
.bekreft .valg small{display:block;color:var(--demp);font-weight:400;font-size:13px;margin-top:3px}
.bekreft svg{width:23px;height:23px;flex-shrink:0;stroke:var(--gull);fill:none;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
.bekreft .valg svg:last-child{width:16px;stroke:var(--demp)}
.bekreft :focus-visible{outline:2px solid var(--gull);outline-offset:3px}
.bekreft button:not(:disabled):hover{filter:brightness(1.16);border-color:var(--gull)}
.bekreft button:active{transform:scale(.986)}
.bekreft button:disabled{opacity:.6;cursor:default}
.bekreft .hjelp{font-size:13px;margin:20px 0 0;text-align:center;color:var(--demp)}
.bekreft .hjelp summary{color:var(--gull);cursor:pointer;padding:11px;list-style:none;font-weight:600;font-size:14px}
.bekreft .hjelp summary::-webkit-details-marker{display:none}
.bekreft label{font-size:14px;font-weight:600}
.bekreft input{font-size:22px;letter-spacing:.22em;text-align:center;font-variant-numeric:tabular-nums;min-width:0;caret-color:var(--gull);scroll-margin-block:24px 165px}
.bekreft input::placeholder{color:hsl(180 15% 90% / .55)}
.bekreft .fakta{padding:5px 16px;border:1px solid var(--kant);background:var(--glass);border-radius:20px;margin:0 0 22px;backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px)}
.bekreft .fakta div{display:flex;align-items:center;gap:14px;padding:11px 0}
.bekreft .fakta div+div{border-top:1px solid var(--kant)}
.bekreft .fakta span{flex:1;font-size:14px}
.bekreft .fakta small{display:block;color:var(--demp);font-size:12px}
.bekreft .feil{display:block;margin:14px 0 0;color:#ffb8a7}
.bekreft .feil:empty{display:none}
.bekreft .tall{color:var(--gull);font-size:68px;font-weight:600;line-height:1.3}
.bekreft .venter{display:flex;flex-direction:column;align-items:center;text-align:center;gap:14px;color:var(--demp)}
.bekreft .venter button{margin-top:12px}
.bekreft .tilbake{color:var(--gull);background:transparent;border:none}
.bekreft .tilbake:not(.hoved){min-height:44px}
@media(min-width:740px){.bekreft{align-items:flex-start;padding-bottom:7vh}}
@media(min-width:940px) and (orientation:landscape){
 .bekreft{padding-top:40px;align-items:flex-end;padding-right:7vw}
 .bekreft:before{background:linear-gradient(90deg,transparent 24%,#02131655 41%,var(--natt) 61%),url(/api/inn/fjord.jpg) left 16%/61% auto no-repeat}
 .bekreft article{margin:auto 0;width:min(38vw,var(--bredde))}
 .bekreft .merke{font-size:20px}
}
@media(max-height:760px){.bekreft{padding-block:18px}.bekreft article{padding-top:22px}.bekreft .fakta div{padding:7px 0}.bekreft .valg button{padding:12px}.bekreft .hjelp{margin-top:6px}}
@media(max-height:620px){.bekreft article{padding-top:14px}.bekreft h1{font-size:27px}.bekreft p,.bekreft .fakta{margin-bottom:13px}.bekreft .fakta div{padding:5px 0}.bekreft form:not([hidden]){gap:8px}}
.bekreft:after{content:"";flex:none;height:var(--tastatur,0px)}
@media(max-height:650px){
 .bekreft:before{filter:brightness(.53)}
 .bekreft{padding-block:12px}
 .bekreft input,.bekreft button,.bekreft .hoved{padding-block:9px;min-height:46px}
 .bekreft .valg button{min-height:60px;padding:10px 12px}
 .bekreft h1{font-size:clamp(23px,7vw,29px);margin-bottom:9px}
 .bekreft .fakta{padding-block:2px}
 .bekreft .fakta div{padding-block:4px}
 .bekreft .hjelp summary{padding:7px}
}
@media(min-width:940px) and (orientation:landscape){.bekreft:after{display:none}}
`;

export function qrRamme(tittel, innhold) {
  return `<!doctype html><html lang="nb"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,interactive-widget=resizes-content"><title>${tittel} · Skjold</title>
<style>body{margin:0}${bekreftStil}</style></head><body><main class="bekreft">
<div class="merke"><span aria-hidden="true">${[14.7,22,28,22,14.7].map(h => '<i style="height:'+h+'px"></i>').join('')}</span>SKJOLD</div>
<article><h1>${tittel}</h1>${innhold}</article></main></body></html>`;
}

export function qrFakta(konto, enhet, sted) {
  const rad = (navn, verdi, ikon) => `<div><svg aria-hidden="true" viewBox="0 0 24 24"><path d="${ikon}"/></svg><span><small>${navn}</small>${verdi}</span></div>`;
  return `<div class="fakta">${rad("Skjold-konto", konto, "M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21a8 7 0 0 1 16 0")}
  ${rad("Enhet", enhet, "M4 5h16v12H4zM2 20h20")}${sted ? rad("Omtrentlig sted", sted, "M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0") : ""}</div>`;
}
