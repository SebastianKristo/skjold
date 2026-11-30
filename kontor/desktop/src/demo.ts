import type { StartFil, StartKilde, StartMal } from '../../../drive/web/src/startvindu/startvindu';

// Eksempeldata når startvinduet vises uten Tauri (npm run dev:web), til å se på utseendet i en nettleser.
// Malbildene er enkle tegninger her; i programmet kommer de fra Drive (/api/kontor/maler/<id>/bilde).

const side = (tittel: string, linjer: number, farge = '#b3832a') =>
  `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 210 297"><rect width="210" height="297" fill="#fff"/>${
    tittel ? `<text x="22" y="40" font-family="sans-serif" font-size="15" font-weight="700" fill="${farge}">${tittel}</text>` : ''
  }${Array.from({ length: linjer }, (_, i) => `<rect x="22" y="${58 + i * 12}" width="${i % 4 === 3 ? 110 : 166}" height="4" rx="2" fill="#d6d3c9"/>`).join('')}</svg>`)}`;

const MALER: StartMal[] = [
  { id: 'dokument-tom', slag: 'dokument', navn: 'Tomt dokument', bilde: side('', 0) },
  { id: 'dokument-velkommen', slag: 'dokument', navn: 'Velkommen til Skjold Kontor', bilde: side('Velkommen', 9) },
  { id: 'dokument-notater', slag: 'dokument', navn: 'Notater', bilde: side('Notater', 6) },
  { id: 'dokument-kalender', slag: 'dokument', navn: 'Kalender', bilde: side('Desember 2026', 4) },
  { id: 'dokument-cv', slag: 'dokument', navn: 'CV', bilde: side('Kari Nordmann', 12) },
  { id: 'dokument-soknad', slag: 'dokument', navn: 'Søknadsbrev', bilde: side('', 14) },
  { id: 'regneark-tom', slag: 'regneark', navn: 'Tomt regneark', bilde: side('', 0) },
  { id: 'regneark-budsjett', slag: 'regneark', navn: 'Budsjett', bilde: side('Budsjett 2027', 10) },
  { id: 'presentasjon-tom', slag: 'presentasjon', navn: 'Tom presentasjon', bilde: side('', 0) },
  { id: 'presentasjon-mork', slag: 'presentasjon', navn: 'Mørk', bilde: side('Tittel', 2) },
];

const t = (timer: number) => Date.now() - timer * 3_600_000;
const NYLIGE: StartFil[] = [
  { id: '1', navn: 'Årsrapport 2026.docx', sti: 'Min Drive › Jobb', tid: t(0.4), stjerne: true },
  { id: '2', navn: 'Budsjett 2027.xlsx', sti: 'Min Drive › Hjemme', tid: t(3) },
  { id: '3', navn: 'Søknad Firma AS.docx', sti: 'Min Drive › Jobb › Søknader', tid: t(26) },
  { id: '4', navn: 'Foredrag desember.pptx', sti: 'Min Drive › Jobb', tid: t(70) },
  { id: '5', navn: 'Referat styremøte.docx', sti: 'Delt av Ingrid Berg', tid: t(120) },
];
const DELT: StartFil[] = [
  { id: '5', navn: 'Referat styremøte.docx', sti: 'Delt av Ingrid Berg', tid: t(2), deltAv: 'Ingrid Berg', deltTid: t(2) },
  { id: '6', navn: 'Prosjektplan 2027.docx', sti: 'Delt av Per Hansen', tid: t(30), deltAv: 'Per Hansen', deltTid: t(30) },
  { id: '7', navn: 'Reisebudsjett.xlsx', sti: 'Delt av Per Hansen', tid: t(50), deltAv: 'Per Hansen', deltTid: t(50) },
  { id: '8', navn: 'Kickoff.pptx', sti: 'Delt av Per Hansen', tid: t(80), deltAv: 'Per Hansen', deltTid: t(80) },
];

export function demoKilde(): StartKilde {
  const vent = <T,>(v: T) => new Promise<T>((r) => setTimeout(() => r(v), 120));
  return {
    bruker: { navn: 'Kari Nordmann' },
    maler: () => vent(MALER),
    nylige: () => vent(NYLIGE),
    favoritter: () => vent(NYLIGE.filter((f) => f.stjerne)),
    delt: () => vent(DELT),
    åpne: (f) => console.info('Åpne', f.navn),
    opprett: (m) => console.info('Opprett', m.id),
    åpneFraMaskin: () => console.info('Åpne fra maskinen'),
    avbryt: () => console.info('Avbryt'),
    del: (f) => console.info('Del', f.navn),
    stjerne: () => undefined,
  };
}
