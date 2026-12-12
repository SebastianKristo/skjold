import { describe, expect, it } from 'vitest';
import { epostMelding, gyldigEpost, sidenTekst, statusTekst, varighetTekst } from '../src/logikk/deling';

const naa = Date.parse('2026-12-12T12:00:00Z');

describe('«Del» med e-post', () => {
  it('sjekker e-postadressen', () => {
    expect(gyldigEpost('nina@eksempel.no')).toBe(true);
    expect(gyldigEpost(' nina@eksempel.no ')).toBe(true);
    expect(gyldigEpost('nina@eksempel')).toBe(false);
    expect(gyldigEpost('nina eksempel.no')).toBe(false);
  });

  it('«Delt med»: rettighet, status og sist sett', () => {
    expect(statusTekst({ rolle: 'editor', status: 'apnet', sist_sett: naa - 5 * 60_000 }, naa)).toBe('Kan redigere · åpnet · sist sett for 5 min siden');
    expect(statusTekst({ rolle: 'commenter', status: 'invitert', sist_sett: null }, naa)).toBe('Kan kommentere · invitert');
    expect(statusTekst({ rolle: 'viewer', status: 'utlopt', sist_sett: null }, naa)).toBe('Kan se · utløpt');
  });

  it('tid siden og varighet', () => {
    expect(sidenTekst(null, naa)).toBe('');
    expect(sidenTekst(naa - 3 * 3600_000, naa)).toBe('for 3 t siden');
    expect(sidenTekst(naa - 24 * 3600_000, naa)).toBe('i går');
    expect(varighetTekst(30)).toBe('30 dager');
    expect(varighetTekst(365)).toBe('1 år');
  });

  it('uten e-postoppsett får eieren lenken, men ikke når mottakeren har konto', () => {
    expect(epostMelding({ sent: true, via: 'smtp' }, 'nina@eksempel.no', false)).toEqual({ tekst: 'Invitasjonen er sendt til nina@eksempel.no.', lenke: false });
    expect(epostMelding({ sent: false, reason: 'ikke_satt_opp' }, 'x', false).lenke).toBe(true);
    expect(epostMelding({ sent: false, reason: 'ikke_satt_opp' }, 'x', true).lenke).toBe(false);
  });
});
