// «Logg inn med Skjold» uten adresse: adressen til Skjold Cloud og tolking av svaret (src/finnTjeneste.ts).
import { describe, expect, it } from 'vitest';
import { finnRedirect, finnTjenesteUrl, ingenMelding, rensServer, tolkFinnSvar } from '../src/finnTjeneste';

const R = finnRedirect('skjolddokument');

describe('finnTjeneste', () => {
  it('bygger adressen til /finn-tjeneste', () => {
    expect(R).toBe('skjolddokument://finn');
    expect(finnTjenesteUrl({ cloud: 'https://hjem.eksempel.no', tjeneste: 'drive', redirectUri: R, state: 'a b+c' }))
      .toBe('https://hjem.eksempel.no/finn-tjeneste?tjeneste=drive&redirect_uri=skjolddokument%3A%2F%2Ffinn&state=a%20b%2Bc');
    expect(finnTjenesteUrl({ tjeneste: 'bilder', redirectUri: 'skjoldbilder://finn', state: 's', cloud: 'https://sky.eksempel.no/' }))
      .toBe('https://sky.eksempel.no/finn-tjeneste?tjeneste=bilder&redirect_uri=skjoldbilder%3A%2F%2Ffinn&state=s');
  });

  it('leser serveren og navnet', () => {
    expect(tolkFinnSvar(`${R}?server=https%3A%2F%2Fdrive.eksempel.no%2F&navn=Hytta+mi&state=abc`, 'abc'))
      .toEqual({ type: 'server', server: 'https://drive.eksempel.no', navn: 'Hytta mi' });
    expect(tolkFinnSvar(`${R}?state=abc&server=https://drive.eksempel.no:8484/sti#x`, 'abc'))
      .toEqual({ type: 'server', server: 'https://drive.eksempel.no:8484/sti', navn: '' });
  });

  it('feil: ingen, avbrutt og andre', () => {
    expect(tolkFinnSvar(`${R}?error=ingen&state=abc`, 'abc')).toEqual({ type: 'ingen' });
    expect(tolkFinnSvar(`${R}?error=avbrutt&state=abc`, 'abc')).toEqual({ type: 'avbrutt' });
    expect(tolkFinnSvar(`${R}?error=noe_annet&state=abc`, 'abc').type).toBe('feil');
    expect(ingenMelding('Skjold Drive')).toContain('Skjold Drive');
  });

  it('feil state godtas aldri', () => {
    expect(tolkFinnSvar(`${R}?server=https://drive.eksempel.no&state=annen`, 'abc').type).toBe('feil');
    expect(tolkFinnSvar(`${R}?server=https://drive.eksempel.no`, 'abc').type).toBe('feil');
    expect(tolkFinnSvar(`${R}?error=ingen&state=`, '').type).toBe('feil');
    expect(tolkFinnSvar(R, 'abc').type).toBe('feil');
  });

  it('godtar bare http(s)-adresser uten brukernavn', () => {
    expect(tolkFinnSvar(`${R}?server=javascript:alert(1)&state=abc`, 'abc').type).toBe('feil');
    expect(tolkFinnSvar(`${R}?server=&state=abc`, 'abc').type).toBe('feil');
    expect(rensServer('https://ola:hemmelig@drive.eksempel.no')).toBeNull();
    expect(rensServer('ftp://drive.eksempel.no')).toBeNull();
    expect(rensServer(' https://drive.eksempel.no/ ')).toBe('https://drive.eksempel.no');
  });
});
