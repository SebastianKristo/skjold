// Skjold-domenet på enheten (SKJOLD-DOMENE-23): appens eget lager og lageret Skjold-appene deler.
// Bare domenet går innom her, aldri tilgang, økt, passord, e-post eller kontonavn.
// Ren logikk uten React Native, så reglene kan testes i Node. Plattformene kobles til i domene.ts.
import { skjoldDomene } from './kontrakt.ts';

/**
 * `skriv` er for det brukeren skriver, og gir false når verdien ikke kan lagres der. `leggInn` er for et domene appen
 * hadde fra før: det får eldste tidspunkt og går aldri foran et nyere. Uten `leggInn` brukes `skriv`.
 */
export type Lager = {
  les(): Promise<string | null | undefined>;
  skriv(domene: string): Promise<boolean | void>;
  leggInn?(domene: string): Promise<boolean | void>;
};

/** Så lenge appen venter på det delte lageret før det regnes som ukjent. */
export const FRIST_MS = 2000;

/** Svaret fra lageret, eller null når det feiler eller ikke svarer i tide. */
async function svarFra<T>(gjor: () => Promise<T>, frist: number): Promise<{ verdi: T } | null> {
  let ur: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      gjor().then((verdi) => ({ verdi })),
      new Promise<null>((ferdig) => { ur = setTimeout(() => ferdig(null), frist); }),
    ]);
  } catch {
    return null;
  } finally {
    clearTimeout(ur);
  }
}

export function lagDomenelager(egen: Lager, delt: Lager, frist = FRIST_MS) {
  /** Domenet brukeren valgte her, når det ikke lot seg dele. Da skal ikke en eldre delt verdi overstyre valget. */
  let bareHer: string | null = null;

  const del = async (domene: string) => {
    const svar = await svarFra(() => delt.skriv(domene), frist);
    return svar !== null && svar.verdi !== false;
  };

  return {
    /** Domenet på enheten, eller null. Feiler aldri. Det delte lageret går foran appens eget. */
    async les(): Promise<string | null> {
      if (bareHer) return bareHer;
      const [fraDelt, fraEgen] = await Promise.all([svarFra(() => delt.les(), frist), svarFra(() => egen.les(), frist)]);
      const felles = skjoldDomene(fraDelt?.verdi ?? '');
      const mitt = skjoldDomene(fraEgen?.verdi ?? '');
      if (felles) {
        if (felles !== mitt) await svarFra(() => egen.skriv(felles), frist);
        return felles;
      }
      // Appen kjenner et domene som de andre ikke har. Svarte ikke lageret, kan det ha en verdi, og da røres det ikke.
      if (mitt && fraDelt) await svarFra(() => (delt.leggInn ?? delt.skriv)(mitt), frist);
      return mitt;
    },

    /** Lagrer domenet i appen og i det delte lageret. Gir false bare når ingen av dem tok imot. */
    async skriv(domene: string): Promise<boolean> {
      const [her, felles] = await Promise.all([svarFra(() => egen.skriv(domene), frist), del(domene)]);
      const lagretHer = her !== null && her.verdi !== false;
      bareHer = lagretHer && !felles ? domene : null;
      return lagretHer || felles;
    },
  };
}
