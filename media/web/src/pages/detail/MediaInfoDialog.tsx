// «Medieinfo» i «…»-menyen på detaljsiden (docs/API.md «Medieinfo»): filen, sammendraget, videospor, alle lydspor og
// alle undertekster – én seksjon per fil/utgave. Kompakte rader (etikett til venstre, verdi til høyre, tekniske verdier i
// IBM Plex Mono) og sammenfoldbare spor. Serier og sesonger viser episodene med lenke til hver episodes medieinfo.
// «Slett filer» (bare admin med «Tillat sletting av media») spør alltid først.
import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { admin } from '../../api/admin';
import { api } from '../../api/endpoints';
import type { MediaInfo, MediaInfoAudio, MediaInfoEpisode, MediaInfoFile, MediaInfoSubtitle, MediaInfoVideo } from '../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { ErrorState, Spinner } from '../../components/Feedback';
import { Icon } from '../../components/Icon';
import { Modal } from '../../components/Modal';
import { useToast } from '../../components/Toast';
import { formatBytes } from '../../utils/format';
import { errorMessage, useAsync } from '../../utils/hooks';
import '../../styles/mediainfo.css';

const nb = (n: number, digits = 0) => n.toLocaleString('nb-NO', { maximumFractionDigits: digits });

/** «1:44:13» */
export function clock(sec: number | null): string | null {
  if (!sec) return null;
  const s = Math.round(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
}
/** «9,8 Mbit/s» / «640 kbit/s» */
export function bitrate(bps: number | null): string | null {
  if (!bps) return null;
  return bps >= 1_000_000 ? `${nb(bps / 1_000_000, 1)} Mbit/s` : `${nb(Math.round(bps / 1000))} kbit/s`;
}
/** «4,83 GB (4 831 838 208 byte)» */
function size(bytes: number | null): string | null {
  if (!bytes) return null;
  return `${formatBytes(bytes)} (${nb(bytes)} byte)`;
}
/** Visningsnavnet, med tittelen bak når den sier noe mer («Engelsk (AAC stereo) – Kommentarspor»). */
const withTitle = (display: string, title: string | null) => (title && !display.toLowerCase().includes(title.toLowerCase()) ? `${display} – ${title}` : display);
const yesNo = (b: boolean) => (b ? 'Ja' : 'Nei');
const upper = (s: string | null) => (s ? s.toUpperCase() : null);
const SOURCE: Record<string, string> = { embedded: 'Innebygd i filen', external: 'Egen fil', downloaded: 'Lastet ned', uploaded: 'Lastet opp' };
const SCAN: Record<string, string> = { progressive: 'Progressiv', interlaced: 'Linjeflettet' };

type Value = ReactNode | string | number | null | undefined;
interface Row {
  label: string;
  value: Value;
  /** Tekniske verdier i IBM Plex Mono */
  mono?: boolean;
}

/** Radene; tomme verdier (ukjent) hoppes over. */
function Rows({ rows }: { rows: Row[] }) {
  const shown = rows.filter((r) => r.value != null && r.value !== '');
  if (!shown.length) return <p className="minfo__empty">Ingen opplysninger.</p>;
  return (
    <dl className="minfo__dl">
      {shown.map((r) => (
        <div className="minfo__row" key={r.label}>
          <dt>{r.label}</dt>
          <dd className={r.mono ? 'is-mono' : undefined}>{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Sammenfoldbar seksjon (ett spor). */
function Track({ kind, title, tags, open, children }: { kind: string; title: string; tags?: string[]; open?: boolean; children: ReactNode }) {
  return (
    <details className="minfo__track" open={open}>
      <summary data-nav>
        <span className="minfo__kind">{kind}</span>
        <span className="minfo__track-title">{title}</span>
        {tags?.map((t) => (
          <span key={t} className="pill">{t}</span>
        ))}
        <Icon name="chevronDown" size={16} className="minfo__chev" />
      </summary>
      {children}
    </details>
  );
}

export function videoRows(v: MediaInfoVideo): Row[] {
  return [
    { label: 'Kodek', value: upper(v.codec), mono: true },
    { label: 'Visningsnavn', value: v.displayTitle },
    { label: 'Bitrate', value: bitrate(v.bitrate), mono: true },
    { label: 'Bitdybde', value: v.bitDepth ? `${v.bitDepth} bit` : null, mono: true },
    { label: 'Chroma-plassering', value: v.chromaLocation, mono: true },
    { label: 'Chroma-subsampling', value: v.chromaSubsampling, mono: true },
    { label: 'Kodet høyde', value: v.codedHeight, mono: true },
    { label: 'Kodet bredde', value: v.codedWidth, mono: true },
    { label: 'Fargeprimærer', value: v.colorPrimaries, mono: true },
    { label: 'Fargeområde', value: v.colorRange, mono: true },
    { label: 'Fargerom', value: v.colorSpace, mono: true },
    { label: 'Fargeoverføring', value: v.colorTransfer, mono: true },
    { label: 'Bildefrekvens', value: v.frameRate ? `${nb(v.frameRate, 3)} fps` : null, mono: true },
    { label: 'Høyde', value: v.height, mono: true },
    { label: 'Bredde', value: v.width, mono: true },
    { label: 'Bildeforhold', value: v.aspectRatio, mono: true },
    { label: 'Nivå', value: v.level, mono: true },
    { label: 'Profil', value: v.profile, mono: true },
    { label: 'Referansebilder', value: v.refFrames, mono: true },
    { label: 'Skanning', value: v.scanType ? SCAN[v.scanType] : null },
    { label: 'HDR-type', value: v.hdr },
    { label: 'Pikselformat', value: v.pixelFormat, mono: true },
    { label: 'Tittel', value: v.title },
    { label: 'Strømindeks', value: v.index, mono: true },
  ];
}

export function audioRows(a: MediaInfoAudio): Row[] {
  return [
    { label: 'Kodek', value: upper(a.codec), mono: true },
    { label: 'Kanaler', value: a.channels, mono: true },
    { label: 'Kanaloppsett', value: a.channelLayout, mono: true },
    { label: 'Bitrate', value: bitrate(a.bitrate), mono: true },
    { label: 'Bitdybde', value: a.bitDepth ? `${a.bitDepth} bit` : null, mono: true },
    { label: 'Språk', value: a.language },
    { label: 'Språkkode', value: a.languageCode, mono: true },
    { label: 'Profil', value: a.profile, mono: true },
    { label: 'Samplingsfrekvens', value: a.sampleRate ? `${nb(a.sampleRate)} Hz` : null, mono: true },
    { label: 'Tittel', value: a.title },
    { label: 'Visningsnavn', value: a.displayTitle },
    { label: 'Standard', value: yesNo(a.default) },
    { label: 'Tvunget', value: yesNo(a.forced) },
    { label: 'Strømindeks', value: a.index, mono: true },
  ];
}

export function subtitleRows(s: MediaInfoSubtitle): Row[] {
  return [
    { label: 'Format', value: upper(s.format), mono: true },
    { label: 'Kodek', value: s.codec, mono: true },
    { label: 'Språk', value: s.language },
    { label: 'Språkkode', value: s.languageCode, mono: true },
    { label: 'Hørselshemmede (SDH)', value: yesNo(s.hearingImpaired) },
    { label: 'Tvunget', value: yesNo(s.forced) },
    { label: 'Standard', value: yesNo(s.default) },
    { label: 'Plassering', value: s.external ? 'Ekstern fil' : 'Innebygd' },
    { label: 'Kilde', value: SOURCE[s.source] ?? s.source },
    { label: 'Leverandør', value: s.provider },
    { label: 'Tekstbasert', value: yesNo(s.textBased) },
    { label: 'Tittel', value: s.title },
    { label: 'Sti', value: s.path, mono: true },
    { label: 'Visningsnavn', value: s.displayTitle },
    { label: 'Strømindeks', value: s.index, mono: true },
  ];
}

function FileSection({ file, index, count }: { file: MediaInfoFile; index: number; count: number }) {
  const notify = useToast();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(file.path);
      notify('Stien er kopiert', 'success');
    } catch {
      notify(file.path);
    }
  };
  const head = [file.videoResolution, upper(file.videoCodec), file.audioChannels, upper(file.container)].filter((x): x is string => !!x);
  return (
    <section className="minfo__file" aria-label={count > 1 ? `Fil ${index + 1} av ${count}` : 'Fil'}>
      <header className="minfo__file-head">
        <h3 className="minfo__file-title">{count > 1 ? `${file.name ?? `Fil ${index + 1}`}` : file.fileName}</h3>
        <div className="minfo__pills">
          {head.map((t) => (
            <span key={t} className="pill">{t}</span>
          ))}
        </div>
      </header>

      <h4 className="minfo__label">Fil</h4>
      <div className="minfo__path">
        <code>{file.path}</code>
        <button className="btn btn--sm" onClick={() => void copy()} data-nav>
          <Icon name="copy" size={15} /> Kopier sti
        </button>
      </div>

      <h4 className="minfo__label">Media</h4>
      <Rows
        rows={[
          { label: 'Varighet', value: clock(file.duration), mono: true },
          { label: 'Bitrate', value: bitrate(file.bitrate), mono: true },
          { label: 'Bredde', value: file.width, mono: true },
          { label: 'Høyde', value: file.height, mono: true },
          { label: 'Bildeforhold', value: file.aspectRatio ? nb(file.aspectRatio, 2) : null, mono: true },
          { label: 'Videooppløsning', value: file.videoResolution, mono: true },
          { label: 'Beholder', value: upper(file.container), mono: true },
          { label: 'Bildefrekvens', value: file.videoFrameRate, mono: true },
          { label: 'Videokodek', value: upper(file.videoCodec), mono: true },
          { label: 'Videoprofil', value: file.videoProfile, mono: true },
          { label: 'Lydkodek', value: upper(file.audioCodec), mono: true },
          { label: 'Lydkanaler', value: file.audioChannels, mono: true },
          { label: 'Lydprofil', value: file.audioProfile, mono: true },
        ]}
      />

      <h4 className="minfo__label">Del</h4>
      <Rows
        rows={[
          { label: 'Varighet', value: clock(file.duration), mono: true },
          { label: 'Filnavn', value: file.fileName, mono: true },
          { label: 'Størrelse', value: size(file.size), mono: true },
          { label: 'Beholder', value: upper(file.container), mono: true },
        ]}
      />

      <h4 className="minfo__label">Spor</h4>
      <div className="minfo__tracks">
        {file.video.map((v, i) => (
          <Track key={`v${i}`} kind="Video" title={v.displayTitle} tags={v.hdr && v.hdr !== 'SDR' ? [v.hdr] : undefined} open={i === 0}>
            <Rows rows={videoRows(v)} />
          </Track>
        ))}
        {file.audio.map((a, i) => (
          <Track key={`a${i}`} kind="Lyd" title={withTitle(a.displayTitle, a.title)} tags={a.default ? ['Standard'] : undefined}>
            <Rows rows={audioRows(a)} />
          </Track>
        ))}
        {file.subtitles.map((s, i) => (
          <Track
            key={`s${i}`}
            kind="Tekst"
            title={withTitle(s.displayTitle, s.title)}
            tags={[s.default ? 'Standard' : null, s.external ? 'Ekstern' : null].filter((x): x is string => !!x)}
          >
            <Rows rows={subtitleRows(s)} />
          </Track>
        ))}
        {!file.video.length && !file.audio.length && !file.subtitles.length && <p className="minfo__empty">Ingen spor funnet i filen.</p>}
      </div>
    </section>
  );
}

const code = (e: Pick<MediaInfoEpisode, 'seasonNumber' | 'episodeNumber'>) =>
  e.seasonNumber != null && e.episodeNumber != null ? `S${e.seasonNumber} E${e.episodeNumber}` : e.episodeNumber != null ? `E${e.episodeNumber}` : '';

function EpisodeList({ episodes, onOpen }: { episodes: MediaInfoEpisode[]; onOpen: (id: string) => void }) {
  if (!episodes.length) return <p className="minfo__empty">Ingen episoder.</p>;
  const total = episodes.reduce((s, e) => s + (e.size ?? 0), 0);
  const seasons = [...new Set(episodes.map((e) => e.seasonNumber))];
  return (
    <div className="minfo__eps">
      <p className="minfo__sum">
        {episodes.length} {episodes.length === 1 ? 'episode' : 'episoder'}
        {total ? ` · ${formatBytes(total)}` : ''}
      </p>
      {seasons.map((sn) => (
        <section key={String(sn)}>
          {seasons.length > 1 && <h4 className="minfo__label">{sn === 0 ? 'Spesialepisoder' : sn == null ? 'Uten sesong' : `Sesong ${sn}`}</h4>}
          <ul className="minfo__eplist">
            {episodes
              .filter((e) => e.seasonNumber === sn)
              .map((e) => (
                <li key={e.id}>
                  <button className="minfo__ep" onClick={() => onOpen(e.id)} data-nav>
                    <span className="minfo__ep-code">{code(e)}</span>
                    <span className="minfo__ep-title">{e.title}</span>
                    <span className="minfo__ep-meta">
                      {e.fileCount === 0 ? 'Ingen fil' : [e.videoResolution, e.size ? formatBytes(e.size) : null, e.fileCount > 1 ? `${e.fileCount} filer` : null].filter(Boolean).join(' · ')}
                    </span>
                    <Icon name="chevronRight" size={16} />
                  </button>
                </li>
              ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

export function MediaInfoDialog({ itemId, onClose, onDeleted }: { itemId: string; onClose: () => void; onDeleted: () => void }) {
  const { user } = useAuth();
  const notify = useToast();
  const navigate = useNavigate();
  const { data, error, loading, reload } = useAsync((signal) => api.mediaInfo(itemId, signal), [itemId]);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const remove = async (info: MediaInfo) => {
    setDeleting(true);
    try {
      const r = await admin.deleteMedia(info.id);
      notify(`Slettet ${r.deleted} ${r.deleted === 1 ? 'fil' : 'filer'}`, 'success');
      onDeleted();
    } catch (e) {
      notify(errorMessage(e), 'error');
      setDeleting(false);
      setConfirming(false);
    }
  };

  const subtitle = data
    ? data.type === 'episode'
      ? [data.showTitle, code(data), data.title].filter(Boolean).join(' · ')
      : data.type === 'season' && data.showTitle
        ? `${data.showTitle} · ${data.title}`
        : data.title
    : null;
  const canDeleteFiles = !!data && data.canDelete && data.files.length > 0;

  const footer = data && data.files.length > 0 && user?.isAdmin ? (
    canDeleteFiles ? (
      confirming ? (
        <div className="minfo__confirm" role="alertdialog" aria-label="Bekreft sletting">
          <p>
            Slette {data.files.length === 1 ? 'filen' : `alle ${data.files.length} filene`} for «{data.title}» fra disken? Dette kan ikke angres.
          </p>
          <div className="minfo__confirm-actions">
            <button className="btn" onClick={() => setConfirming(false)} disabled={deleting} data-nav>
              Avbryt
            </button>
            <button className="btn btn--danger" onClick={() => void remove(data)} disabled={deleting} data-nav>
              {deleting ? <Spinner size={16} /> : <Icon name="trash" size={16} />} Slett for godt
            </button>
          </div>
        </div>
      ) : (
        <button className="btn btn--danger btn--sm" onClick={() => setConfirming(true)} data-nav>
          <Icon name="trash" size={16} /> Slett filer …
        </button>
      )
    ) : (
      <p className="minfo__hint">«Slett filer» er slått av. Slå på «Tillat sletting av media» i Innstillinger › Biblioteker.</p>
    )
  ) : undefined;

  return (
    <Modal title="Medieinfo" icon="info" onClose={onClose} size="lg" className="minfo" footer={footer}>
      {loading && !data ? (
        <div className="minfo__loading">
          <Spinner />
        </div>
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : data ? (
        <>
          {subtitle && <p className="minfo__for">{subtitle}</p>}
          {data.episodes ? (
            <EpisodeList episodes={data.episodes} onOpen={(id) => navigate(`/item/${encodeURIComponent(id)}?action=mediainfo`)} />
          ) : data.files.length ? (
            data.files.map((f, i) => <FileSection key={f.id} file={f} index={i} count={data.files.length} />)
          ) : (
            <p className="minfo__empty">Ingen filer for dette elementet.</p>
          )}
        </>
      ) : null}
    </Modal>
  );
}
