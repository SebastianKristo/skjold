// Office-filer i Skjold Kontor-appene: hvilken app som åpner hvilken fil, og lenken inn i appen.
// Ren TypeScript uten React Native, så app.config.ts (skjemaene iOS og Android må få spørre om) og testene bruker
// samme liste.
//
// Er Skjold Dokument, Skjold Regneark eller Skjold Presentasjon installert, åpnes filen der i stedet for i
// nettleseren. Den samlede Skjold Kontor (alle tre i én app) er andrevalget. Lenken er
//   <skjema>://fil?id=<fil-id>&server=<Drive-adressen>&navn=<filnavn>
// og tas imot av kontor/app/app/fil.tsx, som logger inn på samme server om nødvendig.

export type KontorSlag = 'dokument' | 'regneark' | 'presentasjon';

export interface KontorApp { navn: string; skjema: string }

/** Appen per program (skjemaene står i kontor/app/src/logikk/variant.ts). */
export const KONTOR_APPER: Record<KontorSlag | 'kontor', KontorApp> = {
  dokument: { navn: 'Skjold Dokument', skjema: 'skjolddokument' },
  regneark: { navn: 'Skjold Regneark', skjema: 'skjoldregneark' },
  presentasjon: { navn: 'Skjold Presentasjon', skjema: 'skjoldpresentasjon' },
  kontor: { navn: 'Skjold Kontor', skjema: 'skjoldkontor' },
};

/** Skjemaene Drive spør om (LSApplicationQueriesSchemes på iOS, <queries> på Android). */
export const KONTOR_SKJEMAER = Object.values(KONTOR_APPER).map((a) => a.skjema);

/** Word, Excel og PowerPoint (og de åpne formatene). */
const ENDELSER: Record<string, KontorSlag> = {
  docx: 'dokument', doc: 'dokument', odt: 'dokument', rtf: 'dokument',
  xlsx: 'regneark', xls: 'regneark', ods: 'regneark', csv: 'regneark',
  pptx: 'presentasjon', ppt: 'presentasjon', odp: 'presentasjon',
};

const endelse = (navn: string) => (navn.lastIndexOf('.') > 0 ? navn.slice(navn.lastIndexOf('.') + 1).toLowerCase() : '');

/** Dokument, Regneark eller Presentasjon ut fra filnavnet, eller null (ikke en Office-fil). */
export const kontorSlagFor = (navn: string): KontorSlag | null => ENDELSER[endelse(navn)] ?? null;

/** Appene som kan åpne filen, i den rekkefølgen de prøves: først den egne appen, så Skjold Kontor. */
export function kontorAppKandidater(navn: string): KontorApp[] {
  const slag = kontorSlagFor(navn);
  return slag ? [KONTOR_APPER[slag], KONTOR_APPER.kontor] : [];
}

/** Lenken inn i appen: `skjolddokument://fil?id=…&server=…&navn=…`. */
export function kontorDyplenke(app: KontorApp, fil: { id: string; name?: string }, server: string): string {
  const q = [`id=${encodeURIComponent(fil.id)}`, `server=${encodeURIComponent(server.replace(/\/+$/, ''))}`];
  if (fil.name) q.push(`navn=${encodeURIComponent(fil.name)}`);
  return `${app.skjema}://fil?${q.join('&')}`;
}

/**
 * Første app som er installert, og lenken til den. `installert` spør systemet (Linking.canOpenURL). Ingen app, eller
 * ikke en Office-fil: null (da åpnes filen som før, i nettleseren).
 */
export async function finnKontorApp(fil: { id: string; name: string }, server: string, installert: (url: string) => Promise<boolean>): Promise<{ app: KontorApp; url: string } | null> {
  for (const app of kontorAppKandidater(fil.name)) {
    let ja = false;
    try { ja = await installert(`${app.skjema}://`); } catch { ja = false; }
    if (ja) return { app, url: kontorDyplenke(app, fil, server) };
  }
  return null;
}
