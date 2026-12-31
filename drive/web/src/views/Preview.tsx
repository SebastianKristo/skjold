import { bekreft } from '../components/bekreft';
import { useEffect, useRef, useState, useMemo } from 'preact/hooks';
import { api, type Entry } from '../api';
import { bytes, full, kind } from '../format';
import { Icon } from '../components/icons';
import { toast } from '../components/ui';

/**
 * Visningen i fullskjerm, med samme oppsett som i Skjold Bilder: svart bakgrunn, tilbake øverst til venstre og én
 * verktøyrad øverst til høyre (Del, Rediger, Zoom, Info, Stjerne, Slett, Mer). Piler på kantene, filmstripen kommer fram
 * nederst når musa er der, og infopanelet står fast til høyre (valget huskes).
 * Taster: ← → blar, Esc lukker, I info, F stjerne, Delete sletter (spør først), + og − zoomer, 0 tilbake.
 * Bilde, video, lyd, PDF og tekst. `urls` kan byttes ut (delte lenker bruker /api/public/...).
 */

interface Bildeinfo {
  width: number | null; height: number | null; taken: string | null; offset: string | null;
  make: string | null; model: string | null; lens: string | null;
  aperture: number | null; shutter: string | null; focalLength: number | null; iso: number | null;
  lat: number | null; lon: number | null;
}

const INFO_NOKKEL = 'drive.visning.info';
const lesInfoValg = () => { try { return localStorage.getItem(INFO_NOKKEL) !== 'false'; } catch { return true; } };
const ZOOM = [1, 1.5, 2, 3, 4];

