// Et spørsmål uten nytt motiv bruker bare kildene i det umiddelbart foregående svaret.
export function mediaIntent(text) {
  const t = String(text).trim().replace(/[?!.]+$/, '').toLowerCase();
  if (/\b(skapt reaksjoner|fått kritikk|skapt debatt)\b/.test(t)) return 'search';
  if (!/\b(bilde[rt]?|foto|lenke[nr]?|link(?:er)?|kilde(?:r|ne|n)?)\b/.test(t)) return '';
  if (/\b(?:bilde[rt]?|foto|lenke[nr]?|link(?:er)?|kilde(?:r|ne|n)?)\s+(?:av|til|om|på|for) (?!den$|det$|dette$|ham$|henne$|dem$).+/.test(t)) return 'search';
  return /\b(vis|vise|har du|få|send|hvor er)\b/.test(t) || /^(bilder?|lenker?|linker?|kilder?)$/.test(t) ? 'previous' : '';
}
