import { describe, expect, it } from 'vitest';
import { lesFilLenke, sammeServer, serverNøkkel, visServer } from '../src/logikk/dyplenke';
import { VARIANTER } from '../src/logikk/variant';

describe('lenken fra Skjold Drive (<skjema>://fil?id=…)', () => {
  it('skjemaene Drive-appen bruker (drive/app/src/core/kontorApper.ts)', () => {
    expect([VARIANTER.dokument.skjema, VARIANTER.regneark.skjema, VARIANTER.presentasjon.skjema, VARIANTER.kontor.skjema])
      .toEqual(['skjolddokument', 'skjoldregneark', 'skjoldpresentasjon', 'skjoldkontor']);
  });

  it('leser parameterne', () => {
    expect(lesFilLenke({ id: '42', server: 'https://drive.eksempel.no', navn: 'Møte.docx' })).toEqual({ id: '42', server: 'https://drive.eksempel.no', navn: 'Møte.docx' });
    expect(lesFilLenke({ id: ['7', '8'] })).toEqual({ id: '7', server: '', navn: '' });
    expect(lesFilLenke({ id: '  ' })).toBeNull();
    expect(lesFilLenke({})).toBeNull();
  });

  it('samme server: vert, port og sti, ikke protokoll eller skråstrek til slutt', () => {
    expect(serverNøkkel('HTTPS://Drive.eksempel.no:443/')).toBe('drive.eksempel.no');
    expect(serverNøkkel('192.168.1.20:8484')).toBe('192.168.1.20:8484');
    expect(sammeServer('https://drive.eksempel.no', 'http://drive.eksempel.no/')).toBe(true);
    expect(sammeServer('http://192.168.1.20:8484', '192.168.1.20:8484')).toBe(true);
    expect(sammeServer('http://192.168.1.20:8484', 'http://192.168.1.21:8484')).toBe(false);
    expect(sammeServer('https://eksempel.no/drive', 'https://eksempel.no')).toBe(false);
    expect(sammeServer('', 'https://drive.eksempel.no')).toBe(true); // lenke uten server
    expect(sammeServer('https://drive.eksempel.no', '')).toBe(false); // ikke logget inn
  });

  it('viser adressen uten protokoll', () => {
    expect(visServer('https://drive.eksempel.no/')).toBe('drive.eksempel.no');
  });
});
