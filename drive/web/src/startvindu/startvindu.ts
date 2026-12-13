// Startvinduet i Skjold Kontor: det samme i Drive-web (/kontor/ny) og i skrivebordsprogrammet (kontor/desktop, som
// importerer denne fila). Ligger i drive/web fordi Docker-imaget til Drive bare ser drive/.
//
// Oppsettet følger startvinduet i de store kontorpakkene: smal skinne til venstre (profil, Hjem, Ny, Nylig, Delt,
// Åpne), «Maler» som en rad med sider, «Anbefalt» (det andre har delt med deg), fanene Alle / Favoritter over en
// tabell (klikk velger en rad, dobbeltklikk eller Enter åpner), og Avbryt / Opprett eller Åpne nede til høyre. Utseendet er Skjolds eget: Sora og IBM Plex Mono, nesten
// svarte flater og Skjold-gull som aksent. Ingen logoer, ikoner eller navn fra andre.
//
// Ren TypeScript uten rammeverk og uten npm-pakker, så Drive-web (Preact) og skrivebordsprogrammet (Vite) kan bruke
// samme fil. Dataene kommer fra en `StartKilde` (Drive-API-et på web, Rust-kommandoene i skrivebordsprogrammet).

export type Slag = 'dokument' | 'regneark' | 'presentasjon';

export interface StartMal {
  id: string;
  slag: Slag;
  navn: string;
  bilde: string;
  beskrivelse?: string;
  /** Egen rad øverst i «Ny fra mal», f.eks. «Hjem og økonomi» (de norske malene). */
  gruppe?: string;
}

export interface StartFil {
  id: string;
  navn: string;
  /** Mappa filen ligger i, f.eks. «Min Drive › Jobb». */
  sti: string;
  /** Sist åpnet av deg (ms), eller sist endret når du ikke har åpnet den. */
  tid: number;
  stjerne?: boolean;
  /** Den som delte filen med deg. */
  deltAv?: string | null;
  deltTid?: number | null;
}

export interface StartKilde {
  bruker: { navn: string; bilde?: string | null };
  maler(): Promise<StartMal[]>;
  nylige(): Promise<StartFil[]>;
  favoritter(): Promise<StartFil[]>;
  delt(): Promise<StartFil[]>;
  åpne(f: StartFil): void;
  opprett(mal: StartMal): Promise<void> | void;
  /** «Åpne»: en fil fra maskinen (lastes opp til Drive og åpnes). */
  åpneFraMaskin?(): void;
  avbryt?(): void;
  del?(f: StartFil): void;
  stjerne?(f: StartFil, på: boolean): Promise<void> | void;
  meny?(f: StartFil, anker: HTMLElement): void;
  /** «Hva er nytt»: knappen nederst i skinnen viser nyhetene igjen (Kontor for Mac og Windows). */
  nyheter?(): void;
}

export const SLAG_NAVN: Record<Slag, string> = { dokument: 'Dokument', regneark: 'Regneark', presentasjon: 'Presentasjon' };
export const SLAG_FARGE: Record<Slag, string> = { dokument: '#7a8cff', regneark: '#5fb3a1', presentasjon: '#d9a441' };

const ext = (navn: string) => (navn.lastIndexOf('.') > 0 ? navn.slice(navn.lastIndexOf('.') + 1).toLowerCase() : '');
export function slagFor(navn: string): Slag {
  const t = ext(navn);
  if (['xlsx', 'xls', 'ods', 'csv', 'xltx', 'fods'].includes(t)) return 'regneark';
  if (['pptx', 'ppt', 'odp', 'potx', 'ppsx', 'fodp'].includes(t)) return 'presentasjon';
  return 'dokument';
}

/** «I dag 14:05», «I går 09:12», «28. nov.», «28.11.2025». */
export function når(ms: number, nå = Date.now()): string {
  if (!ms) return '';
  const d = new Date(ms);
  const idag = new Date(nå);
  idag.setHours(0, 0, 0, 0);
  const kl = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  if (ms >= idag.getTime()) return `I dag ${kl}`;
  if (ms >= idag.getTime() - 86_400_000) return `I går ${kl}`;
  const mnd = ['jan.', 'feb.', 'mars', 'april', 'mai', 'juni', 'juli', 'aug.', 'sep.', 'okt.', 'nov.', 'des.'][d.getMonth()];
  return d.getFullYear() === idag.getFullYear() ? `${d.getDate()}. ${mnd}` : `${d.getDate()}.${d.getMonth() + 1}.${d.getFullYear()}`;
}

