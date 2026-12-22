// Direkte bildeforespørsler får bilder med kilde. Spørsmål med flere oppgaver følger vanlig nettsøk.
export function directImageIntent(text) {
  const t = String(text ?? '').trim().replace(/[?!.]+$/, '');
  // Fotografen er opphavsperson, ikke motivet. Ta også høyde for «fotograg».
  const request = t.normalize('NFC').replace(/\s+/g, ' ').match(/^(?:kan du |vil du )?(?:vis(?:e)?|finn(?:e)?|send(?:e)?)\s+(?:meg\s+)?(?:(?:et|ett|en|noen|flere|et par)\s+)?(?:bilder?|foto|fotografi(?:er)?)\s+(?:som\s+)?(.+)$/iu);
  if (request) {
    const author = request[1].replace(/^(?:tatt|fotografert) av /iu, '').replace(/^fotogra[fg](?:en)?\s+/iu, '').replace(/\s+(?:har\s+tatt|tok|fotograferte)$/iu, '');
    if (/^(?:tatt av |fotografert av |fotogra[fg](?:en)? )| (?:har tatt|tok|fotograferte)$/iu.test(request[1]) &&
        /^[\p{L}][\p{L}.'’-]*(?:\s+[\p{L}][\p{L}.'’-]*){0,7}$/u.test(author) && !/^(?:jeg|du|han|hun|de|vi|den|det)$/iu.test(author)) {
      const multiple = /\b(?:bilder|fotografier|noen foto|flere foto|et par foto)\b/iu.test(t);
      return { motif: author, photographer: true, logo: false, ...(multiple ? { multiple: true } : {}) };
    }
  }
  const m = t.match(/^(?:kan du |vil du )?(?:vis(?:e)?|finn(?:e)?|send(?:e)?)\s+(?:meg\s+)?(?:(?:et |en |ett )?(?:bilde|foto)\s+(?:av|på)|(?:logoen|logo)\s+(?:til|for|av))\s+(.+)$/i);
  if (!m || /\b(?:og|samt)\s+(?:lenker?|linker?|forklar|fortell|beskriv|hva|hvor|hvem)/i.test(m[1])) return null;
  return { motif: m[1].trim(), logo: /\blogo(?:en)?\b/i.test(t) };
}
// Et spørsmål uten nytt motiv bruker bare kildene i det umiddelbart foregående svaret.
export function mediaIntent(text) {
  if (directImageIntent(text)) return 'search';
  const t = String(text).trim().replace(/[?!.]+$/, '').toLowerCase();
  if (/\b(skapt reaksjoner|fått kritikk|skapt debatt)\b/.test(t)) return 'search';
  if (!/\b(bilde[rt]?|foto|lenke[nr]?|link(?:er)?|kilde(?:r|ne|n)?)\b/.test(t)) return '';
  if (/\b(?:bilde[rt]?|foto|lenke[nr]?|link(?:er)?|kilde(?:r|ne|n)?)\s+(?:av|til|om|på|for) (?!den$|det$|dette$|ham$|henne$|dem$).+/.test(t)) return 'search';
  return /\b(vis|vise|har du|få|send|hvor er)\b/.test(t) || /^(bilder?|lenker?|linker?|kilder?)$/.test(t) ? 'previous' : '';
}
