import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { api, type Entry } from '../api';
import { bytes, folderColor, kind, KIND_COLOR, LABEL_COLORS, shortDate, SNARVEI, snarveiApp, visNavn, when, type SortBy } from '../format';
import { LaastMappeIkon } from '../views/Laast';
import { AppTileArt, SnarveiArt } from './art';
import { useDrive, type Selection } from '../ctx';
import { Icon, kindIcon } from './icons';
import { Avatar } from './ui';

/** Dokumenter, regneark, presentasjoner, tekst og PDF får miniatyren av første side som et ark (.miniatyr.side i drive.css). */
const SIDE = new Set(['document', 'sheet', 'slides', 'text', 'pdf']);
const erSide = (e: Entry) => SIDE.has(kind(e));

/**
 * Miniatyr fra /api/thumb, ellers reserven. Bildet tones inn når det er lastet. Dokumenter lages i bakgrunnen
 * etter lagring: finnes miniatyren ikke ennå (404), vises reserven, og vi prøver én gang til etter noen sekunder.
 *
 * Tilstanden hører til én versjon av fila (nøkkelen er id + etag), så en ny versjon gir en ny komponent. Før ble
 * tilstanden nullstilt i en effekt etter tegningen; kom `load` eller `error` før effekten (bilde fra hurtigbufferen,
 * rask 404), ble bildet stående usynlig (opacity 0) på svart flate, uten miniatyr og uten ikon.
 */
export function Thumb(p: { e: Entry; size?: number; icon?: number }) {
  return <ThumbVersjon key={`${p.e.id}:${p.e.etag}`} {...p} />;
}

function ThumbVersjon({ e, size = 256, icon = 44 }: { e: Entry; size?: number; icon?: number }) {
  const [bad, setBad] = useState(false);
  const [forsøk, setForsøk] = useState(0);
  const [lastet, setLastet] = useState(false);
  useEffect(() => {
    if (!bad || forsøk > 0 || !erSide(e)) return;
    const t = setTimeout(() => {
      setForsøk(1);
      setBad(false);
    }, 6000);
    return () => clearTimeout(t);
  }, [bad, forsøk]);
  const k = kind(e);
  const app = snarveiApp(e);
  if (app) return <span class="fil-ikon"><AppTileArt id={app} color={SNARVEI[app].farge} size={icon} /></span>;
  if (e.has_thumb && !bad) {
    const src = api.thumb(e, size) + (forsøk ? `&r=${forsøk}` : '');
    return <img class={`miniatyr${erSide(e) ? ' side' : ''}${lastet ? ' lastet' : ''}`} src={src} alt="" loading="lazy" decoding="async" onLoad={() => setLastet(true)} onError={() => setBad(true)} />;
  }
  if (k === 'folder') return <span class="fil-ikon"><Icon name="drive" size={icon} fill color={folderColor(e)} /></span>;
  if (erSide(e)) return <ArkReserve e={e} icon={icon} />;
  return <span class="fil-ikon" style={{ color: KIND_COLOR[k] }}><Icon name={kindIcon(k)} size={icon} /></span>;
}

/**
 * Reserven for dokumenter uten miniatyr (ikke laget ennå, eller motoren svarte ikke): et ark i typefargen med stort
 * ikon og filendelsen. I små flater (lister) er det bare ikonet (drive.css).
 */
function ArkReserve({ e, icon }: { e: Entry; icon: number }) {
  const k = kind(e);
  const i = e.name.lastIndexOf('.');
  const ext = i > 0 ? e.name.slice(i + 1, i + 6).toUpperCase() : '';
  return (
    <span class="fil-ikon ark-reserve" style={{ color: KIND_COLOR[k], '--farge': KIND_COLOR[k] } as Record<string, string>}>
      <Icon name={kindIcon(k)} size={icon} />
      {ext && <b class="ark-endelse">{ext}</b>}
    </span>
  );
}

const PEEK = /^(text\/|application\/(json|xml))/;
/** De første linjene av en tekstfil, som forhåndsvisning i store kort. */
function TextPeek({ e }: { e: Entry }) {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    let stop = false;
    fetch(`/api/files/download?id=${encodeURIComponent(e.id)}&inline=1&peek=1`, { headers: { range: 'bytes=0-1200' }, credentials: 'same-origin' })
      .then((r) => (r.ok ? r.text() : ''))
      .then((t) => !stop && setText(t))
      .catch(() => undefined);
    return () => {
      stop = true;
    };
  }, [e.id, e.etag]);
  if (!text) return <span class="fil-ikon" style={{ color: KIND_COLOR[kind(e)] }}><Icon name={kindIcon(kind(e))} size={52} /></span>;
  return <pre class="tekst-titt" aria-hidden="true">{text}</pre>;
}

