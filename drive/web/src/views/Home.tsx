import { useEffect, useMemo, useState } from 'preact/hooks';
import qrcode from 'qrcode-generator';
import { api, ApiError, type Entry, type HomeData, type Info } from '../api';
import { ago, bytes, CATEGORIES, folderColor, shortDate, visNavn } from '../format';
import { useDrive, useSelection } from '../ctx';
import { Icon } from '../components/icons';
import { Avatar, toast } from '../components/ui';
import { FolderArt } from '../components/art';
import { BarButton, FileCard, SelectionBar, TypeIcon, dragProps, type ItemProps } from '../components/items';
import { folderUrl, navigate, searchUrl } from '../router';

const greeting = () => {
  const h = new Date().getHours();
  return h < 5 ? 'God natt' : h < 10 ? 'God morgen' : h < 17 ? 'God dag' : 'God kveld';
};
const today = new Intl.DateTimeFormat('nb-NO', { weekday: 'long', day: 'numeric', month: 'long' });

const REASON: Record<HomeData['files'][number]['reason'], string> = { opened: 'Du åpnet', edited: 'Du endret', uploaded: 'Du lastet opp', shared: 'Delt med deg' };

/** Hjem: hilsen, lagringsoversikt, kategorier, festede, foreslåtte mapper og filer, opplasting og appene. */
export function Home() {
  const d = useDrive();
  const [data, setData] = useState<HomeData | null>(null);
  const [error, setError] = useState('');
  const [crumbs, setCrumbs] = useState<Info | null>(null);
  const [over, setOver] = useState(false);

  useEffect(() => {
    api.home().then(setData).catch((e) => setError(e instanceof ApiError ? e.message : 'Fikk ikke kontakt med serveren'));
  }, [d.tick]);

  const all = useMemo(() => [...(data?.folders ?? []), ...(data?.files ?? [])], [data]);
  const sel = useSelection(all);
  useEffect(() => {
    const one = sel.items.length === 1 ? sel.items[0]! : null;
    d.setFocus(one);
    setCrumbs(null);
    if (one) void api.fileInfo(one.id).then(setCrumbs).catch(() => undefined);
  }, [sel.items]);

  const onContext = (e: Entry, ev: MouseEvent) => {
    ev.preventDefault();
    ev.stopPropagation();
    const list = sel.selected.has(e.id) ? sel.items : [e];
    if (!sel.selected.has(e.id)) sel.set([e.id]);
    d.showMenu(ev.clientX, ev.clientY, d.entryMenu(e, list, { onChange: () => sel.clear() }));
  };
  const item: ItemProps = { sel, onOpen: (e) => d.open(e, data?.files ?? []), onContext, onDropInto: (ev, id) => d.drop(ev, id) };
  const first = (d.me.name || d.me.username).split(' ')[0];

  if (!data) {
    return <main class="innhold"><div class="tomt">{error ? <p class="feilmelding">{error}</p> : <span class="spinner" />}</div></main>;
  }
  const one = sel.items[0];
  return (
    <main class={`innhold hjem${over ? ' slipp' : ''}`}
      onDragOver={e => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); setOver(true); } }}
      onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false); }}
      onDrop={e => { setOver(false); if (e.dataTransfer?.types.includes('Files')) d.drop(e, 'root'); }} onClick={(e) => (e.target as HTMLElement).closest('.mappeflis, .filkort, .festet, .valglinje') || sel.clear()}>
      <div class="tittelrad">
        <div class="hilsen">
          <h1 class="sidetittel stor">{greeting()}, {first}!</h1>
          <p class="dempet"><Icon name="calendar" size={16} /> {today.format(new Date()).replace(/^./, (c) => c.toUpperCase())}</p>
        </div>
        <div class="verktoy">
          <button class={`ikonknapp${d.details ? ' pa' : ''}`} onClick={() => d.toggleDetails()} title="Vis detaljer" aria-label="Vis detaljer"><Icon name="info" /></button>
        </div>
      </div>

      {sel.items.length > 0 && (
        <SelectionBar items={sel.items} onClear={sel.clear}>
          <BarButton icon="share" label="Del" hidden={sel.items.length > 1 || Boolean(one?.owner)} onClick={() => d.share(one!)} />
          <BarButton icon="download" label="Last ned" onClick={() => d.download(sel.items)} />
          <BarButton icon="move" label="Flytt" hidden={sel.items.some((e) => e.owner)} onClick={() => d.move(sel.items, false)} />
          <BarButton icon="trash" label="Legg i papirkurven" hidden={sel.items.some((e) => e.owner)} onClick={() => void d.trash(sel.items).then(sel.clear)} />
          <BarButton icon="link" label="Kopier lenke" hidden={sel.items.length > 1 || Boolean(one?.owner)} onClick={() => void d.copyLink(one!)} />
          <BarButton icon="more" label="Mer" onClick={(ev) => {
            const r = (ev.currentTarget as HTMLElement).getBoundingClientRect();
            d.showMenu(r.left, r.bottom + 6, d.entryMenu(one!, sel.items, { onChange: () => sel.clear() }));
          }} />
        </SelectionBar>
      )}

      {data.pins.length > 0 && (
        <section class="hjem-seksjon">
          <h2 class="seksjonstittel"><Icon name="pin" size={18} /> Festet</h2>
          <div class="festet-rad">
            {data.pins.map((e) => (
              <button key={e.id} class={`festet${sel.selected.has(e.id) ? ' valgt' : ''}`} onClick={() => d.open(e)} onContextMenu={(ev) => onContext(e, ev)}>
                <TypeIcon e={e} size={18} /> <span class="navn">{visNavn(e)}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {data.folders.length > 0 && (
        <section class="hjem-seksjon">
          <h2 class="seksjonstittel">Mapper</h2>
          <div class="mappeflis-rad">
            {data.folders.slice(0, 6).map((f) => (
              <div key={f.id} class={`mappeflis${sel.selected.has(f.id) ? ' valgt' : ''}`} tabIndex={0} role="button" aria-label={f.name}
                onClick={(ev) => { ev.stopPropagation(); sel.select(f, ev); }} onDblClick={() => navigate(folderUrl(f.id))}
                onKeyDown={(ev) => ev.key === 'Enter' && navigate(folderUrl(f.id))} onContextMenu={(ev) => onContext(f, ev)} {...dragProps(f, sel, item.onDropInto)}>
                <FolderArt color={folderColor(f)} size={132} />
                <b class="navn" title={f.name}>{f.name}</b>
                <small class="dempet">Oppdatert {ago(f.last_activity)}</small>
              </div>
            ))}
          </div>
        </section>
      )}

      <section class="hjem-seksjon">
        <h2 class="seksjonstittel">Nylige filer</h2>
        {data.files.length === 0 ? (
          <p class="dempet">Filer du åpner, laster opp eller får delt, kommer her.</p>
        ) : (
          <div class="filrutenett">
            {data.files.slice(0, 12).map((e) => (
              <FileCard key={e.id} e={e} p={item} footer={
                <>
                  {e.reason === 'shared' && e.owner ? <Avatar name={e.owner.name} url={e.owner.avatar_url} ring={e.owner.ring} px={22} /> : <Avatar name={d.me.name} url={d.me.avatar_url} ring={d.me.ring} px={22} />}
                  <span class="dempet">{e.reason === 'shared' && e.owner ? `${e.owner.name} delte` : REASON[e.reason]} · {shortDate(e.reason_at)}</span>
                </>
              } />
            ))}
          </div>
        )}
      </section>

      <div class="hjem-topp">
        <StorageCard s={data.storage} />
        <div class="kategorier">
          {CATEGORIES.map((c) => {
            const v = c.types.reduce((acc, t) => ({ count: acc.count + (data.storage.by_type[t]?.count ?? 0), bytes: acc.bytes + (data.storage.by_type[t]?.bytes ?? 0) }), { count: 0, bytes: 0 });
            const share = data.storage.used_bytes ? v.bytes / data.storage.used_bytes : 0;
            return (
              <a key={c.key} class="kategori" style={{ '--kfarge': c.color }} href={searchUrl({ type: c.key })} onClick={(e) => { e.preventDefault(); navigate(searchUrl({ type: c.key === 'document' ? 'document' : c.key })); }}>
                <span class="kategori-ikon"><Icon name={c.icon} size={20} /></span>
                <span class="kategori-navn">{c.name}</span>
                <b>{v.count} {v.count === 1 ? 'fil' : 'filer'}</b>
                <span class="kategori-maaler"><i style={{ width: `${Math.max(share * 100, v.count ? 3 : 0)}%` }} /></span>
                <span class="kategori-fot"><span class="mono dempet">{bytes(v.bytes)}</span><span class="vis">Vis <Icon name="arrowRight" size={14} /></span></span>
              </a>
            );
          })}
        </div>
      </div>

      <section class="hjem-seksjon hjem-kort">
        <div class={`kort-flis opplastingssone${over ? ' over' : ''}`} role="button" tabIndex={0}
          onClick={() => d.pickFiles('root')} onKeyDown={(e) => e.key === 'Enter' && d.pickFiles('root')}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { setOver(false); d.drop(e, 'root'); }}>
          <span class="flis-ikon"><Icon name="upload" size={22} /></span>
          <b>Last opp</b>
          <p class="dempet">Klikk, eller dra filer og mapper hit. De havner i Min Drive.</p>
        </div>
        <MobileCard />
        <div class="kort-flis">
          <span class="flis-ikon"><Icon name="laptop" size={22} /></span>
          <b>Mac og Windows</b>
          <p class="dempet">Skjold Drive for skrivebordet synker en mappe på maskinen. Logg inn med denne adressen:</p>
          <div class="adresse"><code class="mono">{location.origin}</code>
            <button class="ikonknapp" aria-label="Kopier adressen" onClick={() => void navigator.clipboard.writeText(location.origin).then(() => toast('Adressen er kopiert'))}><Icon name="copy" size={17} /></button>
          </div>
          <a href="/innstillinger" onClick={(e) => { e.preventDefault(); navigate('/innstillinger'); }}>Eller koble til med WebDAV <Icon name="arrowRight" size={14} /></a>
        </div>
      </section>

      {one && crumbs && (
        <nav class="bunnsmuler" aria-label="Plassering">
          <Icon name="drive" size={17} />
          <a href={folderUrl('root')} onClick={(e) => { e.preventDefault(); navigate(crumbs.owner ? '/delt-med-meg' : folderUrl('root')); }}>{crumbs.owner ? 'Delt med meg' : 'Min Drive'}</a>
          {crumbs.ancestors.map((a) => (
            <span key={a.id} class="smule"><Icon name="chevron" size={15} /><a href={folderUrl(a.id)} onClick={(e) => { e.preventDefault(); navigate(folderUrl(a.id)); }}>{a.name}</a></span>
          ))}
          <span class="smule"><Icon name="chevron" size={15} /><TypeIcon e={crumbs} size={16} /> <b>{crumbs.name}</b></span>
        </nav>
      )}
    </main>
  );
}

function StorageCard({ s }: { s: HomeData['storage'] }) {
  const parts = [
    { key: 'video', name: 'Video', color: '#b04a9a', bytes: s.by_type.video?.bytes ?? 0 },
    { key: 'doc', name: 'Dokumenter', color: '#7a8cff', bytes: (s.by_type.document?.bytes ?? 0) + (s.by_type.pdf?.bytes ?? 0) },
    { key: 'image', name: 'Bilder', color: '#e0705a', bytes: s.by_type.image?.bytes ?? 0 },
    { key: 'audio', name: 'Lyd', color: '#5fb3a1', bytes: s.by_type.audio?.bytes ?? 0 },
    { key: 'other', name: 'Annet', color: '#d9a441', bytes: (s.by_type.other?.bytes ?? 0) + (s.by_type.archive?.bytes ?? 0) },
  ];
  const total = s.quota_bytes ?? (s.free_bytes != null ? s.used_bytes + s.free_bytes : Math.max(s.used_bytes, 1));
  return (
    <div class="kort-flis lagringsoversikt">
      <div class="lagring-hode">
        <b>Lagringsoversikt</b>
        <span class="dempet">Du bruker <b class="tekst">{bytes(s.used_bytes)}</b>{s.quota_bytes ? ` av ${bytes(s.quota_bytes)}` : s.free_bytes != null ? ` · ${bytes(s.free_bytes)} ledig på disken` : ''}</span>
      </div>
      <div class="stablet stor" role="img" aria-label={`Brukt ${bytes(s.used_bytes)}`}>
        {parts.filter((p) => p.bytes).map((p) => <i key={p.key} title={`${p.name}: ${bytes(p.bytes)}`} style={{ width: `${Math.max(0.6, (p.bytes / total) * 100)}%`, background: p.color }} />)}
      </div>
      <ul class="forklaring">
        {parts.map((p) => <li key={p.key}><i style={{ background: p.color }} />{p.name} <span class="mono">{bytes(p.bytes)}</span></li>)}
        {s.free_bytes != null && <li><i style={{ background: 'var(--linje)' }} />Ledig <span class="mono">{bytes(s.free_bytes)}</span></li>}
      </ul>
    </div>
  );
}

/**
 * QR-kode med adressen til serveren, så telefonen finner den (appen eller nettleseren). Også i Innstillinger.
 * `data` gir en annen tekst (f.eks. otpauth-adressen for tofaktor), og `etikett` det skjermlesere hører.
 */
export function QrKode({ data, etikett }: { data?: string; etikett?: string } = {}) {
  const tekst = data ?? location.origin;
  const svg = useMemo(() => {
    const qr = qrcode(0, 'M');
    qr.addData(tekst);
    qr.make();
    const n = qr.getModuleCount();
    let path = '';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) path += `M${x} ${y}h1v1h-1z`;
    return { n, path };
  }, [tekst]);
  return (
    <svg class="qr" viewBox={`-2 -2 ${svg.n + 4} ${svg.n + 4}`} role="img" aria-label={etikett ?? `QR-kode til ${tekst}`}>
      <rect x="-2" y="-2" width={svg.n + 4} height={svg.n + 4} rx="2" fill="#f2f2ee" />
      <path d={svg.path} fill="#0b0b0c" />
    </svg>
  );
}

function MobileCard() {
  return (
    <div class="kort-flis mobil">
      <div>
        <span class="flis-ikon"><Icon name="phone" size={22} /></span>
        <b>På mobilen</b>
        <p class="dempet">Skjold Drive for iPhone, iPad og Android. Skann koden, eller skriv inn adressen i appen.</p>
      </div>
      <QrKode />
    </div>
  );
}
