import { describe, expect, it } from 'vitest';
import { byttValg, forHver, friskValg } from '../src/utvalg';

const a = { id: 'a', name: 'A' }, b = { id: 'b', name: 'B' };

describe('flervalg', () => {
  it('avslutter når det siste elementet fjernes, men ikke når noe legges til', () => {
    expect(byttValg([], a)).toEqual({ valgte: [a], tomt: false });
    expect(byttValg([a, b], a)).toEqual({ valgte: [b], tomt: false });
    expect(byttValg([a], a)).toEqual({ valgte: [], tomt: true });
  });
  it('fjerner slettede filer fra utvalget og bruker ferske opplysninger', () => {
    const nyB = { id: 'b', name: 'Nytt navn' };
    expect(friskValg([a, b], [nyB])).toEqual([nyB]);
    expect(friskValg([a], [])).toEqual([]);
  });
  it('gir samme liste når ingenting er endret, så skjermen ikke tegnes på nytt', () => {
    const valgte = [a, b];
    expect(friskValg(valgte, [b, a])).toBe(valgte);
  });
  it('teller bare det serveren bekreftet, og fortsetter etter en feil', async () => {
    const r = await forHver([1, 2, 3], async (n) => { if (n === 2) throw new Error('Ingen tilgang'); });
    expect(r).toEqual({ ok: 2, feil: 'Ingen tilgang' });
    expect(await forHver([1], async () => undefined)).toEqual({ ok: 1, feil: null });
  });
});
