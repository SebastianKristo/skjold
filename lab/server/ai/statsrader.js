// Én fast offentlig adresse. Verken spørsmål eller samtalehistorikk sendes til kilden.
export const membersUrl = 'https://www.regjeringen.no/no/om-regjeringa/noverande/regjeringensmedlemmer/id543170/';

export function offices(question) {
  const q = question.slice(0, 301).toLowerCase().replace(/\s+/g, ' ').trim();
  if (q.length > 300 || !/\b(norge|norges|norsk[ea]?)\b/.test(q) || !/^hvem (?:er|ble|har blitt) /.test(q)) return null;
  const parts = q.replace(/- og /g, '-og-').split(/,?\s+og\s+|,\s*/);
  if (parts.length > 5) return null;
  const roles = [];
  for (const part of parts) {
    const role = part.replace(/^(?:hvem )?(?:er |ble |har blitt )?/, '')
      .replace(/^(?:(?:nylig|akkurat|nettopp|nå|den|ny|nye|norske|norsk|norges|dagens) )+/, '')
      .replace(/(?: i norge| nå| i dag| for norge| i norge nå| i norge i dag)?[?!.]*$/, '')
      .replace(/ministeren$/, 'minister').replaceAll('-og-', '- og ');
    if (!/^(?:[a-zæøå]+- og )?[a-zæøå]+minister$/.test(role)) return null;
    roles.push(role);
  }
  return [...new Set(roles)];
}

export function members(html, roles, plain) {
  const found = new Map();
  for (const block of html.split(/<h2\b/i).slice(1)) {
    const head = block.split(/<\/h2>/i)[0];
    const path = head.match(/href="(\/no\/dep\/[a-z0-9/-]+\/)"/i)?.[1];
    const date = plain(block.slice(0, 5000)).match(/Tiltrådte:\s*(\d\d\.\d\d\.\d{4})/i)?.[1];
    if (!path || !date) continue;
    const title = plain('<h2' + head);
    const match = title.match(/^(.+?minister) ([\p{L} .’-]+?)(?: \([A-Za-zÆØÅæøå]+\))?$/u);
    if (!match) continue;
    const office = match[1].toLowerCase();
    const aliases = [office, office.replace(/- og .+$/, 'minister'), office.split('- og ').at(-1)];
    for (const role of roles) {
      if (!aliases.includes(role)) continue;
      if (found.has(role)) return [];
      found.set(role, { title, url: new URL(path, membersUrl).href, source: 'Regjeringen',
        snippet: match[2] + ' er ' + office + ' i Norge og tiltrådte ' + date + '.' });
    }
  }
  return roles.length === found.size ? roles.map(role => found.get(role)) : [];
}
