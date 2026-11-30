import { describe, expect, it } from 'vitest';
import { androidIntentFiltre, erKontorFil, FILTYPER, iosDokumenttyper, mimeFor, slagFor, typeForMime } from '../src/logikk/filtyper';
import { lastOppAdresse, navnForInnkommende, navnFraAdresse, STANDARD_MAPPE, visSti, erFiladresse } from '../src/logikk/innkommende';
import { malerFor, nyKropp, standardNavn, tomMal } from '../src/logikk/maler';
import { DriveClient, normalizeUrl } from '../src/drive';

describe('filtyper', () => {
  it('kjenner Office- og ODF-filene, og bare dem', () => {
    for (const n of ['a.docx', 'B.XLSX', 'c.pptx', 'd.odt', 'e.ods', 'f.odp', 'g.doc', 'h.xls', 'i.ppt', 'j.rtf', 'k.csv']) expect(erKontorFil(n)).toBe(true);
    for (const n of ['bilde.png', 'docx', '.docx', 'notat.txt', 'arkiv.zip', 'rapport.pdf']) expect(erKontorFil(n)).toBe(false);
  });

  it('gir riktig program for hver filtype', () => {
    expect(slagFor('Budsjett 2027.xlsx')).toBe('regneark');
    expect(slagFor('tall.csv')).toBe('regneark');
    expect(slagFor('Foredrag.odp')).toBe('presentasjon');
    expect(slagFor('Brev.rtf')).toBe('dokument');
    expect(slagFor('ukjent.bin')).toBe('dokument');
  });

  it('MIME-typene går begge veier, også med parametere og andre navn', () => {
    for (const t of FILTYPER) expect(typeForMime(t.mime)?.ext).toBe(t.ext);
    expect(typeForMime('application/vnd.openxmlformats-officedocument.wordprocessingml.document; charset=binary')?.ext).toBe('docx');
    expect(typeForMime('TEXT/RTF')?.ext).toBe('rtf');
    expect(typeForMime('application/csv')?.ext).toBe('csv');
    expect(typeForMime('image/png')).toBeUndefined();
    expect(typeForMime(null)).toBeUndefined();
    expect(mimeFor('x.pptx')).toBe('application/vnd.openxmlformats-officedocument.presentationml.presentation');
    expect(mimeFor('x.zip')).toBe('application/octet-stream');
  });

  it('iOS: én dokumenttype per program, med systemets UTI-er', () => {
    const d = iosDokumenttyper();
    expect(d.map((x) => x.CFBundleTypeName)).toEqual(['Dokument', 'Regneark', 'Presentasjon']);
    expect(d[0]!.LSItemContentTypes).toEqual(['org.openxmlformats.wordprocessingml.document', 'org.oasis-open.opendocument.text', 'com.microsoft.word.doc', 'public.rtf']);
    expect(d.flatMap((x) => x.LSItemContentTypes)).toHaveLength(FILTYPER.length);
    expect(d.every((x) => x.CFBundleTypeRole === 'Editor' && x.LSHandlerRank === 'Alternate')).toBe(true);
  });

  it('Android: VIEW for content:// og file:// for alle MIME-typene', () => {
    const [f] = androidIntentFiltre();
    expect(f!.action).toBe('VIEW');
    expect(f!.category).toContain('DEFAULT');
    for (const t of FILTYPER) {
      expect(f!.data).toContainEqual({ scheme: 'content', mimeType: t.mime });
      expect(f!.data).toContainEqual({ scheme: 'file', mimeType: t.mime });
    }
    expect(f!.data).toContainEqual({ scheme: 'content', mimeType: 'text/rtf' });
  });
});

