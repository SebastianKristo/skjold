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
