import { describe, expect, it } from 'vitest';
import { androidIntentFiltre, erKontorFil, FILTYPER, iosDokumenttyper, mimeFor, slagFor, typeForMime, type Slag } from '../src/logikk/filtyper';
import { lastOppAdresse, navnForInnkommende, navnFraAdresse, STANDARD_MAPPE, visSti, erFiladresse } from '../src/logikk/innkommende';
import { erTom, kategoriFor, kategorier, malerFor, nyKropp, standardNavn, tomMal, type Mal } from '../src/logikk/maler';
import { endelserTekst, filtyperFor, hvaTekst, redirectUri, variantFor, VARIANTER } from '../src/logikk/variant';
import { DriveClient, normalizeUrl } from '../src/drive';

describe('filtyper', () => {
  it('kjenner Office- og ODF-filene, og bare dem', () => {
    for (const n of ['a.docx', 'B.XLSX', 'c.pptx', 'd.odt', 'e.ods', 'f.odp', 'g.doc', 'h.xls', 'i.ppt', 'j.rtf', 'k.csv', 'notat.txt']) expect(erKontorFil(n)).toBe(true);
    for (const n of ['bilde.png', 'docx', '.docx', 'arkiv.zip', 'rapport.pdf']) expect(erKontorFil(n)).toBe(false);
  });

  it('bare filtypene til programmene appen har', () => {
    expect(erKontorFil('a.docx', ['regneark'])).toBe(false);
    expect(erKontorFil('a.xlsx', ['regneark'])).toBe(true);
    expect(erKontorFil('notat.txt', ['dokument'])).toBe(true);
    expect(typeForMime('text/csv', ['dokument'])).toBeUndefined();
    expect(typeForMime('application/csv', ['regneark'])?.ext).toBe('csv');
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
    expect(d[0]!.LSItemContentTypes).toEqual(['org.openxmlformats.wordprocessingml.document', 'org.oasis-open.opendocument.text', 'com.microsoft.word.doc', 'public.rtf', 'public.plain-text']);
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

  it('appene med ett program tar bare imot sine egne filer', () => {
    expect(navnForInnkommende('file:///Inbox/Rapport.docx', null, null, ['regneark'])).toBeNull();
    expect(navnForInnkommende('content://x/7', 'text/csv', null, ['regneark'])).toBe('Regneark fra en annen app.csv');
    expect(navnForInnkommende('content://x/7', 'text/plain', 'Huskeliste', ['dokument'])).toBe('Huskeliste.txt');
    expect(navnForInnkommende('content://x/7', 'text/plain', 'Huskeliste', ['presentasjon'])).toBeNull();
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

describe('de fire appene (KONTOR_APP)', () => {
  it('tom gir Skjold Kontor, og ukjente verdier stopper bygget', () => {
    expect(variantFor(undefined).id).toBe('kontor');
    expect(variantFor('').bundleId).toBe('no.kristo.skjold.kontor');
    expect(variantFor(' Dokument ').id).toBe('dokument');
    expect(() => variantFor('word')).toThrow(/Ukjent KONTOR_APP/);
  });

  it('egne navn, bundle-ID-er og skjemaer, og skjemaene starter med «skjold»', () => {
    expect(Object.values(VARIANTER).map((v) => [v.navn, v.bundleId, redirectUri(v)])).toEqual([
      ['Skjold Kontor', 'no.kristo.skjold.kontor', 'skjoldkontor://auth'],
      ['Skjold Dokument', 'no.kristo.skjold.dokument', 'skjolddokument://auth'],
      ['Skjold Regneark', 'no.kristo.skjold.regneark', 'skjoldregneark://auth'],
      ['Skjold Presentasjon', 'no.kristo.skjold.presentasjon', 'skjoldpresentasjon://auth'],
    ]);
    const alle = Object.values(VARIANTER);
    expect(new Set(alle.map((v) => v.bundleId)).size).toBe(4);
    expect(new Set(alle.map((v) => v.ikoner)).size).toBe(4);
    expect(alle.every((v) => v.skjema.startsWith('skjold'))).toBe(true);
  });

  it('hver app åpner bare sine egne filtyper', () => {
    expect(filtyperFor(VARIANTER.dokument).map((t) => t.ext)).toEqual(['docx', 'odt', 'doc', 'rtf', 'txt']);
    expect(filtyperFor(VARIANTER.regneark).map((t) => t.ext)).toEqual(['xlsx', 'ods', 'xls', 'csv']);
    expect(filtyperFor(VARIANTER.presentasjon).map((t) => t.ext)).toEqual(['pptx', 'odp', 'ppt']);
    expect(filtyperFor(VARIANTER.kontor)).toHaveLength(FILTYPER.length);
    expect(endelserTekst(VARIANTER.presentasjon)).toBe('.pptx, .odp og .ppt');
    expect(hvaTekst(VARIANTER.kontor)).toBe('dokumenter, regneark og presentasjoner');
    expect(hvaTekst(VARIANTER.regneark)).toBe('regneark');
  });

  it('iOS og Android får bare typene til programmet', () => {
    expect(iosDokumenttyper(['regneark'])).toEqual([{ CFBundleTypeName: 'Regneark', CFBundleTypeRole: 'Editor', LSHandlerRank: 'Alternate',
      LSItemContentTypes: ['org.openxmlformats.spreadsheetml.sheet', 'org.oasis-open.opendocument.spreadsheet', 'com.microsoft.excel.xls', 'public.comma-separated-values-text'] }]);
    const mimer = androidIntentFiltre(['dokument'])[0]!.data.filter((d) => d.scheme === 'content').map((d) => d.mimeType);
    expect(mimer).toEqual(['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.oasis.opendocument.text', 'application/msword', 'application/rtf', 'text/plain', 'text/rtf']);
    const regn = androidIntentFiltre(['regneark'])[0]!.data.map((d) => d.mimeType);
    expect(regn).toContain('text/comma-separated-values');
    expect(regn).not.toContain('text/rtf');
  });
});

describe('«Ny»: kategoriene', () => {
  const mal = (id: string, navn: string, slag: Slag = 'dokument'): Mal => ({ id: `${slag}-${id}`, slag, navn });
  const DOK = [tomMal('dokument'), mal('velkommen', 'Velkommen til Skjold Kontor'), mal('notater', 'Notater'), mal('kalender', 'Kalender'), mal('cv', 'CV'), mal('soknad', 'Søknadsbrev')];

  it('legger malene i kategorier etter id og navn', () => {
    expect(kategoriFor(mal('soknad', 'Søknadsbrev'))).toBe('brev');
    expect(kategoriFor(mal('cv', 'CV'))).toBe('cv');
    expect(kategoriFor(mal('kalender', 'Kalender'))).toBe('planlegging');
    expect(kategoriFor(mal('prosjekt', 'Prosjektstatus'))).toBe('rapporter');
    expect(kategoriFor(mal('prosjekt', 'Prosjektstatus', 'presentasjon'))).toBe('rapport');
    expect(kategoriFor(mal('velkommen', 'Velkommen til Skjold Kontor'))).toBe('andre');
    expect(erTom(tomMal('dokument'))).toBe(true);
  });

  it('Dokument: Anbefalt med den tomme først, og bare kategoriene som har maler', () => {
    const k = kategorier(DOK, ['dokument']);
    expect(k.map((x) => x.id)).toEqual(['anbefalt', 'brev', 'cv', 'planlegging', 'andre']);
    expect(k[0]!.maler[0]!.id).toBe('dokument-tom');
    expect(k[0]!.maler).toHaveLength(5);
    expect(k.find((x) => x.id === 'planlegging')!.maler.map((m) => m.id)).toEqual(['dokument-notater', 'dokument-kalender']);
  });

  it('Regneark: Budsjett, Lister og Planlegging', () => {
    const R = [tomMal('regneark'), mal('budsjett', 'Budsjett', 'regneark'), mal('husholdningsbudsjett', 'Husholdningsbudsjett', 'regneark'),
      mal('faktura', 'Faktura', 'regneark'), mal('timeliste', 'Timeliste', 'regneark'), mal('gjoremal', 'Gjøremål', 'regneark')];
    expect(kategoriFor(R[4]!)).toBe('planlegging');
    expect(kategoriFor(R[5]!)).toBe('lister');
    const k = kategorier(R, ['regneark']);
    expect(k.map((x) => x.tittel)).toEqual(['Anbefalt', 'Budsjett', 'Lister', 'Planlegging']);
    expect(k.find((x) => x.id === 'budsjett')!.maler.map((m) => m.id)).toEqual(['regneark-budsjett', 'regneark-husholdningsbudsjett', 'regneark-faktura']);
    expect(k[0]!.maler[0]!.id).toBe('regneark-tom');
  });

  it('Presentasjon: Rapport, Pitch, Undervisning og Temaer', () => {
    const P = [tomMal('presentasjon'), mal('mork', 'Mørk', 'presentasjon'), mal('lys', 'Lys', 'presentasjon'), mal('prosjekt', 'Prosjektstatus', 'presentasjon'),
      mal('pitch', 'Pitch for investorer', 'presentasjon'), mal('kurs', 'Kurs og leksjon', 'presentasjon')];
    const k = kategorier(P, ['presentasjon']);
    expect(k.map((x) => x.tittel)).toEqual(['Anbefalt', 'Rapport', 'Pitch', 'Undervisning', 'Temaer']);
    expect(k.find((x) => x.id === 'temaer')!.maler.map((m) => m.id)).toEqual(['presentasjon-mork', 'presentasjon-lys']);
    // Ord fra Dokument gjelder ikke her: «Søknad» blir ikke Brev i et regneark.
    expect(kategoriFor(mal('soknad', 'Søknad', 'regneark'))).toBe('andre');
  });

  it('Skjold Kontor: én rad per program', () => {
    const alle = [...DOK, tomMal('regneark'), mal('budsjett', 'Budsjett', 'regneark'), tomMal('presentasjon')];
    const k = kategorier(alle, ['dokument', 'regneark', 'presentasjon']);
    expect(k.map((x) => x.tittel)).toEqual(['Anbefalt', 'Dokumenter', 'Regneark', 'Presentasjoner']);
    expect(k[0]!.maler.filter(erTom)).toHaveLength(3);
  });
});
