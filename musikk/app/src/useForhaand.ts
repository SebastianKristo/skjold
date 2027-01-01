import { useEffect } from 'react';
import { api } from './api';
import { lagForhaand, PULJE_MS, RO_MS } from './forhaand';
import { ytDirekte } from './ytDirekteValg';

const forhaand = lagForhaand();

/** Gjør de øverste YouTube-treffene klare mens du ser på dem. */
export function useForhaand(treff: { url: string; kind?: string; have?: boolean }[], paa = true) {
  const nokkel = paa ? treff.slice(0, 10).map((t) => t.url).join('|') : '';
  useEffect(() => {
    if (!nokkel || api.demo) return;
    let id: ReturnType<typeof setTimeout>;
    let runde = 0;
    let stoppet = false;
    const neste = () => {
      const ids = forhaand.velg(treff);
      if (!ids.length) return;
      if (!api.utenServer) api.ytWarm(ids);
      // De tre øverste, ett om gangen. Stopp ved første avslag: flere på rad setter telefonens oppslag på pause.
      if (!runde++) void (async () => {
        for (const v of ids.slice(0, 3)) if (stoppet || !await ytDirekte.finn(`youtube:${v}`)) return;
      })();
      id = setTimeout(neste, PULJE_MS);
    };
    id = setTimeout(neste, RO_MS);
    return () => { stoppet = true; clearTimeout(id); };
  }, [nokkel]);
}
