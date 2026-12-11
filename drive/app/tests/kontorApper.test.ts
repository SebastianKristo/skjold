import { describe, expect, it } from 'vitest';
import { finnKontorApp, KONTOR_APPER, KONTOR_SKJEMAER, kontorAppKandidater, kontorDyplenke, kontorSlagFor } from '../src/core/kontorApper';

describe('Office-filer i Skjold-appene', () => {
  it('filtype → program', () => {
    for (const n of ['Rapport.docx', 'brev.DOC', 'notat.odt', 'cv.rtf']) expect(kontorSlagFor(n)).toBe('dokument');
    for (const n of ['Budsjett.xlsx', 'gammel.xls', 'liste.ods', 'eksport.csv']) expect(kontorSlagFor(n)).toBe('regneark');
    for (const n of ['Foredrag.pptx', 'gammel.ppt', 'lysbilder.odp']) expect(kontorSlagFor(n)).toBe('presentasjon');
    for (const n of ['bilde.png', 'rapport.pdf', 'notat.txt', 'docx', '.docx', 'arkiv.zip']) expect(kontorSlagFor(n)).toBeNull();
  });

  it('egen app først, så den samlede Skjold Kontor', () => {
    expect(kontorAppKandidater('a.docx').map((a) => a.skjema)).toEqual(['skjolddokument', 'skjoldkontor']);
    expect(kontorAppKandidater('a.xlsx').map((a) => a.skjema)).toEqual(['skjoldregneark', 'skjoldkontor']);
    expect(kontorAppKandidater('a.pptx').map((a) => a.skjema)).toEqual(['skjoldpresentasjon', 'skjoldkontor']);
    expect(kontorAppKandidater('a.png')).toEqual([]);
  });

  it('skjemaene som iOS og Android må få spørre om', () => {
    expect(KONTOR_SKJEMAER.sort()).toEqual(['skjolddokument', 'skjoldkontor', 'skjoldpresentasjon', 'skjoldregneark']);
  });

  it('dyplenken har fil-id, server og navn, kodet', () => {
    const url = kontorDyplenke(KONTOR_APPER.dokument, { id: 'a b/1', name: 'Møte & plan.docx' }, 'https://drive.eksempel.no/');
    expect(url).toBe('skjolddokument://fil?id=a%20b%2F1&server=https%3A%2F%2Fdrive.eksempel.no&navn=M%C3%B8te%20%26%20plan.docx');
    const q = new URL(url).searchParams;
    expect([q.get('id'), q.get('server'), q.get('navn')]).toEqual(['a b/1', 'https://drive.eksempel.no', 'Møte & plan.docx']);
    expect(kontorDyplenke(KONTOR_APPER.regneark, { id: '7' }, 'http://192.168.1.20:8484')).toBe('skjoldregneark://fil?id=7&server=http%3A%2F%2F192.168.1.20%3A8484');
  });

  it('finner første installerte app, ellers null (da åpnes nettleseren)', async () => {
    const fil = { id: '42', name: 'Budsjett.xlsx' };
    const s = 'https://drive.eksempel.no';
    const spurt: string[] = [];
    const bare = (...ja: string[]) => async (u: string) => { spurt.push(u); return ja.some((x) => u.startsWith(`${x}://`)); };

    expect((await finnKontorApp(fil, s, bare('skjoldregneark', 'skjoldkontor')))?.app.navn).toBe('Skjold Regneark');
    expect((await finnKontorApp(fil, s, bare('skjoldkontor')))?.url).toMatch(/^skjoldkontor:\/\/fil\?id=42&/);
    spurt.length = 0;
    expect(await finnKontorApp(fil, s, bare('skjolddokument'))).toBeNull();
    expect(spurt).toEqual(['skjoldregneark://', 'skjoldkontor://']);
    expect(await finnKontorApp(fil, s, async () => { throw new Error('nei'); })).toBeNull();
    spurt.length = 0;
    expect(await finnKontorApp({ id: '1', name: 'bilde.png' }, s, bare('skjoldkontor'))).toBeNull();
    expect(spurt).toEqual([]);
  });
});
