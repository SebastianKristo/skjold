import type { Film } from './Kino';
export function matches(f: Film, q: string) {
  let s = q
    .toLowerCase()
    .trim()
    .replace(/-(?=filmer|serier)/g, ' ');
  if (/90-tallet/.test(s) && (f.year < 1990 || f.year >= 2000)) return false;
  const max = s.match(/(?:under|mindre enn) (\d+)/);
  if (max && (!f.min || f.min >= +max[1])) return false;
  if (/usett|ikke har sett/.test(s) && f.played) return false;
  if (/norsk tekst/.test(s) && f.sub !== !s.includes('mangler')) return false;
  if (/filmer/.test(s) && f.ep) return false;
  if (/serier/.test(s) && !f.ep) return false;
  s = s.replace(
    /(under|mindre enn) \d+ *(minutter|min)?|90-tallet|jeg ikke har sett|usette?|mangler norsk tekst|norsk tekst|filmer|serier|\b(fra|med|på|dolby|per|episode)\b/g,
    ' ',
  );
  return s.split(/\s+/).every((w) => [f.title, f.genre, f.year, ...f.badges].join(' ').toLowerCase().includes(w));
}
