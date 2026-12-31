import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { ApiError, type Entry } from '../api';
import { groupBy, kind, sortEntries, timeGroup, type SortBy } from '../format';
import { useDrive, useSelection } from '../ctx';
import { Icon } from '../components/icons';
import { BarButton, Chip, FileCard, FolderCard, Grid, SelectionBar, Table, ViewToggle, type ItemProps } from '../components/items';
import { EmptyArt } from '../components/art';
import { LaastPanel, type LaastInfo } from './Laast';

type Mode = 'liste' | 'rutenett';
const ls = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* ingen lagring */ } },
};

export type FilterKey = 'type' | 'people' | 'modified' | 'source';

const TYPE_OPTS = [
  { value: 'folder', label: 'Mapper' },
  { value: 'doc', label: 'Dokumenter' },
  { value: 'pdf', label: 'PDF' },
  { value: 'image', label: 'Bilder' },
  { value: 'video', label: 'Video' },
  { value: 'audio', label: 'Lyd' },
  { value: 'archive', label: 'Arkiver' },
  { value: 'other', label: 'Annet' },
];
const typeMatch = (e: Entry, t: string) => {
  const k = kind(e);
  if (t === 'doc') return ['text', 'document', 'sheet', 'slides'].includes(k);
  return k === t;
};
const MOD_OPTS = [
  { value: 'idag', label: 'I dag' },
  { value: '7', label: 'Siste 7 dager' },
  { value: '30', label: 'Siste 30 dager' },
  { value: 'aar', label: 'I år' },
  { value: 'ifjor', label: 'I fjor' },
];
export function modifiedFrom(v: string): [number, number] {
  const now = new Date();
  const day = 86400_000;
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (v === 'idag') return [start, Infinity];
  if (v === '7') return [start - 6 * day, Infinity];
  if (v === '30') return [start - 29 * day, Infinity];
  if (v === 'aar') return [new Date(now.getFullYear(), 0, 1).getTime(), Infinity];
  if (v === 'ifjor') return [new Date(now.getFullYear() - 1, 0, 1).getTime(), new Date(now.getFullYear(), 0, 1).getTime()];
  return [0, Infinity];
}

export interface BrowserProps {
  /** Nøkkel for innholdet (ruten). Ny nøkkel = last inn på nytt og nullstill valget. */
  id: string;
  title: ComponentChildren;
  load: (signal: AbortSignal, previous: Entry[]) => Promise<Entry[] | { entries: Entry[]; missing: number }>;
  /** Mappa man står i (opplasting og slipp går hit). null = ingen opplasting her. */
  target?: string | null;
  /** Mappa som Entry, for detaljpanelet når ingenting er valgt. */
  folder?: Entry | null;
  filters?: FilterKey[];
  source?: { value: string; onPick: (v: string) => void };
  /** Gruppering etter tid (Delt med meg, Nylige). */
  groupTime?: (e: Entry) => number;
  trash?: boolean;
  actions?: ComponentChildren;
  info?: ComponentChildren;
  empty: { title: string; text: string; art?: ComponentChildren; action?: ComponentChildren };
  menuOpts?: Parameters<ReturnType<typeof useDrive>['entryMenu']>[2];
  /** Ekstra knapper i handlingslinjen (f.eks. «Fjern fra prosjektet»). */
  barExtra?: (items: Entry[], clear: () => void) => ComponentChildren;
  defaultSort?: { by: SortBy; order: 'asc' | 'desc' };
  foldersFirst?: boolean;
}

export function Browser(props: BrowserProps) {
  return <BrowserPage key={props.id} {...props} />;
}

