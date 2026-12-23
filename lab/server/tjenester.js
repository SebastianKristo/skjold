import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const rolle = process.env.SKJOLD_APP || '';
if (rolle && !['kalender','finans'].includes(rolle)) throw Error('Ukjent tjeneste');
const fil = join(process.env.DATA_DIR || './data', 'tjenester.json');
const adresser = !rolle && existsSync(fil) ? JSON.parse(readFileSync(fil, 'utf8')) : {};
for (const url of Object.values(adresser)) {
  const u = new URL(url);
  if (u.origin !== url || !['https:', 'http:'].includes(u.protocol)) throw Error('Ugyldig tjenesteadresse');
}

export function aktiv(navn) {
  return rolle ? rolle === navn : !Object.hasOwn(adresser, navn);
}
export function tjenesteRuter(app = rolle, flyttet = adresser) {
  return async (c, next) => {
    const p = c.req.path;
    const modul = /^\/(finans|api\/(receipts|finans|boliger|finance))(\/|$)/.test(p) ? 'finans'
      : /^\/(kalender|api\/(kalender|birthdays|dates|famcal51))(\/|$)/.test(p) ? 'kalender' : '';
    if (!app) {
      if (!modul || !flyttet[modul]) return next();
      if (c.req.method === 'GET' && p === '/finans/lab')
        return c.redirect(flyttet.finans + p);
      if (c.req.method === 'GET' && [('/'+modul),('/'+modul+'/')].includes(p))
        return c.redirect(flyttet[modul] + '/' + modul + '/');
      return c.json({ error: 'Bruk den nye serveradressen', server: flyttet[modul] }, 410);
    }
    if (p === '/api/discovery' && c.req.method === 'GET') return next();
    if (p === '/') return c.redirect('/'+app+'/');
    if (modul) return modul === app ? next() : c.notFound();
    if (/^\/(assets|login|logout|app-auth|vendor|icons|sw\.js|starting\.html|manifest\.webmanifest|favicon\.ico|healthz|api\/(setup|auth|state|ui|me|apps|ai|users|health|ready|config|logo|version|moduler|glimt|profiles|search-history))(\/|$)/.test(p)) return next();
    return c.notFound();
  };
}

// Den delte installasjonen beholder lokale moduler og bruker de to videresendingene.
// Filtrer først etter vanlig tilgangskontroll. Innstillinger og lagrede data beholdes.
export function labMeny(liste, flyttet = adresser) {
  if (!flyttet.kalender || !flyttet.finans) return liste;
  const rekkefolge = ['oversikt', 'skjold', 'nyheter', 'media', 'bibel', 'sporing', 'gjoremal', 'kalender', 'finans', 'chat'];
  const moduler = rekkefolge.map(id => liste.moduler.find(m => m.id === id)).filter(Boolean)
    .map(m => m.id === 'bibel' ? { ...m, rute: '#/bibel', aliaser: [] } : m);
  const toppmeny = moduler.map(m => m.id);
  return { ...liste, deltLab: true, moduler, toppmeny,
    bunnmeny: ['oversikt', 'kalender', 'finans'].filter(id => toppmeny.includes(id)),
    grupper: liste.grupper.filter(g => moduler.some(m => m.gruppe === g.id)) };
}

// Den gamle standardmenyen skal heller ikke vises mens klienten henter tilgangene.
export function labSkall(html, flyttet = adresser) {
  if (!flyttet.kalender || !flyttet.finans) return html;
  return html.replace(/(<nav class="(?:pillnav|bottomnav)"[^>]*>)[\s\S]*?<\/nav>/g, '$1</nav>');
}
