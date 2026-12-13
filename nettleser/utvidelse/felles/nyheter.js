// «Hva er nytt» på startsiden i Skjold Bifrost: lista over nyhetene (nettleser/docs/nyheter.md).
// Arket er start/hva-er-nytt.js. Bakgrunnen (bakgrunn.js) bruker lista når utvidelsen installeres eller oppdateres.
//
// Slik legger du til en nyhet:
// 1. Legg den øverst i NYHETER under, med en ny id som aldri har vært brukt (id-en er det som lagres som «sett»).
// 2. Skriv tittelen kort (maks 40 tegn) og teksten i to–tre korte setninger på norsk.
// 3. Velg en tegning fra TEGNINGER i start/hva-er-nytt.js, eller tegn en ny der.
// Fjern gamle nyheter når lista blir lang (4–6 er nok).

export const NYHETER_NOKKEL = 'hvaErNyttSett';

export const NYHETER = [
  {
    id: 'jevnere-bevegelse',
    tittel: 'Jevnere og raskere å bruke',
    tekst: 'Panelene vokser fram fra knappen du trykket på, og krymper når de lukkes. Snarveiene og kortene løfter seg inn.',
    illustrasjon: 'bevegelse',
  },
  {
    id: 'kontoboks',
    tittel: 'Kontoen din, øverst til høyre',
    tekst: 'Trykk på bildet øverst til høyre på ny fane. Der ser du Skjold-kontoen, kan bytte konto, logge ut eller administrere kontoen.',
    illustrasjon: 'kontoboks',
  },
];

/** Bakgrunnen: hva som skal lagres som sett når utvidelsen installeres (alt) eller oppdateres (ingenting nytt sett). */
export function settVedInstallasjon(grunn, lagret) {
  if (Array.isArray(lagret)) return null;
  if (grunn === 'install') return NYHETER.map((n) => n.id);
  if (grunn === 'update') return [];
  return null;
}
