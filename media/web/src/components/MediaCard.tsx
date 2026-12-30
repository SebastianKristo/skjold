import { Fragment, lazy, memo, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { admin } from '../api/admin';
import { api } from '../api/endpoints';
import type { ItemSummary, UserData } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { episodeCode, formatRemaining, formatRuntime, itemHref, starRating } from '../utils/format';
import { episodeName, episodeTitle } from '../utils/episodeTitle';
import { errorMessage } from '../utils/hooks';
import { Icon } from './Icon';
import { Img } from './Img';
import { Menu, type MenuEntry } from './Menu';
import { mediaUrl } from '../api/client';
import { playableItems, queueAdd, queueNext, setQueue, shuffled, clearQueue, useQueue } from '../player/queue';
import { playHref, usePlay } from './PlayContext';
import { useSelection } from './Selection';
import { openCollectionPicker } from './CollectionPicker';
import { useToast } from './Toast';
import { useStartParty } from '../party/start';

// Redigeringen (metadata, identifiser) lastes først når den åpnes.
const CardEditDialog = lazy(() => import('./CardEditDialog').then((m) => ({ default: m.CardEditDialog })));

type Variant = 'poster' | 'thumb';

/** «Tillat sletting av media» (admin), hentet én gang per sideinnlasting og delt av alle kort. */
let deleteAllowed: Promise<boolean> | null = null;
function useDeleteAllowed(isAdmin: boolean) {
  const [allowed, setAllowed] = useState(false);
  useEffect(() => {
    if (!isAdmin) return;
    deleteAllowed ??= admin.settings().then((s) => !!s.allowMediaDeletion, () => false);
    let live = true;
    void deleteAllowed.then((v) => live && setAllowed(v));
    return () => {
      live = false;
    };
  }, [isAdmin]);
  return allowed;
}

interface Props {
  item: ItemSummary;
  variant?: Variant;
  /** Override the link target. */
  to?: string;
  /** Replaces the caption lines under the title (null hides them). */
  subtitle?: string | null;
  /** Extra muted line under the caption. */
  note?: string | null;
  showProgress?: boolean;
  /** Thumb cards inside a season: «3. Episodenavn», «39 min · ★ 7,3». */
  inSeason?: boolean;
  /** «Fjern fra Nylig sett» i menyen (kortene i «Nylig sett»-radene på Anbefalt). Kalles etter at serveren har fjernet tittelen. */
  onHideWatched?: (item: ItemSummary) => void;
}

/**
 * En del av teksten under kortet. `to` sier hvor et trykk på den delen går: «show» åpner serien, «episode» åpner
 * episoden (kortets egen side). Uten `to` er det kortets side, som før.
 */
interface CaptionPart {
  text: string;
  to?: 'show' | 'episode';
}
type CaptionLine = CaptionPart[];

const lineText = (line: CaptionLine) => line.map((p) => p.text).join(' · ');

/** Caption under the artwork (Plex): title, then muted lines. Episodes and posters carry a subtle «★ 7,3». */
function caption(item: ItemSummary, variant: Variant, inSeason?: boolean): { title: CaptionLine; lines: CaptionLine[] } {
  const code = episodeCode(item);
  const star = starRating(item.rating);
  const join = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(' · ');
  const plain = (text: string): CaptionLine => [{ text }];
  const lines = (...ls: (CaptionLine | null)[]) => ls.filter((l): l is CaptionLine => !!l && l.some((p) => p.text));
  if (item.type === 'episode') {
    // Sesongsiden: nummer først, så navnet («3. Brevet»; bare «Episode 3» når navnet er generisk). Hele teksten er
    // episoden, så den er én lenke som før.
    if (variant === 'thumb' && inSeason) return { title: plain(episodeTitle(item)), lines: lines(plain(join(formatRuntime(item.runtime), star))) };
    // Ellers (eierens ønske 3.12.2026): serienavnet åpner serien, episodenavnet og episodelinjen åpner episoden.
    const name = episodeName(item);
    const show: CaptionPart | null = item.showTitle ? { text: item.showTitle, to: 'show' } : null;
    const ep = (text: string | null | undefined): CaptionLine | null => (text ? [{ text, to: 'episode' }] : null);
    if (variant === 'thumb') {
      // «Neste episode» / «Fortsett»: episodens navn + serie og kode. Generisk navn: serien som tittel, så nummeret står én gang.
      const title: CaptionLine = name ? [{ text: name, to: 'episode' }] : show ? [show] : [{ text: item.title, to: 'episode' }];
      const second: CaptionLine = [...(name && show ? [show] : []), ...(code ? [{ text: code, to: 'episode' as const }] : [])];
      return { title, lines: lines(second, ep(join(formatRuntime(item.runtime), star))) };
    }
    // Plakat («Fortsett å se»): «The Mentalist» / «Fire Fight» / «S2 · E3 · ★ 8,3»
    return { title: show ? [show] : [{ text: item.title, to: 'episode' }], lines: lines(show ? ep(name) : null, ep(join(code, star))) };
  }
  if (item.type === 'season') {
    const name = item.title || (item.seasonNumber != null ? `Sesong ${item.seasonNumber}` : 'Sesong');
    const count = item.childCount ?? null;
    return { title: plain(name), lines: count ? [plain(`${count} ${count === 1 ? 'episode' : 'episoder'}`)] : [] };
  }
  if (item.type === 'show') {
    const first = item.year ? String(item.year) : item.childCount ? `${item.childCount} ${item.childCount === 1 ? 'sesong' : 'sesonger'}` : null;
    const line = join(first, star);
    return { title: plain(item.title), lines: line ? [plain(line)] : [] };
  }
  const line = join(item.year ? String(item.year) : null, star);
  return { title: plain(item.title), lines: line ? [plain(line)] : [] };
}

/**
 * Teksten under kortet med Skjold-detaljer (eierens valg 13.12.2026): episodekoden i IBM Plex Mono med to sifre
 * («S02·E03»), et år som står alene i Plex Mono, og vurderingen som en liten gullpille («★ 7,1») uten «·» foran.
 */
const META_RX = /S(\d+) · E(\d+)(?:–(\d+))?|(?: · )?★ ([\d.,]+)|(?<=^|· )((?:19|20)\d{2})(?= ·|$)/g;
const pad2 = (n: string) => n.padStart(2, '0');
export function metaNodes(text: string): ReactNode {
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(META_RX)) {
    const at = m.index ?? 0;
    if (at > last) out.push(text.slice(last, at));
    if (m[1] != null) out.push(<span key={at} className="card__mono">{`S${pad2(m[1])}·E${pad2(m[2])}${m[3] ? `–${pad2(m[3])}` : ''}`}</span>);
    else if (m[4] != null) out.push(<span key={at} className="card__star" aria-label={`Vurdering ${m[4]}`}><Icon name="star" size={11} filled />{m[4]}</span>);
    else out.push(<span key={at} className="card__mono">{m[5]}</span>);
    last = at + m[0].length;
  }
  if (!out.length) return text;
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const EMPTY_UD: UserData = { played: false, position: 0, progress: 0, lastPlayedAt: null, favorite: false, playCount: 0 };

export const MediaCard = memo(function MediaCard({ item, variant = 'poster', to, subtitle, note, showProgress = true, inSeason, onHideWatched }: Props) {
  const { user } = useAuth();
  const notify = useToast();
  const navigate = useNavigate();
  const { play } = usePlay();
  const sel = useSelection();
  // Reserve hvis serveren sender et element uten brukerdata, så kortet aldri krasjer siden.
  const [ud, setUd] = useState<UserData>(item.userData ?? EMPTY_UD);
  useEffect(() => setUd(item.userData ?? EMPTY_UD), [item.userData]);

  const cardRef = useRef<HTMLDivElement>(null);
  const cap = caption(item, variant, inSeason);
  // Episoder (utenom sesongsiden) har egne lenker i teksten: serien og episoden.
  const linked = cap.title.concat(...cap.lines).some((p) => p.to);
  const capLines: CaptionLine[] =
    subtitle !== undefined ? (subtitle ? [[{ text: subtitle, to: linked ? 'episode' : undefined }]] : []) : cap.lines;
  const text = { title: lineText(cap.title) };
  const lines = capLines.map(lineText);
  const progress = ud?.progress ?? 0;
  const inProgress = showProgress && (item.type === 'movie' || item.type === 'episode') && progress > 0.005 && !ud.played;
  // Episodes on poster rows show the series poster (Plex: «grandparent» art).
  const showPoster = item.type === 'episode' && item.showId ? `/api/images/items/${encodeURIComponent(item.showId)}/poster` : null;
  const img = variant === 'poster' ? showPoster ?? item.posterUrl ?? item.thumbUrl : item.thumbUrl ?? item.backdropUrl ?? item.posterUrl;
  const href = to ?? itemHref(item);
  const detailHref = itemHref(item);
  // Only notable formats as pills (Silo): 4K, HDR, Dolby Vision, Atmos.
  const badges = (item.badges ?? []).filter((b) => /^(4K|UHD|HDR.*|DV|DOLBY.*|ATMOS)$/i.test(b)).slice(0, 2);
  const isAdmin = !!user?.isAdmin;
  const unplayed = !ud.played && (item.type === 'show' || item.type === 'season') ? item.unplayedCount ?? 0 : 0;
  const selected = sel.selected.has(item.id);

  const togglePlayed = async () => {
    try {
      setUd(await api.setPlayed(item.id, !ud.played));
      notify(ud.played ? 'Merket som usett' : 'Merket som sett', 'success');
    } catch (e) {
      notify(errorMessage(e), 'error');
    }
  };
  const toggleFav = async () => {
    try {
      setUd(await api.setFavorite(item.id, !ud.favorite));
      notify(ud.favorite ? 'Fjernet fra favoritter' : 'Lagt til i favoritter', 'success');
    } catch (e) {
      notify(errorMessage(e), 'error');
    }
  };
  // Blyanten og «Rediger metadata …»/«Fiks treff …»: dialogen åpnes her, ikke på detaljsiden (eierens ønske 4.12.2026)
  const [editing, setEditing] = useState<null | 'edit' | 'identify'>(null);
  const withAction = (action: string) => `${detailHref}${detailHref.includes('?') ? '&' : '?'}action=${action}`;
  const playable = { ...item, userData: ud };

  const isGroup = item.type === 'show' || item.type === 'season';
  const isMedia = item.type === 'movie' || item.type === 'episode';
  const canDelete = useDeleteAllowed(isAdmin);
  const queue = useQueue();
  const startParty = useStartParty();

  /** «Spill alle» / «Bland»: spill den første, resten blir køen. */
  const playList = async (shuffle: boolean) => {
    try {
      const list = await playableItems(playable);
      if (!list.length) return notify('Fant ingenting å spille av', 'error');
      const order = shuffle ? shuffled(list) : list;
      setQueue(order.slice(1));
      navigate(playHref(order[0]!.id, { t: 0 }));
    } catch (e) {
      notify(errorMessage(e), 'error');
    }
  };
  /** «Spill neste» / «Legg til i kø». */
  const enqueue = async (first: boolean) => {
    try {
      const list = await playableItems(playable);
      if (!list.length) return notify('Fant ingenting å legge i køen', 'error');
      (first ? queueNext : queueAdd)(list);
      const n = list.length === 1 ? '' : ` (${list.length} episoder)`;
      notify(first ? `Spilles neste${n}` : `Lagt til i køen${n}`, 'success');
    } catch (e) {
      notify(errorMessage(e), 'error');
    }
  };
  const hideResume = async () => {
    try {
      setUd(await api.hideResume(item.id));
      notify('Fjernet fra Fortsett å se', 'success');
    } catch (e) {
      notify(errorMessage(e), 'error');
    }
  };
  const hideWatched = async () => {
    try {
      await api.hideWatched(item.id);
      onHideWatched?.(item);
      notify('Fjernet fra Nylig sett', 'success');
    } catch (e) {
      notify(errorMessage(e), 'error');
    }
  };
  const markAll = async (played: boolean) => {
    try {
      setUd(await api.setPlayed(item.id, played));
      notify(played ? 'Merket som sett' : 'Merket som usett', 'success');
    } catch (e) {
      notify(errorMessage(e), 'error');
    }
  };
  /** «Del …»: systemets delingsark der det finnes, ellers kopieres lenken. */
  const share = async () => {
    const url = `${window.location.origin}${detailHref}`;
    try {
      if (navigator.share) await navigator.share({ title: text.title, url });
      else {
        await navigator.clipboard.writeText(url);
        notify('Lenken er kopiert', 'success');
      }
    } catch {
      /* avbrutt */
    }
  };
  /** «Lagre fil»: originalfilen lastes ned i nettleseren. */
  const saveFile = () => {
    const href = mediaUrl(`/api/items/${encodeURIComponent(item.id)}/file`);
    if (!href) return;
    const a = document.createElement('a');
    a.href = href;
    a.download = '';
    document.body.appendChild(a);
    a.click();
    a.remove();
    notify('Nedlastingen av filen starter', 'info');
  };
  const refresh = async () => {
    try {
      await api.refresh(item.id);
      notify('Metadata oppdateres', 'success');
    } catch (e) {
      notify(errorMessage(e), 'error');
    }
  };
  const analyze = async () => {
    try {
      await api.detectSegments(item.id);
      notify('Analyserer intro og rulletekst – det kan ta noen minutter', 'success');
    } catch (e) {
      notify(errorMessage(e), 'error');
    }
  };
  const remove = async () => {
    if (!window.confirm(`Slette «${text.title}» fra disken? Filene slettes for godt og kan ikke gjenopprettes.`)) return;
    try {
      const r = await admin.deleteMedia(item.id);
      notify(`Slettet ${r.deleted} ${r.deleted === 1 ? 'fil' : 'filer'}`, 'success');
    } catch (e) {
      notify(errorMessage(e), 'error');
    }
  };

  // Samme rekkefølge i alle menyene (kort, detaljside, spiller – docs/DESIGN.md «Menyer»): avspilling først, så
  // biblioteket (sett, favoritter, samlinger, nedlasting, gå til), så «Administrer» med overskrift (bare administratorer).
  const menu: MenuEntry[] = [
    { label: 'Spill av', icon: 'play', onSelect: () => play(playable) },
    { label: 'Spill av fra start', icon: 'replay10', onSelect: () => navigate(playHref(item.id, { t: 0 })), hidden: !isMedia || ud.played || (ud.position ?? 0) < 30 },
    { label: 'Spill alle', icon: 'list', onSelect: () => void playList(false), hidden: !isGroup },
    { label: 'Bland', icon: 'shuffle', onSelect: () => void playList(true), hidden: !isGroup },
    { label: 'Spill neste', icon: 'queueNext', onSelect: () => void enqueue(true) },
    { label: 'Legg til i kø', icon: 'queueAdd', onSelect: () => void enqueue(false) },
    { label: `Tøm køen (${queue.length})`, icon: 'close', onSelect: () => (clearQueue(), notify('Køen er tømt', 'info')), hidden: queue.length === 0 },
    { label: 'Se sammen …', icon: 'users', onSelect: () => void startParty({ item }) },
    'separator',
    { label: ud.played ? 'Merk som usett' : 'Merk som sett', icon: 'checkCircle', onSelect: togglePlayed, hidden: isGroup },
    // Serier og sesonger kan være delvis sett: begge valgene, som i Plex
    { label: 'Merk som sett', icon: 'checkCircle', onSelect: () => void markAll(true), hidden: !isGroup },
    { label: 'Merk som usett', icon: 'circle', onSelect: () => void markAll(false), hidden: !isGroup },
    { label: 'Fjern fra Fortsett å se', icon: 'close', onSelect: () => void hideResume(), hidden: !isMedia || ud.played || (ud.position ?? 0) < 30 },
    { label: 'Fjern fra Nylig sett', icon: 'close', onSelect: () => void hideWatched(), hidden: !onHideWatched },
    { label: ud.favorite ? 'Fjern fra favoritter' : 'Legg til i favoritter', icon: 'bookmark', onSelect: toggleFav },
    { label: 'Legg til i samling …', icon: 'stack', onSelect: () => openCollectionPicker(playable) },
    { label: 'Last ned', icon: 'download', onSelect: () => navigate(withAction('download')), hidden: item.type === 'show' },
    { label: 'Lagre fil', icon: 'downloadCloud', onSelect: saveFile, hidden: !isMedia },
    { label: 'Del …', icon: 'share', onSelect: () => void share() },
    { label: 'Gå til serie', icon: 'tv', onSelect: () => item.showId && navigate(`/item/${encodeURIComponent(item.showId)}`), hidden: !item.showId },
    { label: 'Gå til sesong', icon: 'list', onSelect: () => item.seasonId && navigate(`/item/${encodeURIComponent(item.seasonId)}`), hidden: !item.seasonId || item.type !== 'episode' },
    ...(isAdmin
      ? ([
          { section: 'Administrer' },
          { label: 'Oppdater metadata', icon: 'refresh', onSelect: () => void refresh() },
          { label: 'Analyser intro og rulletekst', icon: 'waveform', onSelect: () => void analyze() },
          { label: 'Fiks treff …', icon: 'link', onSelect: () => setEditing('identify'), hidden: item.type === 'episode' || item.type === 'season' },
          { label: 'Rediger metadata …', icon: 'pencil', onSelect: () => setEditing('edit') },
          // Åpner dialogen på detaljsiden (der sangen spilles etter lagring); sesonger og episoder bruker serien
          { label: 'Temasang …', icon: 'music', onSelect: () => navigate(withAction('theme')), hidden: !['show', 'season', 'episode', 'movie'].includes(item.type) },
          {
            label: 'Vis avspillingshistorikk',
            icon: 'clock',
            onSelect: () => navigate(`/settings/status/historikk?item=${encodeURIComponent(item.id)}&title=${encodeURIComponent(item.type === 'episode' && item.showTitle ? `${item.showTitle} ${episodeCode(item) ?? ''}`.trim() : item.title)}`),
            hidden: !isMedia,
          },
          { label: 'Slett fra disk …', icon: 'trash', danger: true, onSelect: () => void remove(), hidden: !canDelete },
        ] as MenuEntry[])
      : []),
  ];

  const label = [text.title, ...lines].filter(Boolean).join(', ');
  const remaining = inProgress ? formatRemaining({ ...item, userData: ud }) : null;
  const noteText = note !== undefined ? note : variant === 'thumb' ? remaining : null;

  /** Serien eller episoden i teksten under kortet. Et trykk her åpner bare den siden: det når ikke kortet. */
  const showHref = item.showId ? `/item/${encodeURIComponent(item.showId)}` : null;
  const seen = new Set<string>();
  const metaLink = (part: CaptionPart, plain = false) => {
    const isShow = part.to === 'show' && !!showHref;
    const to = isShow ? showHref! : href;
    const first = !seen.has(to);
    seen.add(to);
    return (
      <Link
        to={to}
        className="card__textlink"
        tabIndex={first ? 0 : -1}
        aria-hidden={first ? undefined : true}
        aria-label={first ? `Åpne ${isShow ? 'serien' : 'episoden'} ${part.text}` : undefined}
        onClick={(e) => {
          e.stopPropagation();
          if (sel.active) {
            e.preventDefault();
            sel.toggle(item);
          }
        }}
      >
        {plain ? part.text : metaNodes(part.text)}
      </Link>
    );
  };

  return (
    <>
    <div ref={cardRef} className={`card card--${variant} ${selected ? 'is-selected' : ''} ${sel.active ? 'is-selecting' : ''}`}>
      <div className="card__art">
        <Link
          to={href}
          className="card__link"
          data-nav
          aria-label={label}
          onClick={(e) => {
            if (sel.active) {
              e.preventDefault();
              sel.toggle(item);
            }
          }}
        >
          <Img src={img} title={text.title} width={variant === 'poster' ? 342 : 560} />
          {item.unmatched ? (
            <div className="card__quality" aria-hidden>
              <span className="qbadge qbadge--unmatched">Uten treff</span>
            </div>
          ) : badges.length > 0 && (
            <div className="card__quality" aria-hidden>
              {badges.map((b) => (
                <span key={b} className="qbadge">
                  {b}
                </span>
              ))}
            </div>
          )}
          {ud.played ? (
            <span className="card__corner" title="Sett">
              <Icon name="check" size={15} strokeWidth={3} />
            </span>
          ) : unplayed > 0 ? (
            <span className="card__corner" title={`${unplayed} usette`}>
              {unplayed}
            </span>
          ) : null}
          {inProgress && (
            <span className="card__progress" aria-hidden>
              <span style={{ width: `${Math.min(100, Math.max(2, progress * 100))}%` }} />
            </span>
          )}
        </Link>
        <div className="card__hover">
          <button type="button" className="card__play" tabIndex={-1} aria-label={`Spill av ${text.title}`} title="Spill av" onClick={() => play(playable)}>
            <Icon name="play" size={variant === 'poster' ? 24 : 28} />
          </button>
          <button
            type="button"
            className={`card__select ${selected ? 'is-on' : ''}`}
            tabIndex={-1}
            aria-pressed={selected}
            aria-label={selected ? `Fjern ${text.title} fra valget` : `Velg ${text.title}`}
            title={selected ? 'Fjern fra valget' : 'Velg'}
            onClick={() => sel.toggle(item)}
          >
            {selected && <Icon name="check" size={14} strokeWidth={3.2} />}
          </button>
          {isAdmin && (
            <button
              type="button"
              className="card__tool card__tool--edit"
              tabIndex={-1}
              aria-label="Rediger"
              title="Rediger"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setEditing('edit');
              }}
            >
              <Icon name="pencil" size={17} />
            </button>
          )}
          <div className="card__tool card__tool--more">
            <Menu label={`Flere valg for ${text.title}`} tooltip={false} cardRef={variant === 'poster' ? cardRef : undefined} dataNav={false} buttonClassName="card__tool-btn" trigger={<Icon name="moreVertical" size={19} />} items={menu} />
          </div>
        </div>
      </div>
      {linked ? (
        // Episoder: serienavnet og episoden er egne lenker (kortet over gjør det samme som før). Hver side får én
        // tabulatorstopp; flere linjer til samme side (episodenavn + «S2 · E3») er én stopp for tastatur og skjermleser.
        <div className="card__meta card__meta--links">
          {[cap.title, ...capLines].map((line, i) => (
            <div key={i} className={i === 0 ? 'card__title' : 'card__sub'} title={i === 0 ? text.title : undefined}>
              {line.map((part, j) => (
                <Fragment key={j}>
                  {j > 0 && ' · '}
                  {metaLink(part, i === 0)}
                </Fragment>
              ))}
            </div>
          ))}
          {noteText && <div className="card__sub card__note">{metaLink({ text: noteText, to: 'episode' })}</div>}
        </div>
      ) : (
        <Link to={href} className="card__meta" tabIndex={-1} aria-hidden>
          <div className="card__title" title={text.title}>
            {text.title}
          </div>
          {lines.map((l, i) => (
            <div key={i} className="card__sub">
              {metaNodes(l)}
            </div>
          ))}
          {noteText && <div className="card__sub card__note">{noteText}</div>}
        </Link>
      )}
    </div>
    {editing && <Suspense fallback={null}><CardEditDialog itemId={item.id} mode={editing} onClose={() => setEditing(null)} /></Suspense>}
    </>
  );
});

export function PersonCard({ id, name, role, profileUrl }: { id: string; name: string; role?: string | null; profileUrl: string | null }) {
  return (
    <Link to={`/person/${encodeURIComponent(id)}`} className="pcard" data-nav aria-label={[name, role].filter(Boolean).join(', ')}>
      <div className="pcard__art">
        <Img src={profileUrl} title={name} width={342} round />
      </div>
      <div className="pcard__name">{name}</div>
      {role && <div className="pcard__role">{role}</div>}
    </Link>
  );
}