/** Kortet for en snarvei: tittelen og utdraget fra snarveien (hvis den har et), med appens flis. */
function SnarveiPeek({ e }: { e: Entry }) {
  const app = snarveiApp(e)!;
  const [utdrag, setUtdrag] = useState<string | undefined>();
  useEffect(() => {
    let stop = false;
    fetch(`/api/files/download?id=${encodeURIComponent(e.id)}&inline=1&peek=1`, { credentials: 'same-origin' })
      .then((r) => (r.ok && Number(r.headers.get('content-length') ?? 0) < 16384 ? r.json() : null))
      .then((j) => !stop && typeof j?.utdrag === 'string' && setUtdrag(j.utdrag.slice(0, 300)))
      .catch(() => undefined);
    return () => {
      stop = true;
    };
  }, [e.id, e.etag]);
  return <SnarveiArt app={app} color={SNARVEI[app].farge} tittel={visNavn(e)} utdrag={utdrag} />;
}

/** «Skriv» / «Notat»: merket som sier hvilken app dokumentet åpnes i. */
export function AppBadge({ e }: { e: Entry }) {
  const app = snarveiApp(e);
  if (!app) return null;
  return <span class="app-merke" style={{ '--app': SNARVEI[app].farge } as Record<string, string>}>{SNARVEI[app].navn}</span>;
}

/** Lite, farget typeikon (foran navnet). */
export function TypeIcon({ e, size = 20 }: { e: Entry; size?: number }) {
  const k = kind(e);
  if (k === 'folder' && e.locked) return <LaastMappeIkon color={folderColor(e)} size={size} />;
  if (k === 'folder') return <Icon name="drive" size={size} fill color={folderColor(e)} />;
  const app = snarveiApp(e);
  if (app) return <span class="type-ikon" title={`Åpnes i ${SNARVEI[app].produkt}`}><AppTileArt id={app} color={SNARVEI[app].farge} size={size} /></span>;
  return <span class="type-ikon" style={{ color: KIND_COLOR[k] }}><Icon name={kindIcon(k)} size={size} /></span>;
}

export function LabelDots({ e }: { e: Entry }) {
  if (!e.labels?.length) return null;
  return (
    <span class="etikett-prikker" title={e.labels.map((l) => LABEL_COLORS[l]?.name).join(', ')}>
      {e.labels.map((l) => <i key={l} style={{ background: LABEL_COLORS[l]?.color }} />)}
    </span>
  );
}

/** «Lenke» når en lenke er laget, «Begrenset» når den bare er delt med utvalgte personer. */
export function AccessBadge({ e }: { e: Entry }) {
  if (!e.shared) return null;
  return e.link_shared
    ? <span class="tilgang"><Icon name="link" size={13} /> Lenke</span>
    : <span class="tilgang"><Icon name="lock" size={13} /> Begrenset</span>;
}

/** Dra elementer for å flytte dem inn i en mappe. */
export function dragProps(e: Entry, sel: Selection, onDropInto?: (ev: DragEvent, id: string) => void) {
  return {
    draggable: !e.trashed_at && !e.owner,
    onDragStart: (ev: DragEvent) => {
      const ids = sel.selected.has(e.id) ? [...sel.selected] : [e.id];
      ev.dataTransfer?.setData('application/x-skjold-drive', ids.join(','));
      if (ev.dataTransfer) ev.dataTransfer.effectAllowed = 'move';
    },
    ...(e.type === 'folder' && onDropInto
      ? {
          onDragOver: (ev: DragEvent) => {
            ev.preventDefault();
            (ev.currentTarget as HTMLElement).classList.add('over');
          },
          onDragLeave: (ev: DragEvent) => (ev.currentTarget as HTMLElement).classList.remove('over'),
          onDrop: (ev: DragEvent) => {
            (ev.currentTarget as HTMLElement).classList.remove('over');
            onDropInto(ev, e.id);
          },
        }
      : {}),
  };
}

export interface ItemProps {
  sel: Selection;
  onOpen: (e: Entry) => void;
  onContext: (e: Entry, ev: MouseEvent) => void;
  onDropInto?: (ev: DragEvent, id: string) => void;
}

function common(e: Entry, p: ItemProps) {
  return {
    tabIndex: 0,
    'aria-selected': p.sel.selected.has(e.id),
    onClick: (ev: MouseEvent) => {
      ev.stopPropagation();
      p.sel.select(e, ev);
    },
    onDblClick: () => p.onOpen(e),
    onContextMenu: (ev: MouseEvent) => p.onContext(e, ev),
    onKeyDown: (ev: KeyboardEvent) => {
      if (ev.key === 'Enter') p.onOpen(e);
      if (ev.key === ' ') {
        ev.preventDefault();
        p.sel.select(e, ev, true);
      }
    },
    ...dragProps(e, p.sel, p.onDropInto),
  };
}

