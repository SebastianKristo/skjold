import { describe, expect, it } from 'vitest';
import { lagNyhetslager, type Lagring, type Nyhet } from '../src/core/nyheter';
import { NYHETSTEGNINGER } from '../src/core/nyhetstegninger';
import { NYHETER } from '../src/nyheter';

const liste: Nyhet[] = [
  { id: 'b', tittel: 'B', tekst: 'b', plattformer: ['ios'] },
  { id: 'a', tittel: 'A', tekst: 'a' },
];

function minne(start: unknown = null): Lagring & { verdi: unknown } {
  const l = { verdi: start, les: async () => l.verdi, skriv: async (ids: string[]) => { l.verdi = ids; } };
  return l;
}

describe('«Hva er nytt»', () => {
  it('ny installasjon (måtte logge inn): alt regnes som sett', async () => {
    const lagring = minne();
    const n = lagNyhetslager(lagring, liste);
    await n.start(false);
    expect(n.usette('ios')).toEqual([]);
    expect(lagring.verdi).toEqual(['b', 'a']);
  });

  it('oppdatering (logget inn fra før): de usette for plattformen vises', async () => {
    const n = lagNyhetslager(minne(), liste);
    await n.start(true);
    expect(n.usette('ios').map((x) => x.id)).toEqual(['b', 'a']);
    expect(n.usette('android').map((x) => x.id)).toEqual(['a']);
  });

  it('husker hver id, og start teller bare første gang', async () => {
    const lagring = minne(['a']);
    const n = lagNyhetslager(lagring, liste);
    await n.start(true);
    await n.start(false);
    expect(n.usette('ios').map((x) => x.id)).toEqual(['b']);
    await n.merkSett(['b']);
    expect(n.usette('ios')).toEqual([]);
    expect(lagring.verdi).toEqual(['a', 'b']);
    // «Hva er nytt» viser alt igjen.
    expect(n.alle('ios').map((x) => x.id)).toEqual(['b', 'a']);
  });

  it('ingenting vises før start er ferdig', () => {
    expect(lagNyhetslager(minne(), liste).usette('ios')).toEqual([]);
  });

  it('lista i appen: unike id-er, og tegningene finnes', () => {
    expect(new Set(NYHETER.map((n) => n.id)).size).toBe(NYHETER.length);
    for (const n of NYHETER) if (n.illustrasjon) expect(NYHETSTEGNINGER[n.illustrasjon], n.id).toMatch(/^<svg /);
  });
});
