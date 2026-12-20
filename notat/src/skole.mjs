export const typer = { forelesning: 'Forelesning', notat: 'Notat', øving: 'Øving', eksamen: 'Eksamen' };
export const ikoner = { skole: '🎓', fag: '📚', forelesning: '📖', notat: '📝', øving: '✏️', eksamen: '📅' };
export const semester = (dato = new Date()) => (dato.getMonth() < 6 ? 'Vår ' : 'Høst ') + dato.getFullYear();

export function oversikt(pages, rot) {
  const fag = [], poster = new Map();
  for (const [id, p] of Object.entries(pages)) {
    if (!p?.skole || p.trashed || p.arkivert) continue;
    if (p.parent === rot && p.skole.type === 'fag') fag.push(id);
    if (typer[p.skole.type]) {
      if (!poster.has(p.parent)) poster.set(p.parent, []);
      poster.get(p.parent).push(id);
    }
  }
  const iFag = id => poster.get(id) || [];
  const frister = ids => ids.flatMap(iFag).filter(id => pages[id].skole.frist && !pages[id].skole.ferdig)
    .sort((a,b) => pages[a].skole.frist.localeCompare(pages[b].skole.frist));
  return { fag, iFag, frister };
}

// Et nytt semester uten fag skal ikke skjule fag som allerede er lagt inn.
export function velgSemester(perioder, valgt, medFag, nå = semester()) {
  if (perioder.includes(valgt)) return valgt;
  const aktive = perioder.filter(t => medFag.has(t));
  return aktive.includes(nå) ? nå : aktive[0] || perioder[0];
}

// Vanlige Notes-blokker slik at kapitlene kan flyttes, redigeres og eksporteres.
export function kapittel(uid, nummer) {
  const cg = uid();
  return [
    { type:'h2', text:'Kapittel ' + nummer },
    { type:'h3', text:'Begreper', cg, ci:0, cw:.35 },
    { type:'p', hint:'Begrep og betydning', cg, ci:0 },
    { type:'callout', icon:'❓', hint:'Spørsmål', cg, ci:0 },
    { type:'h3', text:'Notater', cg, ci:1, cw:.65 },
    { type:'p', hint:'Skriv notater her …', cg, ci:1 },
    { type:'h3', text:'Oppsummering' },
    { type:'callout', icon:'📌', hint:'Hva vil du huske?' }
  ].map(b => ({ id:uid(), text:'', ...b }));
}

export function startblokker(type, uid) {
  if (type !== 'forelesning') return [{ id:uid(), type:'p', text:'' }];
  return [{ id:uid(), type:'callout', text:'', icon:'💡', hint:'Hovedpoenget i forelesningen' }, ...kapittel(uid,1)];
}

// Bare øvinger og eksamener inngår i fremdriften.
export function fremdrift(pages, ids) {
  const oppgaver = ids.map(k => pages[k].skole).filter(s => ['øving','eksamen'].includes(s.type));
  const ferdig = oppgaver.filter(s => s.ferdig).length;
  return { ferdig, totalt:oppgaver.length, prosent:oppgaver.length ? Math.round(100*ferdig/oppgaver.length) : null };
}

export function skoledager(dato, måned) {
  const d = new Date(dato);
  d.setHours(12,0,0,0);
  if (måned) d.setDate(1);
  const start = (d.getDay()+6)%7;
  const antall = måned ? 7*Math.ceil((start+new Date(d.getFullYear(),d.getMonth()+1,0).getDate())/7) : 7;
  d.setDate(d.getDate()-start);
  return Array.from({length:antall}, (_,i) => new Date(d.getFullYear(),d.getMonth(),d.getDate()+i,12));
}
