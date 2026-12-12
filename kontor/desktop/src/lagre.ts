// «Lagre en kopi» i dokumentvinduene: navn, plassering (en mappe i Skjold Drive, eller på maskinen) og filformat.
// Et eget lite vindu over dokumentet. Mappene hentes gjennom Rust (hent), og selve lagringen gjør Rust (lagre_kopi):
// den ber motoren om fila i formatet som er valgt, og skriver den dit brukeren valgte. Uten Tauri vises eksempeldata,
// så utseendet kan sjekkes i en nettleser (npm run dev:web, /lagre.html).
import '@fontsource/sora/400.css';
import '@fontsource/sora/500.css';
import '@fontsource/sora/600.css';
import '@fontsource/ibm-plex-mono/500.css';
import './lagre.css';

type Info = { navn: string; formater: [string, string][]; os: string };
type Entry = { id: string; name: string; path: string; type: string };

const tauri = '__TAURI_INTERNALS__' in window;
const q = new URLSearchParams(location.search);
// Mac: vinduet har ekte glass bak seg (glass_bak i src-tauri/src/lib.rs). Da er flatene som skal vise det, gjennomsiktige.
if (q.get('effekt') === '1') document.documentElement.classList.add('effekt');
const vindu = q.get('vindu') ?? '';

async function invoke<T>(cmd: string, args: Record<string, unknown> = {}): Promise<T> {
  if (!tauri) return demo(cmd, args) as T;
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(cmd, args);
}

function demo(cmd: string, args: Record<string, unknown>): unknown {
  if (cmd === 'lagre_info') {
    const navn = q.get('navn') ?? 'Kvartalsrapport.docx';
    const regneark = /\.(xlsx|ods|csv)$/i.test(navn);
    return {
      navn,
      os: q.get('os') ?? 'mac',
      formater: regneark
        ? [['xlsx', 'Excel-arbeidsbok (.xlsx)'], ['ods', 'OpenDocument-regneark (.ods)'], ['pdf', 'PDF (.pdf)'], ['csv', 'Kommadelt tekst (.csv)']]
        : [['docx', 'Word-dokument (.docx)'], ['odt', 'OpenDocument-tekst (.odt)'], ['pdf', 'PDF (.pdf)'], ['rtf', 'Rik tekst (.rtf)'], ['txt', 'Ren tekst (.txt)']],
    } satisfies Info;
  }
  if (cmd === 'hent') {
    const sti = decodeURIComponent(String(args.sti).split('path=')[1] ?? '/');
    const mapper: Record<string, string[]> = { '/': ['Dokumenter', 'Jobb', 'Skjold Kontor', 'Skole', 'Økonomi'], '/Jobb': ['Møter', 'Rapporter'] };
    return { entries: (mapper[sti] ?? []).map((n, i) => ({ id: String(i), name: n, path: (sti === '/' ? '' : sti) + '/' + n, type: 'folder' })) };
  }
  return null;
}