describe('«Ny»-malene', () => {
  const svar = { maler: [
    { id: 'dokument-cv', slag: 'dokument', navn: 'CV', beskrivelse: 'Enkel CV', bilde: '/api/kontor/maler/dokument-cv/bilde' },
    { id: 'dokument-tom', slag: 'dokument', navn: 'Tomt dokument', bilde: '/api/kontor/maler/dokument-tom/bilde' },
    { id: 'regneark-budsjett', slag: 'regneark', navn: 'Budsjett' },
    { id: 'dokument-cv', slag: 'dokument', navn: 'CV igjen' },
    { navn: 'uten id' },
  ] };

  it('den tomme malen står først, og andre slag og dubletter er borte', () => {
    expect(malerFor('dokument', svar).map((m) => m.id)).toEqual(['dokument-tom', 'dokument-cv']);
    expect(malerFor('dokument', svar)[0]!.bilde).toBe('/api/kontor/maler/dokument-tom/bilde');
    expect(malerFor('regneark', svar).map((m) => m.id)).toEqual(['regneark-tom', 'regneark-budsjett']);
  });

  it('eldre server uten galleriet: bare den tomme', () => {
    expect(malerFor('presentasjon', undefined)).toEqual([tomMal('presentasjon')]);
    expect(malerFor('presentasjon', { maler: 'tull' })).toEqual([tomMal('presentasjon')]);
  });

  it('standardnavnet og kroppen til POST /api/kontor/ny', () => {
    expect(standardNavn(tomMal('regneark'))).toBe('Regneark uten navn');
    const cv = malerFor('dokument', svar)[1]!;
    expect(standardNavn(cv)).toBe('CV');
    expect(nyKropp(tomMal('dokument'), '/')).toEqual({ slag: 'dokument', mappe: '/' });
    expect(nyKropp(cv, '/Jobb', '  Min CV ')).toEqual({ slag: 'dokument', mappe: '/Jobb', mal: 'dokument-cv', navn: 'Min CV' });
    expect(nyKropp(cv, '/Jobb', '   ')).toEqual({ slag: 'dokument', mappe: '/Jobb', mal: 'dokument-cv' });
  });
});

describe('filer fra andre apper', () => {
  it('kjenner igjen filadresser', () => {
    expect(erFiladresse('file:///private/var/mobile/Inbox/Rapport.docx')).toBe(true);
    expect(erFiladresse('content://com.android.providers.downloads.documents/document/42')).toBe(true);
    expect(erFiladresse('skjoldkontor://auth?code=x')).toBe(false);
    expect(erFiladresse('https://drive.eksempel.no/kontor/1')).toBe(false);
  });

  it('henter navnet fra adressen', () => {
    expect(navnFraAdresse('file:///var/mobile/Containers/Data/Application/X/Documents/Inbox/Referat%20m%C3%B8te.docx')).toBe('Referat møte.docx');
    expect(navnFraAdresse('content://com.android.externalstorage.documents/document/primary%3ADownload%2FBudsjett.xlsx')).toBe('Budsjett.xlsx');
    expect(navnFraAdresse('file:///tmp/%E0%A4%A.docx')).toBe('%E0%A4%A.docx');
    expect(navnFraAdresse('file:///tmp/..skjult.docx')).toBe('skjult.docx');
  });

  it('bruker MIME-typen når adressen ikke har et navn', () => {
    expect(navnForInnkommende('content://gmail/attachment/7', 'application/vnd.openxmlformats-officedocument.presentationml.presentation')).toBe('Presentasjon fra en annen app.pptx');
    expect(navnForInnkommende('content://gmail/attachment/7', 'application/msword', 'Søknad')).toBe('Søknad.doc');
    expect(navnForInnkommende('content://x/7', null, 'Tall.csv')).toBe('Tall.csv');
    expect(navnForInnkommende('file:///Inbox/Rapport.docx', 'application/octet-stream')).toBe('Rapport.docx');
    expect(navnForInnkommende('content://x/7', 'image/png', 'bilde.png')).toBeNull();
  });

  it('opplastingsadressen og visningen av mappa', () => {
    expect(STANDARD_MAPPE).toBe('/Skjold Kontor');
    expect(lastOppAdresse('https://drive.eksempel.no/', 'Møte & plan.docx')).toBe('https://drive.eksempel.no/api/kontor/last-opp?navn=M%C3%B8te%20%26%20plan.docx&mappe=%2FSkjold%20Kontor');
    expect(lastOppAdresse('http://192.168.1.20:8484', 'a.docx', '/Jobb')).toBe('http://192.168.1.20:8484/api/kontor/last-opp?navn=a.docx&mappe=%2FJobb');
    expect(visSti('/')).toBe('Min Drive');
    expect(visSti('/Jobb/Notater')).toBe('Min Drive › Jobb › Notater');
  });
});

describe('Drive-klienten (felles med Skjold Drive-appen)', () => {
  it('er den samme klienten som Drive-appen bruker', () => {
    expect(normalizeUrl('drive.eksempel.no/')).toBe('https://drive.eksempel.no');
    expect(normalizeUrl('192.168.1.20:8484')).toBe('http://192.168.1.20:8484');
    expect(new DriveClient({ base: 'drive.eksempel.no', token: 't' }).url('/api/kontor')).toBe('https://drive.eksempel.no/api/kontor');
  });
});