function BrowserPage(props: BrowserProps) {
  const d = useDrive();
  const request = useRef<AbortController | null>(null);
  const [missing, setMissing] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  // Mappa er låst (svar 423): vis låsen og «Lås opp» i stedet for innholdet.
  const [laast, setLaast] = useState<LaastInfo | null>(null);
  const [mode, setModeState] = useState<Mode>((ls.get('drive-visning') as Mode) || 'rutenett');
  const [sort, setSortState] = useState(props.defaultSort ?? { by: 'name' as SortBy, order: 'asc' as const });
  const [f, setF] = useState({ type: '', people: '', modified: '' });
  const [over, setOver] = useState(false);

  const reload = async (quiet = false) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const { signal } = controller;
    if (!quiet) setLoading(true);
    setError('');
    try {
      const result = await props.load(signal, !quiet && missing > 0 ? entries : []);
      if (signal.aborted) return;
      setEntries(Array.isArray(result) ? result : result.entries);
      setMissing(Array.isArray(result) ? 0 : result.missing);
      setLaast(null);
    } catch (e) {
      if (signal.aborted) return;
      setMissing(0);
      if (e instanceof ApiError && e.status === 423 && e.data?.laast) {
        const m = e.data.laast as LaastInfo;
        // Første gang: arket kommer av seg selv. Ellers (f.eks. etter «Lås nå») står panelet med knappen.
        setLaast((før) => {
          if (!før || før.id !== m.id) d.laasOpp(m, () => void reload());
          return m;
        });
      } else setError(e instanceof ApiError ? e.message : 'Fikk ikke kontakt med serveren');
      setEntries([]);
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  };
  useEffect(() => {
    setF({ type: '', people: '', modified: '' });
    setSortState(props.defaultSort ?? { by: 'name', order: 'asc' });
  }, [props.id]);
  useEffect(() => {
    void reload(request.current !== null);
    return () => request.current?.abort();
  }, [d.tick]);

  const shown = useMemo(() => {
    const [from, to] = modifiedFrom(f.modified);
    const list = entries.filter((e) =>
      (!f.type || typeMatch(e, f.type))
      && (!f.people || (f.people === 'meg' ? !e.owner : e.owner?.id === f.people))
      && (!f.modified || (e.mtime >= from && e.mtime < to)));
    if (props.groupTime && sort.by === 'name' && !props.defaultSort) return list;
    return sortEntries(list, sort.by, sort.order, props.foldersFirst !== false);
  }, [entries, f, sort]);

  const sel = useSelection(shown);
  useEffect(() => sel.clear(), [props.id]);
  useEffect(() => {
    d.setFocus(sel.items.length === 1 ? sel.items[0]! : props.folder ?? null);
  }, [sel.items, props.folder]);

  const setMode = (m: Mode) => {
    setModeState(m);
    ls.set('drive-visning', m);
  };
  const setSort = (by: SortBy) => setSortState((s) => ({ by, order: s.by === by && s.order === 'asc' ? 'desc' : 'asc' }));

  const onContext = (e: Entry, ev: MouseEvent) => {
    ev.preventDefault();
    ev.stopPropagation();
    const list = sel.selected.has(e.id) ? sel.items : [e];
    if (sel.items.length && !sel.selected.has(e.id)) sel.clear();
    d.showMenu(ev.clientX, ev.clientY, d.entryMenu(e, list, { ...props.menuOpts, trash: props.trash, onChange: () => sel.clear() }));
  };
  const item: ItemProps = { sel, onOpen: (e) => d.open(e, shown), onContext, onDropInto: props.trash ? undefined : (ev, id) => d.drop(ev, id) };

  // Tastatur: Delete, Enter, Cmd/Ctrl+A og Esc.
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || document.querySelector('.slor, .visning, .meny, #skjoldPhotoHost, #editor')) return;
      if ((e.key === 'Delete' || (e.key === 'Backspace' && (e.metaKey || e.ctrlKey))) && sel.items.length && !props.trash) {
        e.preventDefault();
        void d.trash(sel.items).then(sel.clear);
      } else if (e.key === 'Enter' && sel.items.length === 1 && t === document.body) d.open(sel.items[0]!, shown);
      else if (e.key === 'a' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        sel.all();
      } else if (e.key === 'Escape') sel.clear();
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  const people = useMemo(() => {
    const m = new Map<string, string>();
    for (const e of entries) if (e.owner) m.set(e.owner.id, e.owner.name);
    return [{ value: 'meg', label: 'Meg' }, ...[...m.entries()].map(([value, label]) => ({ value, label }))];
  }, [entries]);

  const many = sel.items.length > 1;
  const one = sel.items[0];
  const own = sel.items.every((e) => !e.owner);
  const filters = props.filters ?? [];
  const extraCount = [f.people, f.modified, props.source?.value].filter(Boolean).length;
  const sortLabel = { name: 'Navn', mtime: 'Sist endret', size: 'Størrelse', created: 'Opplastet' }[sort.by];

  const bar = sel.items.length > 0 ? (
    <SelectionBar items={sel.items} onClear={sel.clear}>
      {props.trash ? (
        <>
          <button class="knapp liten" onClick={() => void d.restore(sel.items).then(sel.clear)}><Icon name="restore" size={16} /> Gjenopprett</button>
          <button class="knapp liten fare" onClick={() => void d.purge(sel.items).then(sel.clear)}><Icon name="trash" size={16} /> Slett for godt</button>
        </>
      ) : (
        <>
          <BarButton icon="share" label="Del" hidden={many || !own} onClick={() => d.share(one!)} />
          <BarButton icon="download" label="Last ned" onClick={() => d.download(sel.items)} />
          <BarButton icon="move" label="Flytt" hidden={!own} onClick={() => d.move(sel.items, false)} />
          <BarButton icon="trash" label="Legg i papirkurven" hidden={!own && !sel.items.every((e) => e.role === 'editor')} onClick={() => void d.trash(sel.items).then(sel.clear)} />
          <BarButton icon="link" label="Kopier lenke" hidden={many || !own} onClick={() => void d.copyLink(one!)} />
          {props.barExtra?.(sel.items, sel.clear)}
          <BarButton icon="more" label="Mer" onClick={(ev) => {
            const r = (ev.currentTarget as HTMLElement).getBoundingClientRect();
            d.showMenu(r.left, r.bottom + 6, d.entryMenu(one!, sel.items, { ...props.menuOpts, onChange: () => sel.clear() }));
          }} />
        </>
      )}
    </SelectionBar>
  ) : (
    <div class={expanded ? 'filterrad utvidet' : 'filterrad'}>
      {filters.length > 1 && <button class="brikke flere-filtre" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        {expanded ? 'Skjul filtre' : 'Flere filtre'}{extraCount > 0 && ' (' + extraCount + ')'}
      </button>}
      {filters.includes('type') && <Chip label="Type" icon="file" value={f.type} options={TYPE_OPTS} onPick={(v) => setF({ ...f, type: v })} />}
      {filters.includes('people') && <Chip label="Personer" icon="people" value={f.people} options={people} onPick={(v) => setF({ ...f, people: v })} />}
      {filters.includes('modified') && <Chip label="Endret" icon="calendar" value={f.modified} options={MOD_OPTS} onPick={(v) => setF({ ...f, modified: v })} />}
      {filters.includes('source') && props.source && (
        <Chip label="Kilde" icon="source" value={props.source.value} options={[{ value: 'mine', label: 'Min Drive' }, { value: 'shared', label: 'Delt med meg' }]} onPick={props.source.onPick} />
      )}
      {props.actions}
    </div>
  );

  const body = loading ? (
    <div class="tomt"><span class="spinner" /></div>
  ) : laast ? (
    <LaastPanel mappe={laast} onLaasOpp={() => d.laasOpp(laast, () => void reload())} />
  ) : missing && !entries.length ? null : error ? (
    <div class="tomt"><p class="feilmelding">{error}</p><button class="knapp" onClick={() => void reload()}>Prøv igjen</button></div>
  ) : shown.length === 0 ? (
    <div class="tomt">
      {entries.length > 0 ? <EmptyArt icon="search" /> : props.empty.art ?? <EmptyArt />}
      <h2>{entries.length > 0 ? 'Ingenting passer med filtrene' : props.empty.title}</h2>
      <p class="dempet">{entries.length > 0 ? 'Fjern et filter for å se mer.' : props.empty.text}</p>
      {entries.length === 0 && props.empty.action}
    </div>
  ) : props.groupTime && sort.by === 'name' && !props.defaultSort ? (
    groupBy(shown, (e) => timeGroup(props.groupTime!(e))).map(([g, list]) => (
      <section key={g} class="tidsgruppe">
        <h3 class="gruppe">{g}</h3>
        {mode === 'rutenett' ? <Grid entries={list} p={item} /> : <Table entries={list} p={item} sort={sort} setSort={setSort} trash={props.trash} />}
      </section>
    ))
  ) : mode === 'rutenett' ? (
    <Grid entries={shown} p={item} />
  ) : (
    <Table entries={shown} p={item} sort={sort} setSort={setSort} trash={props.trash} />
  );

  return (
    <main
      class={`innhold${over ? ' slipp' : ''}`}
      onClick={(e) => e.target === e.currentTarget && sel.clear()}
      onDragOver={(e) => {
        if (props.target && e.dataTransfer?.types.includes('Files')) {
          e.preventDefault();
          setOver(true);
        }
      }}
      onDragLeave={(e) => !(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node) && setOver(false)}
      onDrop={(e) => {
        setOver(false);
        if (props.target) d.drop(e, props.target);
      }}
      onContextMenu={(e) => {
        if (!props.target || (e.target as HTMLElement).closest('.mappekort, .filkort, .tabell-rad')) return;
        e.preventDefault();
        d.showMenu(e.clientX, e.clientY, d.newMenu(props.target));
      }}
    >
      <div class="tittelrad">
        <div class="tittel">{props.title}</div>
        <div class="verktoy">
          <ViewToggle mode={mode} setMode={setMode} />
          <button class={`ikonknapp${d.details ? ' pa' : ''}`} onClick={() => d.toggleDetails()} title="Vis detaljer" aria-label="Vis detaljer" aria-pressed={d.details}><Icon name="info" /></button>
        </div>
      </div>
      {bar}
      {props.info}
      {!loading && missing > 0 && <div role="alert" class="info-linje">
        Kunne ikke hente {missing} {missing === 1 ? 'fil' : 'filer'}. <button class="knapp" onClick={() => void reload()}>Prøv igjen</button>
      </div>}
      {!loading && shown.length > 0 && mode === 'rutenett' && (
        <div class="sorterrad">
          <button class="sorter" onClick={() => setSort(sort.by)} title="Snu rekkefølgen">
            {sortLabel} <span class="sorter-pil"><Icon name={sort.order === 'asc' ? 'arrowUp' : 'arrowDown'} size={15} /></span>
          </button>
          <button class="ikonknapp liten" aria-label="Sorter etter" onClick={(ev) => {
            const r = (ev.currentTarget as HTMLElement).getBoundingClientRect();
            d.showMenu(r.left, r.bottom + 6, (['name', 'mtime', 'created', 'size'] as SortBy[]).map((b) => ({
              label: { name: 'Navn', mtime: 'Sist endret', size: 'Størrelse', created: props.trash ? 'Slettet' : 'Opplastet' }[b],
              icon: sort.by === b ? 'check' : undefined,
              onClick: () => setSortState({ by: b, order: b === 'name' ? 'asc' : 'desc' }),
            })));
          }}><Icon name="caret" size={16} /></button>
        </div>
      )}
      {body}
      {over && <div class="slipp-hint"><Icon name="upload" size={22} /> Slipp for å laste opp hit</div>}
    </main>
  );
}

export { FolderCard, FileCard };