const IKON = {
  sky: '<path d="M7.5 18.5h10a4 4 0 0 0 .6-7.96A5.5 5.5 0 0 0 7.6 9.02 4.75 4.75 0 0 0 7.5 18.5z"/>',
  maskin: '<rect x="3.5" y="4.5" width="17" height="11.5" rx="1.5"/><path d="M8.5 20h7M12 16v4"/>',
  mappe: '<path d="M3.5 7.5A1.5 1.5 0 0 1 5 6h4.2l2 2H19a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 19 19H5a1.5 1.5 0 0 1-1.5-1.5z"/>',
  høyre: '<path d="m9.5 6 6 6-6 6"/>',
  opp: '<path d="M14.5 5.5 8 12l6.5 6.5"/>',
};
const svg = (d: string) => `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const skjema = document.getElementById('lagre') as HTMLFormElement;
let sted: 'drive' | 'maskin' = 'drive';
let mappe = '/';
let info: Info;

function mappenavn(sti: string) {
  return sti === '/' ? 'Min Drive' : sti.split('/').pop()!;
}

async function visMapper() {
  const liste = skjema.querySelector<HTMLDivElement>('.mapper')!;
  const sti = skjema.querySelector<HTMLDivElement>('.sti')!;
  const deler = mappe === '/' ? [] : mappe.split('/').slice(1);
  sti.innerHTML =
    (mappe === '/' ? '' : `<button type="button" class="opp" aria-label="Opp én mappe">${svg(IKON.opp)}</button>`) +
    ['Min Drive', ...deler].map((d, i) => `<span${i === deler.length ? ' class="her"' : ''}>${esc(d)}</span>`).join('<i>›</i>');
  sti.querySelector('.opp')?.addEventListener('click', () => {
    mappe = mappe.slice(0, mappe.lastIndexOf('/')) || '/';
    void visMapper();
  });
  liste.innerHTML = '<p class="tom">Henter mappene …</p>';
  try {
    const svar = await invoke<{ entries: Entry[] }>('hent', { sti: `/api/files?path=${encodeURIComponent(mappe)}` });
    const mapper = (svar?.entries ?? []).filter((e) => e.type === 'folder');
    liste.innerHTML = mapper.length
      ? mapper.map((m) => `<button type="button" data-sti="${esc(m.path)}">${svg(IKON.mappe)}<span>${esc(m.name)}</span>${svg(IKON.høyre)}</button>`).join('')
      : '<p class="tom">Ingen mapper her. Kopien lagres i denne mappa.</p>';
    liste.querySelectorAll<HTMLButtonElement>('button').forEach((b) =>
      b.addEventListener('click', () => {
        mappe = b.dataset.sti!;
        void visMapper();
      }),
    );
  } catch (e) {
    liste.innerHTML = `<p class="tom feil">${esc(typeof e === 'string' ? e : 'Fikk ikke hentet mappene.')}</p>`;
  }
  const knapp = skjema.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  knapp.title = `Lagres i ${mappenavn(mappe)}`;
}

function velgSted(s: typeof sted) {
  sted = s;
  skjema.querySelectorAll<HTMLButtonElement>('.steder button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.sted === s)));
  skjema.classList.toggle('maskin', s === 'maskin');
  const knapp = skjema.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  knapp.textContent = s === 'maskin' ? 'Velg mappe …' : 'Lagre';
}

function feil(t: string) {
  const f = skjema.querySelector<HTMLParagraphElement>('.feil-linje')!;
  f.textContent = t;
}

async function start() {
  info = await invoke<Info>('lagre_info', { vindu });
  document.documentElement.classList.toggle('mac', info.os === 'mac');
  const maskin = info.os === 'mac' ? 'På min Mac' : 'På denne PC-en';
  const base = info.navn.replace(/\.[^.]+$/, '') || 'Dokument';
  const ext = (info.navn.match(/\.([^.]+)$/)?.[1] ?? '').toLowerCase();
  skjema.innerHTML = `
    <h1>Lagre en kopi</h1>
    <label class="rad"><span>Navn</span><input name="navn" value="${esc(base)} – kopi" spellcheck="false" required /></label>
    <div class="rad"><span>Plassering</span>
      <div class="plassering">
        <div class="steder" role="group" aria-label="Plassering">
          <button type="button" data-sted="drive" aria-pressed="true">${svg(IKON.sky)}Skjold Drive</button>
          <button type="button" data-sted="maskin" aria-pressed="false">${svg(IKON.maskin)}${maskin}</button>
        </div>
        <div class="drive">
          <div class="sti"></div>
          <div class="mapper" role="list"></div>
        </div>
        <p class="maskin-tekst">Du velger mappe og filnavn i neste steg.</p>
      </div>
    </div>
    <label class="rad"><span>Filformat</span>
      <select name="format">${info.formater.map(([f, t]) => `<option value="${esc(f)}"${f === ext ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>
    </label>
    <p class="feil-linje" role="alert"></p>
    <footer>
      <button type="button" class="knapp avbryt">Avbryt</button>
      <button type="submit" class="knapp gull">Lagre</button>
    </footer>`;
  skjema.querySelectorAll<HTMLButtonElement>('.steder button').forEach((b) => b.addEventListener('click', () => velgSted(b.dataset.sted as typeof sted)));
  skjema.querySelector('.avbryt')!.addEventListener('click', () => void lukk());
  const navn = skjema.querySelector<HTMLInputElement>('input[name="navn"]')!;
  navn.focus();
  navn.select();
  await visMapper();
}

async function lukk() {
  if (tauri) await invoke('lukk_lagre', { vindu }).catch(() => window.close());
}

skjema.addEventListener('submit', async (e) => {
  e.preventDefault();
  const data = new FormData(skjema);
  const navn = String(data.get('navn') ?? '').trim();
  if (!navn) return feil('Skriv et navn.');
  if (/[\\/:*?"<>|]/.test(navn)) return feil('Navnet kan ikke ha \\ / : * ? " < > |.');
  feil('');
  try {
    await invoke('lagre_kopi', { vindu, navn, format: String(data.get('format')), sted, mappe });
  } catch (x) {
    feil(typeof x === 'string' ? x : 'Kunne ikke lagre kopien.');
  }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') void lukk();
});

start().catch((e) => {
  skjema.innerHTML = `<p class="feil-linje">${esc(typeof e === 'string' ? e : 'Noe gikk galt.')}</p>`;
});
