// Vis bare betegnelser som faktisk står på bilaget, også på svenske kvitteringer.
const products: [RegExp, string][] = [
  [/\b(?:brød|bröd|baguette|knekkebrød|knäckebröd|knäckebrød)\b/i, "brødvarer"],
  [/\b(?:salami|pepperoni|prosciutto|skinke|skinka)\b/i, "pålegg"],
  [/\b(?:citron|sitron|sitroner)\b/i, "sitron"],
  [/\b(?:tandkräm|tannkrem)\b/i, "tannkrem"],
  [/\b(?:kronljus|kronelys)\b/i, "kronelys"],
  [/\bkebab\b/i, "kebab"],
  [/\b(?:tacosås|tacosaus)\b/i, "tacosaus"],
  [/\btortilla ?chips\b/i, "tortillachips"],
  [/\b(?:mjölk|melk)\b/i, "melk"],
  [/\b(?:kyckling|kylling)(?:filet|filé)?(?=\s|$)/i, "kylling"],
];

function list(names: string[]) {
  return names.length < 2 ? names.join("") : names.slice(0, -1).join(", ") + " og " + names[names.length - 1];
}

export function purchaseSummary(items: string[]) {
  const names = [...new Set(items.map(s => s.trim()).filter(Boolean))];
  if (!names.length) return "Jeg finner ingen varelinjer for dette kjøpet.";
  const readable = names.filter(s =>
    s.length <= 48 && /[a-zæøåäö]{3}/i.test(s) &&
    !/(?:\.\.\.|…|\d+f\d+|^uten varenavn$)/i.test(s)
  );
  if (readable.length === names.length && names.length <= 3 && names.join(", ").length <= 90)
    return "Du kjøpte " + list(names) + ".";
  const examples = [...new Set(names.flatMap(s =>
    products.filter(([pattern]) => pattern.test(s)).map(([, label]) => label)
  ))];
  const shown = examples.length >= 2 ? examples.slice(0, 5) : readable.filter(s => s.length <= 30).slice(0, 3);
  if (!shown.length && examples.length) shown.push(examples[0]);
  if (!shown.length) return "Jeg kan ikke lese varenavnene sikkert. Sjekk originalkvitteringen.";
  return "Du kjøpte blant annet " + list(shown) + "." +
    (readable.length < names.length ? " Noen varelinjer er uklare." : "");
}
