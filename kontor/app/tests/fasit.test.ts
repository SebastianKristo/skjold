import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import fasit from './fasit.json';

// tests/fasit.json holder de verdiene testene trenger fra Skjold OS-kildene (Studio-originalene, portlista, navnene
// i mobilsiden og svarene fra paringen), så appens tester kan kjøres der Skjold-OS-mappen ikke finnes.
// Denne testen henter verdiene ut av kildene på nytt og sammenligner, men bare når kildene finnes.
// Er en original endret med vilje: kjør «OPPDATER_FASIT=1 npx vitest run tests/fasit.test.ts» og se over endringen.

const ROT = new URL('../../../../Skjold-OS/', import.meta.url);
const finnes = existsSync(new URL('Studio/Oppstart.html', ROT));
const les = (fil: string) => readFileSync(new URL(fil, ROT), 'utf8');
const NAVN = ['Kontor', 'Dokument', 'Regneark', 'Presentasjon'];
declare const process: { env: Record<string, string | undefined> };

/** Raden for appen i `designs` i Velkomst.html og Innlogging.html. */
function design(kilde: string, navn: string): string[] {
  const m = new RegExp(`^${navn}:\\[(.*)\\],?$`, 'm').exec(kilde);
  return [...m![1]!.matchAll(/'([^']*)'/g)].map((x) => x[1]!);
}
/** Alle tekstene som står som «Navn:'…'» i fila (beskrivelsen, og teksten på arket i velkomsten). */
const tekster = (kilde: string, navn: string) => [...kilde.matchAll(new RegExp(`${navn}:'([^']*)'`, 'g'))].map((m) => m[1]!);

function uttrekk() {
  const oppstart = les('Studio/Oppstart.html');
  const apper = JSON.parse(/const apps=(\[.*?\])\nconst \$/s.exec(oppstart)![1]!) as { name: string; color: string; view: string; layers: Record<string, unknown>[] }[];
  const velkomst = les('Studio/Velkomst.html');
  const innlogging = les('Studio/Innlogging.html');
  const ark = /const text=\{([^}]*)\}/.exec(velkomst)![1]!;
  const server = les('beta2/src/server.py');
  const mobil = les('beta2/src/mobile.js');
  const porter = JSON.parse(les('beta2/images/studio-ports.json')) as Record<string, number>;
  return {
    oppstart: {
      varighet: oppstart.includes('slider.max=reduced?180:1350') ? { vanlig: 1350, redusert: 180 } : null,
      apper: Object.fromEntries(NAVN.map((n) => {
        const a = apper.find((x) => x.name === n)!;
        return [n, { color: a.color, view: a.view, layers: a.layers.map((l) => ({ svg: l.svg, x: l.x, y: l.y, r: l.r, z: l.z, start: l.start, duration: l.duration })) }];
      })),
    },
    velkomst: Object.fromEntries(NAVN.map((n) => [n, { design: design(velkomst, n), tekster: tekster(velkomst, n), ark: new RegExp(`${n}:'([^']*)'`).exec(ark)![1]! }])),
    innlogging: Object.fromEntries(NAVN.map((n) => [n, { design: design(innlogging, n), tekster: tekster(innlogging, n) }])),
    // Trinnene i «dra for å logge inn» i velkomsten.
    dratrinn: velkomst.includes('const tick=progress>=.8?3:progress>=.48?2:progress>=.16?1:0') ? [0.16, 0.48, 0.8] : null,
    porter: { drive: porter.drive },
    mobil: Object.fromEntries(NAVN.map((n) => [n, new RegExp(`${n}:'([a-z]+)'`).exec(mobil)?.[1] ?? ''])),
    paring: {
      ukjentReferanse404: server.includes("if not row:return self.send({},404)"),
      venter202: server.includes("if not row['owner']:return self.send({},202)"),
      utloggingsrute: server.includes("self.path.startswith('/session/')"),
      bareEnhetensNøkkel: server.includes("re.fullmatch('Bearer skm_[0-9a-f]{64}',auth)"),
    },
  };
}

describe('fasiten fra Skjold OS-kildene', () => {
  it('har alt testene bruker', () => {
    expect(Object.keys(fasit.oppstart.apper)).toEqual(NAVN);
    expect(fasit.oppstart.varighet).toEqual({ vanlig: 1350, redusert: 180 });
    expect(Object.values(fasit.paring).every(Boolean)).toBe(true);
  });

  it.skipIf(!finnes)('er lik kildene i Skjold-OS (kjøres bare der mappen finnes)', () => {
    const nå = uttrekk();
    if (process.env.OPPDATER_FASIT) writeFileSync(new URL('./fasit.json', import.meta.url), JSON.stringify(nå, null, 1) + '\n');
    else expect(nå).toEqual(fasit);
  });
});