export function initialer(navn: string): string {
  const d = navn.trim().split(/\s+/).filter(Boolean);
  return ((d[0]?.[0] ?? '?') + (d.length > 1 ? d[d.length - 1]![0] : '')).toUpperCase();
}

// ---------- ikonene (egne, enkle strektegninger) ----------
const S = (inner: string, s = 20) =>
  `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
const IKON = {
  hjem: S('<path d="M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5h-5v5H5a1 1 0 0 1-1-1z"/>', 22),
  ny: S('<path d="M7 3.5h7l4.5 4.5v12a.5.5 0 0 1-.5.5H7a.5.5 0 0 1-.5-.5V4a.5.5 0 0 1 .5-.5z"/><path d="M14 3.5V8h4.5M12.5 11v6M9.5 14h6"/>', 22),
  nylig: S('<circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/>', 22),
  delt: S('<circle cx="9" cy="9" r="3"/><path d="M3.5 19c.6-3 2.8-4.8 5.5-4.8s4.9 1.8 5.5 4.8"/><circle cx="17" cy="8" r="2.4"/><path d="M15.8 13.6c2.3.2 3.9 1.8 4.4 4.4"/>', 22),
  åpne: S('<path d="M3.5 7.5a1 1 0 0 1 1-1h4.2l2 2h8.8a1 1 0 0 1 1 1v8.5a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1z"/>', 22),
  pil: S('<path d="m9 6 6 6-6 6"/>', 16),
  søk: S('<circle cx="11" cy="11" r="6"/><path d="m20 20-4.5-4.5"/>', 16),
  stjerne: S('<path d="m12 4 2.4 5 5.4.6-4 3.7 1.1 5.3L12 16l-4.9 2.6 1.1-5.3-4-3.7 5.4-.6z"/>', 17),
  del: S('<path d="M12 15V4M8 8l4-4 4 4"/><path d="M6 12v6.5a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V12"/>', 17),
  mer: S('<circle cx="6" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="18" cy="12" r="1.2"/>', 17),
  sorter: S('<path d="m8 10 4-4 4 4M8 14l4 4 4-4"/>', 14),
  nytt: S('<path d="M12 3.5l1.9 4.6 4.6 1.9-4.6 1.9L12 16.5l-1.9-4.6L5.5 10l4.6-1.9z"/><path d="M18.5 15.5l.8 1.9 1.9.8-1.9.8-.8 1.9-.8-1.9-1.9-.8 1.9-.8z"/>', 22),
};
const FIL_IKON: Record<Slag, string> = {
  dokument: '<path d="M7 3.5h7l4.5 4.5v12a.5.5 0 0 1-.5.5H7a.5.5 0 0 1-.5-.5V4a.5.5 0 0 1 .5-.5z"/><path d="M9.5 11h5M9.5 14h5M9.5 17h3"/>',
  regneark: '<rect x="4.5" y="4.5" width="15" height="15" rx="1.5"/><path d="M4.5 9.5h15M4.5 14.5h15M10 4.5v15"/>',
  presentasjon: '<rect x="3.5" y="5" width="17" height="11" rx="1.5"/><path d="M12 16v3.5M8.5 19.5h7M8 12.5l2.5-2.5 2 2 3-3.5"/>',
};
const filIkon = (s: Slag) => `<span class="sv-filikon" style="--slag:${SLAG_FARGE[s]}">${S(FIL_IKON[s], 18)}</span>`;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

type Side = 'hjem' | 'ny' | 'nylig' | 'delt';
type Fane = 'nylige' | 'favoritter' | 'delt';

export interface StartValg {
  slag: Slag;
  /** Lys eller mørk. Standard: systemets. */
  tema?: 'lys' | 'mork';
  /** Tittellinje med plass til trafikklysene på Mac (skrivebordsprogrammet). */
  mac?: boolean;
  /**
   * Programmene vinduet viser maler for (standard alle tre). Skjold Dokument, Regneark og Presentasjon for Mac og
   * Windows har bare sitt eget; da viser «Ny» bare de malene.
   */
  programmer?: Slag[];
}

/** Tegner startvinduet i `rot`. Gir en funksjon som rydder opp. */
export function startvindu(rot: HTMLElement, kilde: StartKilde, valg: StartValg): () => void {
  const st = {
    side: 'hjem' as Side,
    fane: 'nylige' as Fane,
    slag: valg.slag,
    maler: [] as StartMal[],
    valgt: null as StartMal | null,
    lister: { nylige: null, favoritter: null, delt: null } as Record<Fane, StartFil[] | null>,
    feil: { nylige: '', favoritter: '', delt: '' } as Record<Fane, string>,
    sort: { kol: 'tid' as 'navn' | 'tid', ned: true },
    søk: '',
    lukket: { maler: false, anbefalt: false },
    oppretter: false,
    /** Raden som er valgt i tabellen (id). Da blir hovedknappen «Åpne». */
    valgtFil: null as string | null,
  };
  // Pekeskjerm: ett trykk åpner (ingen dobbeltklikk der).
  const trykkskjerm = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  let død = false;
  // Bevegelse: innholdet toner inn bare når noe nytt kommer (ny side, ny fane, en liste som er hentet), ikke hver gang
  // vinduet tegnes på nytt (f.eks. når en rad velges). `utvidet`: seksjonen som nettopp ble åpnet.
  let forrigeInnhold = '';
  let utvidet: string | null = null;
  const programmer: Slag[] = valg.programmer?.length ? valg.programmer : ['dokument', 'regneark', 'presentasjon'];

  rot.classList.add('sv');
  if (valg.mac) rot.classList.add('sv-mac');
  if (valg.tema) rot.dataset.tema = valg.tema;

  const hent = (f: Fane) => {
    const p = f === 'nylige' ? kilde.nylige() : f === 'favoritter' ? kilde.favoritter() : kilde.delt();
    p.then((l) => { st.lister[f] = l; }).catch((e: unknown) => { st.lister[f] = []; st.feil[f] = e instanceof Error ? e.message : 'Kunne ikke hente lista'; })
      .finally(() => !død && tegn());
  };
  kilde.maler().then((m) => {
    st.maler = m.filter((x) => programmer.includes(x.slag));
    st.valgt = m.find((x) => x.slag === st.slag) ?? null;
  }).catch(() => undefined).finally(() => !død && tegn());
  hent('nylige');
  hent('delt');

  const malKort = (m: StartMal) => `
    <button class="sv-mal${st.valgt?.id === m.id && !st.valgtFil ? ' valgt' : ''}${m.slag === 'presentasjon' ? ' bred' : ''}" data-mal="${esc(m.id)}" title="${esc(m.beskrivelse ? `${m.navn} – ${m.beskrivelse}` : m.navn)}">
      <span class="sv-side"><img src="${esc(m.bilde)}" alt="" loading="lazy" draggable="false"></span>
      <span class="sv-malnavn">${esc(m.navn)}</span>
    </button>`;

  const seksjon = (id: 'maler' | 'anbefalt', tittel: string, innhold: string, høyre = '') => `
    <section class="sv-seksjon${st.lukket[id] ? ' lukket' : ''}${utvidet === id ? ' sv-utvid' : ''}">
      <header><button class="sv-seksjonsknapp" data-lukk="${id}" aria-expanded="${!st.lukket[id]}"><span class="sv-chevron">${IKON.pil}</span>${tittel}</button>${høyre}</header>
      ${st.lukket[id] ? '' : innhold}
    </section>`;

  const forhånd = (f: StartFil) => {
    const s = slagFor(f.navn);
    if (s === 'regneark') return `<span class="sv-ark">${'<i></i>'.repeat(24)}</span>`;
    if (s === 'presentasjon') return '<span class="sv-lysbilde"><b></b><i></i><i></i></span>';
    return '<span class="sv-tekst"><b></b><i></i><i></i><i></i><i class="kort"></i><i></i><i></i><i class="kort"></i></span>';
  };

  const anbefalt = () => {
    const l = (st.lister.delt ?? []).filter((f) => f.deltAv).slice(0, 6);
    if (!st.lister.delt) return `<div class="sv-anbefalt sv-skjelett" aria-label="Henter">${'<span class="sv-kort"></span>'.repeat(3)}</div>`;
    if (!l.length) return '<div class="sv-tom">Når noen deler et dokument med deg, kommer det her.</div>';
    return `<div class="sv-anbefalt">${l.map((f) => `
      <button class="sv-kort" data-apne="${esc(f.id)}" data-liste="delt">
        <span class="sv-kort-topp"><span class="sv-avatar liten">${esc(initialer(f.deltAv ?? ''))}</span><span><b>${esc(f.deltAv ?? '')}</b> delte dette<br><small>${esc(når(f.deltTid ?? f.tid))}</small></span></span>
        <span class="sv-kort-side">${forhånd(f)}</span>
        <span class="sv-kort-bunn">${filIkon(slagFor(f.navn))}<span><b>${esc(f.navn)}</b><small>${esc(f.sti)}</small></span></span>
      </button>`).join('')}</div>`;
  };

  const tabell = () => {
    const l = st.lister[st.fane];
    if (!l) return `<div class="sv-skjelett sv-skjelett-rader" aria-label="Henter">${'<span><i></i><b></b><em></em></span>'.repeat(5)}</div>`;
    if (st.feil[st.fane]) return `<div class="sv-tom">${esc(st.feil[st.fane])}</div>`;
    const q = st.søk.trim().toLowerCase();
    const rader = l.filter((f) => !q || f.navn.toLowerCase().includes(q) || f.sti.toLowerCase().includes(q)).sort((a, b) => {
      const r = st.sort.kol === 'navn' ? a.navn.localeCompare(b.navn, 'nb') : a.tid - b.tid;
      return st.sort.ned ? -r : r;
    });
    if (!rader.length) {
      const tom = q ? 'Ingen treff.' : st.fane === 'favoritter' ? 'Merk filer med stjerne, så kommer de her.' : st.fane === 'delt' ? 'Ingen har delt noe med deg ennå.' : 'Filene du åpner, kommer her.';
      return `<div class="sv-tom">${tom}</div>`;
    }
    const pil = (k: 'navn' | 'tid') => (st.sort.kol === k ? `<span class="sv-sortpil${st.sort.ned ? ' ned' : ''}">${IKON.sorter}</span>` : '');
    return `<table class="sv-tabell"><thead><tr>
        <th><button data-sorter="navn">Navn ${pil('navn')}</button></th>
        <th class="sv-tidkol"><button data-sorter="tid">${st.fane === 'delt' ? 'Delt med deg' : 'Sist åpnet av deg'} ${pil('tid')}</button></th>
        <th class="sv-handlingkol"><span class="skjult-tekst">Handlinger</span></th></tr></thead>
      <tbody>${rader.map((f) => `<tr data-apne="${esc(f.id)}" data-liste="${st.fane}" tabindex="0"${st.valgtFil === f.id ? ' class="valgt" aria-selected="true"' : ''}>
        <td><span class="sv-navncelle">${filIkon(slagFor(f.navn))}<span><b>${esc(f.navn)}</b><small>${esc(f.sti)}</small></span></span></td>
        <td class="sv-tidkol">${esc(når(f.tid))}</td>
        <td class="sv-handlingkol"><span class="sv-handlinger">
          ${kilde.del ? `<button data-del="${esc(f.id)}" title="Del" aria-label="Del">${IKON.del}</button>` : ''}
          ${kilde.stjerne ? `<button data-stjerne="${esc(f.id)}" class="${f.stjerne ? 'på' : ''}" title="${f.stjerne ? 'Fjern stjerne' : 'Stjernemerk'}" aria-label="Stjerne">${IKON.stjerne}</button>` : ''}
          ${kilde.meny ? `<button data-meny="${esc(f.id)}" title="Mer" aria-label="Mer">${IKON.mer}</button>` : ''}
        </span></td></tr>`).join('')}</tbody></table>`;
  };

  const maler = (slag?: Slag) => st.maler.filter((m) => !slag || m.slag === slag);

  function hoved(): string {
    if (st.side === 'ny') {
      // «Ny fra mal»: gruppene først (f.eks. «Hjem og økonomi»), så resten per program.
      const grupper = [...new Set(st.maler.map((m) => m.gruppe).filter((g): g is string => Boolean(g)))];
      return '<h1 class="sv-sidetittel">Ny fra mal</h1>'
        + grupper.map((g) => `
        <section class="sv-seksjon"><header><h2>${esc(g)}</h2></header><div class="sv-maler bryt">${st.maler.filter((m) => m.gruppe === g).map(malKort).join('')}</div></section>`).join('')
        + programmer.map((s) => `
        <section class="sv-seksjon"><header><h2>${SLAG_NAVN[s]}</h2></header><div class="sv-maler bryt">${maler(s).filter((m) => !m.gruppe).map(malKort).join('')}</div></section>`).join('');
    }
    const faner = `<div class="sv-faner" role="tablist">${(['nylige', 'favoritter'] as Fane[]).map((f) =>
      `<button role="tab" data-fane="${f}" aria-selected="${st.fane === f}">${f === 'nylige' ? 'Alle' : 'Favoritter'}</button>`).join('')}</div>`;
    if (st.side === 'nylig' || st.side === 'delt') return `<h1 class="sv-sidetittel">${st.side === 'nylig' ? 'Nylig' : 'Delt med meg'}</h1>${tabell()}`;
    return seksjon('maler', 'Maler', `<div class="sv-maler">${maler(st.slag).map(malKort).join('')}</div>`, '<button class="sv-lenke" data-side="ny">Flere maler <span>›</span></button>')
      + seksjon('anbefalt', 'Anbefalt', anbefalt())
      + `<section class="sv-seksjon">${faner}${tabell()}</section>`;
  }

  function tegn() {
    const navn = `Skjold ${SLAG_NAVN[st.slag]}`;
    const aktiv = (s: Side) => (st.side === s ? ' aktiv' : '');
    const fokus = document.activeElement instanceof HTMLInputElement && rot.contains(document.activeElement);
    // Behold rulleposisjonen når vinduet tegnes på nytt (f.eks. når en rad velges).
    const rull = rot.querySelector<HTMLElement>('.sv-rull')?.scrollTop ?? 0;
    const innhold = `${st.side}|${st.fane}|${Boolean(st.lister[st.fane])}|${Boolean(st.lister.delt)}|${st.maler.length > 0}|${st.sort.kol}|${st.sort.ned}`;
    const nytt = innhold !== forrigeInnhold;
    forrigeInnhold = innhold;
    rot.innerHTML = `
      <header class="sv-tittellinje" data-tauri-drag-region>
        <span class="sv-tittel" data-tauri-drag-region><span class="sv-merke" data-tauri-drag-region>SKJOLD</span> ${SLAG_NAVN[st.slag]}</span>
        <label class="sv-søk">${IKON.søk}<input type="search" placeholder="Søk" aria-label="Søk i filene" value="${esc(st.søk)}"></label>
      </header>
      <div class="sv-kropp">
        <nav class="sv-skinne" aria-label="${esc(navn)}">
          <div class="sv-profil" title="${esc(kilde.bruker.navn)}">
            ${kilde.bruker.bilde ? `<img class="sv-avatar" src="${esc(kilde.bruker.bilde)}" alt="">` : `<span class="sv-avatar">${esc(initialer(kilde.bruker.navn))}</span>`}
            <span class="sv-profilnavn">${esc(kilde.bruker.navn.split(' ')[0] ?? '')}</span>
          </div>
          <button class="sv-skinneknapp${aktiv('hjem')}" data-side="hjem">${IKON.hjem}<span>Hjem</span></button>
          <button class="sv-skinneknapp${aktiv('ny')}" data-side="ny" title="Ny fra mal">${IKON.ny}<span>Ny</span></button>
          <button class="sv-skinneknapp${aktiv('nylig')}" data-side="nylig">${IKON.nylig}<span>Nylige</span></button>
          <button class="sv-skinneknapp${aktiv('delt')}" data-side="delt">${IKON.delt}<span>Delt</span></button>
          ${kilde.åpneFraMaskin ? `<button class="sv-skinneknapp" data-handling="åpne">${IKON.åpne}<span>Åpne</span></button>` : ''}
          ${kilde.nyheter ? `<button class="sv-skinneknapp sv-skinne-bunn" data-handling="nyheter" title="Hva er nytt">${IKON.nytt}<span>Nytt</span></button>` : ''}
        </nav>
        <main class="sv-hoved">
          <div class="sv-rull${nytt ? ' sv-inn' : ''}">${hoved()}</div>
          <footer class="sv-bunn">
            ${kilde.avbryt ? '<button class="sv-knapp" data-handling="avbryt">Avbryt</button>' : ''}
            ${valgtFil()
              ? '<button class="sv-knapp hoved" data-handling="apne-valgt">Åpne</button>'
              : `<button class="sv-knapp hoved" data-handling="opprett"${!st.valgt || st.oppretter ? ' disabled' : ''}>${st.oppretter ? 'Oppretter …' : 'Opprett'}</button>`}
          </footer>
        </main>
      </div>`;
    utvidet = null;
    const r = rot.querySelector<HTMLElement>('.sv-rull');
    if (r && rull) r.scrollTop = rull;
    if (fokus) {
      const i = rot.querySelector<HTMLInputElement>('.sv-søk input');
      i?.focus();
      i?.setSelectionRange(i.value.length, i.value.length);
    }
  }

  const finnFil = (id: string, liste: string | undefined) =>
    (st.lister[(liste as Fane) || st.fane] ?? []).find((f) => f.id === id) ?? Object.values(st.lister).flat().find((f) => f?.id === id);
  const valgtFil = () => (st.valgtFil ? finnFil(st.valgtFil, undefined) ?? null : null);

  const opprett = async () => {
    if (!st.valgt || st.oppretter) return;
    st.oppretter = true;
    tegn();
    try {
      await kilde.opprett(st.valgt);
    } finally {
      st.oppretter = false;
      if (!død) tegn();
    }
  };

  const klikk = (ev: MouseEvent) => {
    const el = (ev.target as HTMLElement).closest<HTMLElement>('button, tr[data-apne]');
    if (!el || !rot.contains(el)) return;
    const d = el.dataset;
    if (d.side) {
      st.side = d.side as Side;
      st.valgtFil = null;
      if (st.side === 'nylig') st.fane = 'nylige';
      if (st.side === 'delt') st.fane = 'delt';
    } else if (d.lukk) {
      const id = d.lukk as 'maler' | 'anbefalt';
      st.lukket[id] = !st.lukket[id];
      if (!st.lukket[id]) utvidet = id;
    }
    else if (d.fane) {
      st.fane = d.fane as Fane;
      if (!st.lister[st.fane]) hent(st.fane);
    } else if (d.sorter) {
      const k = d.sorter as 'navn' | 'tid';
      st.sort = { kol: k, ned: st.sort.kol === k ? !st.sort.ned : k === 'tid' };
    } else if (d.mal) {
      const m = st.maler.find((x) => x.id === d.mal);
      if (m && st.valgt?.id === m.id && ev.detail >= 2) return void opprett();
      if (m) { st.valgt = m; st.slag = m.slag; st.valgtFil = null; }
    } else if (d.handling === 'opprett') return void opprett();
    else if (d.handling === 'apne-valgt') { const f = valgtFil(); if (f) kilde.åpne(f); return; }
    else if (d.handling === 'avbryt') return kilde.avbryt?.();
    else if (d.handling === 'åpne') return kilde.åpneFraMaskin?.();
    else if (d.handling === 'nyheter') return kilde.nyheter?.();
    else if (d.del) { const f = finnFil(d.del, undefined); if (f) kilde.del?.(f); return; }
    else if (d.meny) { const f = finnFil(d.meny, undefined); if (f) kilde.meny?.(f, el); return; }
    else if (d.stjerne) {
      const f = finnFil(d.stjerne, undefined);
      if (!f) return;
      f.stjerne = !f.stjerne;
      void Promise.resolve(kilde.stjerne?.(f, f.stjerne)).then(() => { st.lister.favoritter = null; if (st.fane === 'favoritter') hent('favoritter'); });
    } else if (d.apne) {
      // Klikk velger raden (gull), dobbeltklikk åpner. På pekeskjerm åpner ett trykk.
      const f = finnFil(d.apne, d.liste);
      if (!f) return;
      if (trykkskjerm || ev.detail >= 2) return kilde.åpne(f);
      st.valgtFil = f.id;
      tegn();
      rot.querySelector<HTMLElement>('tr.valgt')?.focus({ preventScroll: true });
      return;
    }
    else return;
    tegn();
  };
  const tast = (ev: KeyboardEvent) => {
    const t = ev.target as HTMLElement;
    if (ev.key === 'Enter' && t.matches('tr[data-apne]')) { const f = finnFil(t.dataset.apne!, t.dataset.liste); if (f) kilde.åpne(f); }
    if (ev.key === 'Escape' && st.valgtFil) { st.valgtFil = null; tegn(); return; }
    if (ev.key === 'Escape' && kilde.avbryt) kilde.avbryt();
  };
  const skriv = (ev: Event) => {
    const t = ev.target as HTMLInputElement;
    if (!t.matches('.sv-søk input')) return;
    st.søk = t.value;
    if (st.side === 'hjem' && st.søk) st.side = 'nylig';
    tegn();
  };
  rot.addEventListener('click', klikk);
  rot.addEventListener('keydown', tast);
  rot.addEventListener('input', skriv);
  tegn();
  return () => {
    død = true;
    rot.removeEventListener('click', klikk);
    rot.removeEventListener('keydown', tast);
    rot.removeEventListener('input', skriv);
    rot.innerHTML = '';
    rot.classList.remove('sv', 'sv-mac');
  };
}