const datoLang = new Intl.DateTimeFormat('nb-NO', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const klokke = new Intl.DateTimeFormat('nb-NO', { hour: '2-digit', minute: '2-digit' });
const stor = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** «ƒ/1,8 · 1/250 s · 26 mm · ISO 100», som i Bilder. */
function eksponering(b: Bildeinfo): string {
  return [
    b.aperture ? `ƒ/${String(Math.round(b.aperture * 10) / 10).replace('.', ',')}` : null,
    b.shutter ? `${b.shutter} s` : null,
    b.focalLength ? `${Math.round(b.focalLength)} mm` : null,
    b.iso ? `ISO ${b.iso}` : null,
  ].filter(Boolean).join('  ·  ');
}
function megapiksler(w: number | null, h: number | null): string | null {
  if (!w || !h) return null;
  const mp = (w * h) / 1e6;
  return mp < 1 ? `${mp.toFixed(1).replace('.', ',')} MP` : `${Math.round(mp)} MP`;
}

export function Preview({ entry, list: start, onClose, onShare, urls }: {
  entry: Entry;
  list: Entry[];
  onClose: () => void;
  onShare?: (e: Entry) => void;
  urls?: { inline: (e: Entry) => string; download: (e: Entry) => string; thumb: (e: Entry) => string };
}) {
  const offentlig = Boolean(urls);
  const [list, setList] = useState(start.length ? start : [entry]);
  const [cur, setCur] = useState(entry);
  const [text, setText] = useState<string | null>(null);
  const [smal, settSmal] = useState(() => window.innerWidth < 900);
  const [info, setInfo] = useState(() => !smal && lesInfoValg());
  const [meny, visMeny] = useState(false);
  const [rediger, visRedigering] = useState(false);
  const [vinkel, roter] = useState(0);
  const [speil, speilvend] = useState(false);
  const stripeRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const bredde = window.matchMedia('(max-width: 899px)');
    const bytt = () => { settSmal(bredde.matches); setInfo(!bredde.matches && lesInfoValg()); };
    bredde.addEventListener('change', bytt);
    return () => bredde.removeEventListener('change', bytt);
  }, []);
  const [meta, setMeta] = useState<{ id: string; b: Bildeinfo } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [stripe, setStripe] = useState(false);
  const [over, setOver] = useState<string | null>(null);
  const u = urls ?? { inline: (e: Entry) => api.inline(e.id), download: (e: Entry) => api.download(e.id), thumb: (e: Entry) => api.thumb(e, 1024) };
  const k = kind(cur);
  const i = list.findIndex((e) => e.id === cur.id);
  const erBilde = k === 'image';
  const medium = erBilde || k === 'video';
  const telefon = medium && smal;
  const kanEndre = !offentlig && !cur.owner && !cur.id.startsWith('disk:') && (!cur.role || cur.role === 'owner');
  const kanDele = onShare && kanEndre && !cur.encrypted && !cur.locked;
  const juster = () => {
    visMeny(false);
    if (telefon) setInfo(false);
    visRedigering(!rediger);
  };
  const dra = useRef<{ x: number; y: number; px: number; py: number; flyttet: boolean } | null>(null);

  const go = (d: number) => {
    const n = list[i + d];
    if (n) setCur(n);
  };
  const veksleInfo = () => setInfo((v) => {
    try { if (!smal) localStorage.setItem(INFO_NOKKEL, String(!v)); } catch { /* privat vindu */ }
    return !v;
  });
  const zoomTil = (z: number) => { setZoom(z); if (z === 1) setPan({ x: 0, y: 0 }); };
  const zoomSteg = (d: 1 | -1) => {
    const n = ZOOM.findIndex((z) => z >= zoom - 0.01);
    zoomTil(ZOOM[Math.max(0, Math.min(ZOOM.length - 1, (n < 0 ? 0 : n) + d))]!);
  };

  const stjerne = async () => {
    if (!kanEndre) return;
    try {
      const ny = await api.star(cur.id, !cur.starred);
      setCur((c) => c.id === ny.id ? { ...c, starred: ny.starred } : c);
      setList((l) => l.map((e) => (e.id === ny.id ? { ...e, starred: ny.starred } : e)));
    } catch (e) { toast((e as Error).message, { error: true }); }
  };
  const slett = async () => {
    if (!kanEndre) return;
    if (!await bekreft(`Flytte «${cur.name}» til papirkurven?`, 'Flytt til papirkurven')) return;
    const borte = cur;
    try {
      await api.trash([borte.id]);
      toast(`«${borte.name}» er i papirkurven`, { action: { label: 'Angre', run: () => void api.post('/api/trash/restore', { ids: [borte.id] }) } });
      const rest = list.filter((e) => e.id !== borte.id);
      if (!rest.length) return onClose();
      setList(rest);
      setCur(rest[Math.min(i, rest.length - 1)]!);
    } catch (e) { toast((e as Error).message, { error: true }); }
  };

  // Nytt bilde: zoom tilbake, hent teksten (tekstfiler) og bildeinfo (kamera, størrelse, sted).
  useEffect(() => {
    zoomTil(1);
    setText(null);
    visMeny(false);
    visRedigering(false);
    roter(0);
    speilvend(false);
    setOver(null);
    if (k === 'text') {
      if (cur.size > 2 * 1024 * 1024) setText('Filen er for stor til å vises her. Last den ned for å se den.');
      else fetch(u.inline(cur), { credentials: 'same-origin' }).then((r) => r.text()).then(setText).catch(() => setText('Kunne ikke lese filen.'));
    }
    if (erBilde && !offentlig && !cur.encrypted && !cur.id.startsWith('disk:') && meta?.id !== cur.id) {
      const id = cur.id;
      api.get<Bildeinfo>(`/api/files/bildeinfo?id=${encodeURIComponent(id)}`).then((b) => setMeta({ id, b })).catch(() => undefined);
    }
  }, [cur.id]);

  // Tastene. Ikke mens du skriver eller med en dialog åpen.
  const tast = useRef<(e: KeyboardEvent) => void>(() => undefined);
  tast.current = (e: KeyboardEvent) => {
    const mal = e.target as HTMLElement | null;
    if (mal && (mal.tagName === 'INPUT' || mal.tagName === 'TEXTAREA' || mal.isContentEditable)) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const t = e.key;
    if (meny || rediger) {
      if (t === 'Escape') { visMeny(false); visRedigering(false); e.preventDefault(); }
      return;
    }
    if (mal?.tagName === 'VIDEO' && t !== 'Escape') return;
    if (t === 'ArrowRight') go(1);
    else if (t === 'ArrowLeft') go(-1);
    else if (t === 'Escape') { if (zoom > 1) zoomTil(1); else onClose(); }
    else if ((t === 'e' || t === 'E') && erBilde) juster();
    else if (t === 'i' || t === 'I') veksleInfo();
    else if ((t === 'f' || t === 'F') && kanEndre) void stjerne();
    else if ((t === 'Delete' || t === 'Backspace') && kanEndre) void slett();
    else if ((t === '+' || t === '=') && erBilde) zoomSteg(1);
    else if ((t === '-' || t === '−') && erBilde) zoomSteg(-1);
    else if (t === '0' && erBilde) zoomTil(1);
    else return;
    e.preventDefault();
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => tast.current(e);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Filmstripen kommer fram når musa er nederst over bildet.
  const scene = useRef<HTMLDivElement>(null);
  const flyttMus = (e: MouseEvent) => {
    const r = scene.current?.getBoundingClientRect();
    const vis = Boolean(r && e.clientY > r.bottom - 120);
    setStripe((v) => (v === vis ? v : vis));
  };

  // Zoom med klikk (2×) der du klikker, hjul med Ctrl/⌘ eller styreflate-knip, og dra for å flytte.
  const nedPaBilde = (e: PointerEvent) => {
    if (!erBilde) return;
    dra.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y, flyttet: false };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const flyttBilde = (e: PointerEvent) => {
    const d = dra.current;
    if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) d.flyttet = true;
    if (zoom > 1 && d.flyttet) setPan({ x: d.px + dx, y: d.py + dy });
  };
  const oppPaBilde = (e: PointerEvent) => {
    const d = dra.current;
    dra.current = null;
    if (!d) return;
    if (d.flyttet) {
      const dx = e.clientX - d.x;
      if (e.pointerType === 'touch' && zoom === 1 && Math.abs(dx) > Math.max(50, Math.abs(e.clientY - d.y) * 1.5)) go(dx < 0 ? 1 : -1);
      return;
    }
    if (zoom > 1) return zoomTil(1);
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    // Zoom inn mot punktet du klikket på.
    setPan({ x: -(e.clientX - (r.left + r.width / 2)), y: -(e.clientY - (r.top + r.height / 2)) });
    setZoom(2);
  };
  const hjul = (e: WheelEvent) => {
    if (!erBilde || !(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    const z = Math.max(1, Math.min(4, zoom * (e.deltaY < 0 ? 1.12 : 1 / 1.12)));
    zoomTil(z < 1.03 ? 1 : z);
  };

  const b = meta?.id === cur.id ? meta.b : null;
  const kamera = b && [b.make, b.model].filter(Boolean).join(' ');
  const eks = b ? eksponering(b) : '';
  const tatt = b?.taken ? new Date(b.taken) : null;
  const naar = tatt && !Number.isNaN(tatt.getTime()) ? tatt : new Date(cur.mtime);
  const mappe = cur.path.replace(/\/[^/]*$/, '') || '/';
  const media = useMemo(() => list.filter((e) => ['image', 'video'].includes(kind(e))), [list]);
  const visStripe = (telefon ? !info : stripe) && !rediger && media.length > 1;
  useEffect(() => {
    if (visStripe) stripeRef.current?.querySelector('.valgt')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [cur.id, visStripe]);

  const verktoy: { id: string; icon: string; label: string; tast?: string; onClick: () => void; aktiv?: boolean; fylt?: boolean; dempet?: boolean; href?: string }[] = [
    ...(onShare && kanDele ? [{ id: 'del', icon: 'share', label: 'Del', onClick: () => onShare(cur) }] : []),
    ...(erBilde ? [{ id: 'rediger', icon: 'sliders', label: 'Rediger visning', tast: 'E', onClick: juster, aktiv: rediger }] : []),
    ...(!medium ? [{ id: 'last', icon: 'download', label: 'Last ned', onClick: () => undefined, href: u.download(cur) }] : []),
    { id: 'zoom', icon: zoom > 1 ? 'zoomOut' : 'zoomIn', label: !erBilde ? 'Zoom (bare bilder)' : zoom > 1 ? 'Zoom ut' : 'Zoom inn', tast: '+ −', onClick: () => (zoom > 1 ? zoomTil(1) : zoomSteg(1)), dempet: !erBilde },
    { id: 'info', icon: 'info', label: info ? 'Skjul info' : 'Vis info', tast: 'I', onClick: veksleInfo, aktiv: info },
    ...(kanEndre ? [
      { id: 'stjerne', icon: 'star', label: cur.starred ? 'Fjern stjernen' : 'Stjernemerk', tast: 'F', onClick: () => void stjerne(), fylt: cur.starred },
      { id: 'slett', icon: 'trash', label: 'Flytt til papirkurven', tast: 'Del', onClick: () => void slett() },
    ] : []),
    ...(medium ? [{ id: 'mer', icon: 'more', label: 'Mer', onClick: () => { visRedigering(false); visMeny(!meny); }, aktiv: meny }] : []),
  ];
  const vist = verktoy.find((v) => v.id === over);

  const knapp = (id: string) => {
    const v = verktoy.find((x) => x.id === id);
    return v && <button class={`vkn${v.aktiv ? ' aktiv' : ''}`} aria-pressed={v.aktiv} aria-label={v.label} onClick={v.onClick}>
      <Icon name={v.icon} size={22} fill={v.fylt} color={v.fylt ? '#f0c46a' : undefined} />
    </button>;
  };
  return (
    <div class={`visning${erBilde ? ' drive-foto' : ''}${telefon ? ' telefon' : ''}${visStripe ? ' med-stripe' : ''}${rediger ? ' redigerer' : ''}${info ? ' med-info' : ''}`} role="dialog" aria-label={cur.name}>
      <div class="visning-scene" ref={scene} onMouseMove={flyttMus} onMouseLeave={() => setStripe(false)} onWheel={hjul}
        onClick={(e) => e.target === e.currentTarget && !rediger && zoom === 1 && onClose()}>
        {erBilde && (
          <img
            key={cur.id}
            class={`visning-bilde${zoom > 1 ? ' zoomet' : ''}`}
            src={cur.mime === 'image/heic' || cur.mime === 'image/tiff' ? u.thumb(cur) : u.inline(cur)}
            alt={cur.name}
            draggable={false}
            style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom}) scaleX(${speil ? -1 : 1}) rotate(${vinkel}deg)`,
              ...(vinkel % 180 ? { maxWidth: '100cqh', maxHeight: '100cqw' } : {}) }}
            onPointerCancel={() => { dra.current = null; }}
            onPointerDown={nedPaBilde}
            onPointerMove={flyttBilde}
            onPointerUp={oppPaBilde}
          />
        )}
        {k === 'video' && <video key={cur.id} src={u.inline(cur)} controls autoPlay playsInline poster={cur.has_thumb ? u.thumb(cur) : undefined} />}
        {k === 'audio' && (
          <div class="lyd">
            <Icon name="audio" size={64} color="#5fb3a1" />
            <audio src={u.inline(cur)} controls autoPlay />
          </div>
        )}
        {k === 'pdf' && <iframe src={u.inline(cur)} title={cur.name} />}
        {k === 'text' && <pre class="tekst">{text ?? 'Laster …'}</pre>}

        <div class="visning-topp">
          <div class="visning-venstre">
            <button class="glass rund" onClick={onClose} aria-label="Lukk (Esc)" title="Lukk (Esc)">{erBilde ? <i aria-hidden="true">arrow_back</i> : <Icon name="back" size={22} />}</button>
            {!info && !telefon && (
              <div class="visning-tittel">
                <strong>{cur.name}</strong>
                <small>{bytes(cur.size)} · {full(cur.mtime)}</small>
              </div>
            )}
          </div>
          {telefon ? <>
            <button class="glass vis-dato" onClick={veksleInfo} aria-label={'Info om ' + cur.name}>
              {naar.toLocaleDateString('nb-NO', { day: 'numeric', month: 'long', year: 'numeric' })}
              <small>{klokke.format(naar)}</small>
            </button>
            <div class="glass rund">{knapp('mer')}</div>
          </> : <div class="verktoyrad">
            <div class="glass kapsel">
              {verktoy.map((v) => {
                const innhold = <Icon name={v.icon} size={20} fill={v.fylt} color={v.fylt ? '#f0c46a' : undefined} />;
                const felles = {
                  class: `vkn${v.aktiv ? ' aktiv' : ''}${v.dempet ? ' dempet' : ''}`,
                  'aria-label': v.tast ? `${v.label} (${v.tast})` : v.label,
                  onMouseEnter: () => setOver(v.id),
                  onMouseLeave: () => setOver((o) => (o === v.id ? null : o)),
                };
                return v.href
                  ? <a key={v.id} {...felles} href={v.href} download>{innhold}</a>
                  : <button key={v.id} {...felles} aria-pressed={v.aktiv} disabled={v.dempet} onClick={v.onClick}>{innhold}</button>;
              })}
            </div>
            {vist && (
              <div class="vkn-hjelp" style={{ left: `${5 + verktoy.indexOf(vist) * 44 + 21}px` }}>
                <span>{vist.label}</span>{vist.tast && <kbd>{vist.tast}</kbd>}
              </div>
            )}
          </div>}
        </div>

        {meny && <>
          <button class="vis-bak" aria-label="Lukk meny" onClick={() => visMeny(false)} />
          <div class="glass vis-meny">
            <strong>{cur.name}</strong>
            <a href={u.download(cur)} download onClick={() => visMeny(false)}><Icon name="download" size={19} />Last ned original</a>
            {erBilde && <button onClick={juster}><Icon name="sliders" size={19} />Rediger visning</button>}
            {erBilde && <button onClick={() => { visMeny(false); zoomTil(zoom > 1 ? 1 : 2); }}><Icon name={zoom > 1 ? 'zoomOut' : 'zoomIn'} size={19} />{zoom > 1 ? 'Zoom ut' : 'Zoom inn'}</button>}
            <button onClick={() => { visMeny(false); veksleInfo(); }}><Icon name="info" size={19} />{info ? 'Skjul info' : 'Vis info'}</button>
          </div>
        </>}
        {rediger && <div class="vis-rediger">
          <small>Bare visningen endres</small>
          <div class="glass">
            <button onClick={() => roter((vinkel + 90) % 360)}>Roter</button>
            <button onClick={() => speilvend(!speil)} aria-pressed={speil}>Speilvend</button>
            <button onClick={() => { roter(0); speilvend(false); zoomTil(1); }}>Nullstill</button>
            <button onClick={() => visRedigering(false)} aria-label="Lukk redigering"><Icon name="close" size={18} /></button>
          </div>
        </div>}
        {telefon && !info && !rediger && <div class="vis-bunn">
          {kanDele ? <div class="glass rund">{knapp('del')}</div> : <a class="glass rund" href={u.download(cur)} download aria-label="Last ned original"><Icon name="download" size={22} /></a>}
          <div class="glass">{knapp('stjerne')}{knapp('info')}{knapp('rediger')}</div>
          {kanEndre ? <div class="glass rund">{knapp('slett')}</div> : <span style={{ width: 46 }} />}
        </div>}

        {i > 0 && <button class="glass rund visning-pil venstre" onClick={() => go(-1)} aria-label="Forrige (←)" title="Forrige (←)">{erBilde ? <i aria-hidden="true">chevron_left</i> : <Icon name="back" size={24} />}</button>}
        {i >= 0 && i < list.length - 1 && <button class="glass rund visning-pil hoyre" onClick={() => go(1)} aria-label="Neste (→)" title="Neste (→)">{erBilde ? <i aria-hidden="true">chevron_right</i> : <Icon name="chevron" size={24} />}</button>}

        {visStripe && (
          <div ref={stripeRef} class="filmstripe" onClick={(e) => e.stopPropagation()}>
            {media.map((e) => (
              <button key={e.id} class={e.id === cur.id ? 'valgt' : ''} onClick={() => setCur(e)} aria-label={e.name} title={e.name}>
                {e.has_thumb ? <img src={urls ? urls.thumb(e) : api.thumb(e, 256)} alt="" loading="lazy" /> : <Icon name={kind(e) === 'video' ? 'video' : 'image'} size={20} />}
              </button>
            ))}
          </div>
        )}
      </div>

      {info && (
        <aside class="visning-info" aria-label="Info">
          <header>
            <strong>Info</strong>
            <button class="ikonknapp" onClick={veksleInfo} aria-label="Lukk info (I)" title="Lukk info (I)"><Icon name="close" size={18} /></button>
          </header>
          <div class="visning-navn">
            <strong>{cur.name}</strong>
            {cur.starred && <span class="pille"><Icon name="star" size={13} fill color="#f0c46a" /> Stjernemerket</span>}
          </div>
          <h4>Detaljer</h4>
          <ul class="vis-detaljer">
            <li>
              <Icon name="calendar" size={20} />
              <div>
                <span>{stor(datoLang.format(naar))}</span>
                <small>{klokke.format(naar)}{b?.taken ? `  ·  tatt${b.offset ? `  ·  GMT${b.offset}` : ''}` : '  ·  endret'}</small>
              </div>
            </li>
            {kamera && (
              <li>
                <Icon name="camera" size={20} />
                <div>
                  <span>{kamera}</span>
                  {eks && <small>{eks}</small>}
                  {b?.lens && <small>{b.lens}</small>}
                </div>
              </li>
            )}
            <li>
              <Icon name={erBilde ? 'image' : k === 'video' ? 'video' : 'file'} size={20} />
              <div>
                <span class="bryt">{cur.name}</span>
                <small>{[b?.width && b.height ? `${b.width} × ${b.height}` : null, b ? megapiksler(b.width, b.height) : null, bytes(cur.size)].filter(Boolean).join('  ·  ')}</small>
              </div>
            </li>
            {b?.lat != null && b.lon != null && (
              <li>
                <Icon name="pin" size={20} />
                <div>
                  <span>{b.lat.toFixed(5).replace('.', ',')}, {b.lon.toFixed(5).replace('.', ',')}</span>
                  <small><a href={`https://www.openstreetmap.org/?mlat=${b.lat}&mlon=${b.lon}#map=15/${b.lat}/${b.lon}`} target="_blank" rel="noopener noreferrer">Vis på kart</a></small>
                </div>
              </li>
            )}
            <li>
              <Icon name="drive" size={20} />
              <div>
                <span class="bryt">{offentlig ? 'Delt mappe' : mappe}</span>
                <small>{cur.owner ? `Delt av ${cur.owner.name || cur.owner.username}` : cur.shared || cur.link_shared ? 'Delt' : 'Bare deg'}</small>
              </div>
            </li>
            <li>
              <Icon name="recent" size={20} />
              <div>
                <span>Endret {full(cur.mtime)}</span>
                {cur.created_at ? <small>Lagt til {full(cur.created_at)}</small> : null}
              </div>
            </li>
          </ul>
          {onShare && kanDele && (
            <button class="knapp" onClick={() => onShare(cur)}><Icon name="share" size={18} /> Del</button>
          )}
        </aside>
      )}
    </div>
  );
}