const More = ({ e, p }: { e: Entry; p: ItemProps }) => (
  <button class="ikonknapp mer" aria-label={`Mer for ${e.name}`} onClick={(ev) => { ev.stopPropagation(); p.onContext(e, ev); }} onDblClick={(ev) => ev.stopPropagation()}>
    <Icon name="more" size={18} />
  </button>
);

/** Mappe som kort i rutenettet: farget mappeikon, navn og ⋮. */
export function FolderCard({ e, p }: { e: Entry; p: ItemProps }) {
  return (
    <div class={`mappekort${p.sel.selected.has(e.id) ? ' valgt' : ''}`} {...common(e, p)}>
      {e.locked ? <LaastMappeIkon color={folderColor(e)} size={22} /> : <Icon name="drive" fill color={folderColor(e)} size={22} />}
      <span class="navn" title={e.name}>{e.name}</span>
      <LabelDots e={e} />
      {e.shared && <Icon name="people" size={15} />}
      <More e={e} p={p} />
    </div>
  );
}

/** Fil som stort kort: typeikon og navn øverst, forhåndsvisning under. */
export function FileCard({ e, p, footer }: { e: Entry; p: ItemProps; footer?: ComponentChildren }) {
  return (
    <div class={`filkort${p.sel.selected.has(e.id) ? ' valgt' : ''}`} {...common(e, p)}>
      <div class="filkort-topp">
        <TypeIcon e={e} size={18} />
        <span class="navn" title={e.name}>{visNavn(e)}</span>
        <AppBadge e={e} />
        {e.starred && <Icon name="star" size={14} fill color="var(--gull)" />}
        <More e={e} p={p} />
      </div>
      <div class="filkort-bilde">{snarveiApp(e) ? <SnarveiPeek e={e} /> : PEEK.test(e.mime ?? '') && e.size > 0 && e.size < 2_000_000 ? <TextPeek e={e} /> : <Thumb e={e} icon={52} />}</div>
      {footer && <div class="filkort-fot">{footer}</div>}
    </div>
  );
}

export function Grid({ entries, p, footer }: { entries: Entry[]; p: ItemProps; footer?: (e: Entry) => ComponentChildren }) {
  const folders = entries.filter((e) => e.type === 'folder');
  const files = entries.filter((e) => e.type === 'file');
  return (
    <div class="rutenett-vis">
      {folders.length > 0 && <div class="mapperutenett">{folders.map((e) => <FolderCard key={e.id} e={e} p={p} />)}</div>}
      {files.length > 0 && <div class="filrutenett">{files.map((e) => <FileCard key={e.id} e={e} p={p} footer={footer?.(e)} />)}</div>}
    </div>
  );
}

export function Check({ on, mixed, onChange, label }: { on: boolean; mixed?: boolean; onChange: (ev: MouseEvent) => void; label: string }) {
  return (
    <button class={`avkrysning${on ? ' pa' : ''}${mixed ? ' delvis' : ''}`} role="checkbox" aria-checked={mixed ? 'mixed' : on} aria-label={label}
      onClick={(ev) => { ev.stopPropagation(); onChange(ev); }} onDblClick={(ev) => ev.stopPropagation()}>
      {on && <Icon name="check" size={14} />}
      {mixed && !on && <i />}
    </button>
  );
}

