// Keep intent words separate from the product. Do not remove arbitrary unknown words.
export function normalizeQuestion(input) {
  return input
    .trim()
    .toLowerCase()
    .replace(/^jeg prøver å huske hvor jeg (?:fant|kjøpte) /, 'hvor kjøpte jeg ')
    .replace(
      /\b(?:små runde batteri(?:er|ene)|knappcelle(?:r|ne)?|knappecelle(?:r|ne)?)\b(?: til .+)?/,
      'knappcelle',
    )
    .replace(/^jeg mener jeg ga (.+) for noe\. hva var det\??$/, 'hva kjøpte jeg for $1')
    .replace(/^jeg lurer på (?:om )?/, '')
    .replace(/^(når|hvor) jeg var /, '$1 var jeg ')
    .replace(/\b(?:sist jeg var|siste gang jeg var) /, 'sist innom ')
    .replace(/\b(?:hva jeg fikk med meg hjem fra|hva fikk jeg med meg hjem fra) /, 'hva kjøpte jeg hos ')
    .replace(
      /\b(?:jeg (?:mener|tror|husker)(?: at)?|husker du|kan du (?:dobbeltsjekke|sjekke)|kan det stemme at|akkurat|egentlig)\b/g,
      ' ',
    )
    .replace(/\bhvor (?:mye )?ga jeg for\b/g, 'hva kostet')
    .replace(/\bjeg ga (?=\d)/g, 'jeg kjøpte for ')
    .replace(/\bhvor har jeg handlet/g, 'hvor handlet jeg')
    .replace(
      /\b(?:ble|har jeg blitt) (?:jeg )?(?:belastet|trukket) (?:to ganger|dobbelt)(?: hos)?/g,
      'dobbelt kjøp hos',
    )
    .replace(/\bsamme dag\b/g, (s) => (/to ganger|dobbelt/.test(input) ? '' : s))
    .replace(/\bmer enn (?:en|én) gang\b/g, 'hvor mange ganger')
    .replace(/^når var jeg (på|hos) (.+) sist\??$/, 'når handlet jeg sist $1 $2')
    .replace(/\bjem (?:og|&) fix\b/g, 'jem fix')
    .replace(/\b(?:grekisk|gresk) (?:jogurt|yoghurt)\b/g, 'grekisk yoghurt')
    .replace(
      /\b(nesten|rundt|cirka) (ett?|to|tre|fire|fem|seks|sju|åtte|ni) hundre (kr|kroner)\b/gu,
      (_, p, n, unit) =>
        'rundt ' +
        { et: 1, ett: 1, to: 2, tre: 3, fire: 4, fem: 5, seks: 6, sju: 7, åtte: 8, ni: 9 }[n] * 100 +
        ' ' +
        unit,
    )
    .replace(/\s+/g, ' ')
    .trim();
}

export function productCode(tokens, term) {
  if (term === 'knappcelle')
    return tokens.some((t) => /^(?:cr|br)\d{4}$|^lr(?:44|41)$|^knapp?e?celle/.test(t));
  const size = /^(aaa?)(?:batteri(?:er|ene|et)?)?$/.exec(term);
  if (size) return tokens.includes(size[1]) || tokens.includes(size[1] === 'aa' ? 'lr6' : 'lr03');
  if (/^(?:aaalr03|aalr6)$/.test(term))
    return (
      tokens.includes(term.slice(0, term.indexOf('l'))) && tokens.includes(term.slice(term.indexOf('l')))
    );
  if (/^(?:vannpumpetang|vattenpumpstang|vattenpumpstång|vattenpumptang)(?:en)?$/.test(term))
    return tokens.some((t) =>
      /^(?:vannpumpetang|vattenpumpstang|vattenpumpstång|vattenpumptang)(?:en)?$/.test(t),
    );
  if (term === 'grekiskyoghurt')
    return (
      tokens.some((t) => ['gresk', 'grekisk'].includes(t)) &&
      tokens.some((t) => ['jogurt', 'yoghurt'].includes(t))
    );
  if (/^(?:batteri|batterier|batteriene|batteriet)$/.test(term))
    return tokens.some((t) => /batteri(?:er|ene|et)?$/.test(t));
  if (/^[a-z]+\d+$/i.test(term)) return tokens.includes(term);
  return null;
}
