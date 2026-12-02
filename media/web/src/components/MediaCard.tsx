import { memo, useEffect, useState } from 'react';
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
}

/** Caption under the artwork (Plex): title, then muted lines. Episodes and posters carry a subtle «★ 7,3». */
function caption(item: ItemSummary, variant: Variant, inSeason?: boolean): { title: string; lines: string[] } {
  const code = episodeCode(item);
  const star = starRating(item.rating);
  const join = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(' · ');
  if (item.type === 'episode') {
    if (variant === 'thumb') {
      // Sesongsiden: nummer først, så navnet («3. Brevet»; bare «Episode 3» når navnet er generisk)
      if (inSeason) return { title: episodeTitle(item), lines: [join(formatRuntime(item.runtime), star)].filter(Boolean) };
      // «Neste episode» / «Fortsett»: episodens navn + serie og kode. Generisk navn: serien som tittel, så nummeret står én gang.
      const name = episodeName(item);
      return {
        title: name ?? item.showTitle ?? item.title,
        lines: [join(name ? item.showTitle : null, code), join(formatRuntime(item.runtime), star)].filter(Boolean),
      };
    }
    return { title: item.showTitle || item.title, lines: [item.showTitle ? episodeName(item) : null, join(code, star)].filter(Boolean) as string[] };
  }
  if (item.type === 'season') {
    const name = item.title || (item.seasonNumber != null ? `Sesong ${item.seasonNumber}` : 'Sesong');
    const count = item.childCount ?? null;
    return { title: name, lines: count ? [`${count} ${count === 1 ? 'episode' : 'episoder'}`] : [] };
  }
  if (item.type === 'show') {
    const first = item.year ? String(item.year) : item.childCount ? `${item.childCount} ${item.childCount === 1 ? 'sesong' : 'sesonger'}` : null;
    const line = join(first, star);
    return { title: item.title, lines: line ? [line] : [] };
  }
  const line = join(item.year ? String(item.year) : null, star);
  return { title: item.title, lines: line ? [line] : [] };
}

const EMPTY_UD: UserData = { played: false, position: 0, progress: 0, lastPlayedAt: null, favorite: false, playCount: 0 };

export const MediaCard = memo(function MediaCard({ item, variant = 'poster', to, subtitle, note, showProgress = true, inSeason }: Props) {
  const { user } = useAuth();
  const notify = useToast();
  const navigate = useNavigate();
  const { play } = usePlay();
  const sel = useSelection();
  // Reserve hvis serveren sender et element uten brukerdata, så kortet aldri krasjer siden.
  const [ud, setUd] = useState<UserData>(item.userData ?? EMPTY_UD);
  useEffect(() => setUd(item.userData ?? EMPTY_UD), [item.userData]);

  const text = caption(item, variant, inSeason);
  const lines = subtitle !== undefined ? ([subtitle].filter(Boolean) as string[]) : text.lines;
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
          { label: 'Fiks treff …', icon: 'link', onSelect: () => navigate(withAction('identify')), hidden: item.type === 'episode' || item.type === 'season' },
          { label: 'Rediger metadata …', icon: 'pencil', onSelect: () => navigate(withAction('edit')) },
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

  return (
    <div className={`card card--${variant} ${selected ? 'is-selected' : ''} ${sel.active ? 'is-selecting' : ''}`}>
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
            <button type="button" className="card__tool card__tool--edit" tabIndex={-1} aria-label="Rediger" title="Rediger" onClick={() => navigate(withAction('edit'))}>
              <Icon name="pencil" size={17} />
            </button>
          )}
          <div className="card__tool card__tool--more">
            <Menu label={`Flere valg for ${text.title}`} tooltip={false} portal dataNav={false} buttonClassName="card__tool-btn" trigger={<Icon name="moreVertical" size={19} />} items={menu} />
          </div>
        </div>
      </div>
      <Link to={href} className="card__meta" tabIndex={-1} aria-hidden>
        <div className="card__title" title={text.title}>
          {text.title}
        </div>
        {lines.map((l, i) => (
          <div key={i} className="card__sub">
            {l}
          </div>
        ))}
        {(note !== undefined ? note : variant === 'thumb' ? remaining : null) && <div className="card__sub card__note">{note !== undefined ? note : remaining}</div>}
      </Link>
    </div>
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