/** Tabell med avkrysning: navn (+ tilgang og etiketter), eier, opplastet, sist endret og størrelse. */
export function Table({ entries, p, sort, setSort, trash }: { entries: Entry[]; p: ItemProps; sort: { by: SortBy; order: 'asc' | 'desc' }; setSort: (by: SortBy) => void; trash?: boolean }) {
  const { me } = useDrive();
  const n = p.sel.selected.size;
  const arrow = (b: SortBy) => (sort.by === b ? <Icon name={sort.order === 'asc' ? 'arrowUp' : 'arrowDown'} size={14} /> : null);
  return (
    <div class="tabell" role="table">
      <div class="tabell-rad hode" role="row">
        <Check on={n > 0 && n === entries.length} mixed={n > 0 && n < entries.length} label="Velg alle" onChange={() => (n === entries.length ? p.sel.clear() : p.sel.all())} />
        <button onClick={() => setSort('name')}>Navn {arrow('name')}</button>
        <span class="skjul-smal">Eier</span>
        <button class="skjul-smal" onClick={() => setSort('created')}>{trash ? 'Slettet' : 'Opplastet'} {arrow('created')}</button>
        <button class="skjul-middels" onClick={() => setSort('mtime')}>Sist endret {arrow('mtime')}</button>
        <button onClick={() => setSort('size')}>Størrelse {arrow('size')}</button>
        <span />
      </div>
      {entries.map((e) => {
        const on = p.sel.selected.has(e.id);
        return (
          <div key={e.id} role="row" class={`tabell-rad${on ? ' valgt' : ''}`} {...common(e, p)}>
            <Check on={on} label={`Velg ${e.name}`} onChange={(ev) => p.sel.select(e, ev, true)} />
            <span class="navn-celle">
              <span class="liten-bilde"><Thumb e={e} size={256} icon={20} /></span>
              <span class="navn-stabel">
                <span class="navn" title={e.path}>{visNavn(e)} <AppBadge e={e} /></span>
                {(e.shared || e.labels?.length > 0) && <span class="under-navn"><AccessBadge e={e} /><LabelDots e={e} /></span>}
              </span>
              {e.starred && <Icon name="star" size={14} fill color="var(--gull)" />}
            </span>
            <span class="eier skjul-smal">
              {e.owner ? <><Avatar name={e.owner.name} url={e.owner.avatar_url} ring={e.owner.ring} px={22} /> {e.owner.name}</> : <><Avatar name={me.name} url={me.avatar_url} ring={me.ring} px={22} /> meg</>}
            </span>
            <span class="dempet skjul-smal">{shortDate(trash ? e.trashed_at ?? 0 : e.created_at)}</span>
            <span class="dempet skjul-middels">{when(e.mtime)}</span>
            <span class="dempet mono">{e.type === 'folder' ? '–' : bytes(e.size)}</span>
            <More e={e} p={p} />
          </div>
        );
      })}
    </div>
  );
}

/** Handlingslinjen som erstatter filterbrikkene når noe er valgt. */
export function SelectionBar({ items, onClear, children }: { items: Entry[]; onClear: () => void; children: ComponentChildren }) {
  return (
    <div class="valglinje" role="toolbar" aria-label="Valgte elementer">
      <button class="ikonknapp" onClick={onClear} aria-label="Fjern valget"><Icon name="close" size={18} /></button>
      <span class="valgt-antall">{items.length} valgt</span>
      <span class="valg-knapper">{children}</span>
    </div>
  );
}

export function BarButton({ icon, label, onClick, hidden }: { icon: string; label: string; onClick: (ev: MouseEvent) => void; hidden?: boolean }) {
  if (hidden) return null;
  return <button class="ikonknapp" title={label} aria-label={label} onClick={onClick}><Icon name={icon} size={19} /></button>;
}

/** Segmentert kapsel: liste / rutenett. */
export function ViewToggle({ mode, setMode }: { mode: 'liste' | 'rutenett'; setMode: (m: 'liste' | 'rutenett') => void }) {
  return (
    <div class="segment" role="group" aria-label="Visning">
      <button class={mode === 'liste' ? 'pa' : ''} onClick={() => setMode('liste')} title="Liste" aria-pressed={mode === 'liste'}>
        {mode === 'liste' && <Icon name="check" size={15} />}<Icon name="list" size={17} />
      </button>
      <button class={mode === 'rutenett' ? 'pa' : ''} onClick={() => setMode('rutenett')} title="Rutenett" aria-pressed={mode === 'rutenett'}>
        {mode === 'rutenett' && <Icon name="check" size={15} />}<Icon name="grid" size={17} />
      </button>
    </div>
  );
}

/** Filterbrikke med nedtrekksmeny. */
export function Chip({ label, value, options, onPick, icon }: { label: string; value: string; options: { value: string; label: string }[]; onPick: (v: string) => void; icon?: string }) {
  const { showMenu } = useDrive();
  const active = value !== '';
  const cur = options.find((o) => o.value === value);
  return (
    <button class={`brikke${active ? ' pa' : ''}`} aria-haspopup="menu" onClick={(ev) => {
      const r = (ev.currentTarget as HTMLElement).getBoundingClientRect();
      showMenu(r.left, r.bottom + 6, [
        ...options.map((o) => ({ label: o.label, icon: o.value === value ? 'check' : undefined, onClick: () => onPick(o.value) })),
        ...(active ? ['skille' as const, { label: 'Fjern filteret', icon: 'close', onClick: () => onPick('') }] : []),
      ]);
    }}>
      {icon && <Icon name={icon} size={16} />}
      <span>{active ? cur?.label ?? label : label}</span>
      {active ? (
        <span class="brikke-x" role="button" aria-label={`Fjern ${label}`} onClick={(ev) => { ev.stopPropagation(); onPick(''); }}><Icon name="close" size={14} /></span>
      ) : <Icon name="caret" size={16} />}
    </button>
  );
}
