// Angre på skrivesiden (iPhone): når et nytt angresteg begynner. Uten React, så det kan testes (test/angre.test.mjs).
//
// Før ble alt du skrev uten en pause på over ett sekund, ett steg. På en ny side var det første steget den tomme siden.
// Skrev du tittelen og et par blokker i ett strekk, tømte ett trykk på angre hele siden. Blokken med markøren forsvant,
// tastaturet gikk ned, og angreknappen (som bare vises mens du skriver) forsvant med den.
//
// Nå begynner et nytt steg når:
// - du har tatt en pause (PAUSE_MS),
// - du skriver i et annet felt (tittelen eller en annen blokk),
// - blokker kommer til, forsvinner eller flyttes (Enter, slett, dra),
// - steget har vart lenge (MAKS_MS), så lang skriving i én blokk deles opp.

export const PAUSE_MS = 1000;
export const MAKS_MS = 4000;

// Hvilket felt endringen fra forrige til nå gjelder: 'tittel', id-en til blokken, 'blokker' (lagt til, fjernet,
// flyttet) eller null (ingen endring i tittel og blokker).
export function feltFor(forrige, naa) {
  if (!forrige || !naa) return null;
  if (forrige.title !== naa.title) return 'tittel';
  const a = forrige.blocks || [], b = naa.blocks || [];
  if (a === b) return null;
  if (a.length !== b.length) return 'blokker';
  let felt = null;
  for (let i = 0; i < a.length; i++) {
    if (a[i]?.id !== b[i]?.id) return 'blokker';
    if (a[i] !== b[i]) { if (felt) return 'blokker'; felt = a[i].id; }
  }
  return felt;
}

// Skal endringen fra forrige til nå begynne et nytt angresteg? steg: { felt, t, start } for steget som pågår.
// Gir { nytt, steg }: nytt = true betyr at forrige skal legges på angrestabelen.
export function nyttSteg(steg, forrige, naa, naaTid) {
  const felt = feltFor(forrige, naa);
  if (!felt) return { nytt: false, steg };
  const nytt = !steg || !steg.t || naaTid - steg.t > PAUSE_MS || felt !== steg.felt || felt === 'blokker' || naaTid - steg.start > MAKS_MS;
  return { nytt, steg: { felt, t: naaTid, start: nytt ? naaTid : steg.start } };
}

// Feltet markøren kan stå i etter et angresteg. Blokken med markøren finnes kanskje ikke i steget (angret Enter):
// da blokken som står nærmest foran den, ellers tittelen. Gir 'tittel' eller en blokk-id.
export function feltEtterSteg(bid, gamle = [], nye = []) {
  if (!bid) return 'tittel';
  if (nye.some(b => b.id === bid)) return bid;
  const finnes = new Set(nye.map(b => b.id));
  const i = gamle.findIndex(b => b.id === bid);
  for (let j = (i < 0 ? gamle.length : i) - 1; j >= 0; j--) if (finnes.has(gamle[j].id)) return gamle[j].id;
  return 'tittel';
}
