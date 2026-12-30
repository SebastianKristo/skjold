import { forwardRef, useEffect, type ReactNode } from 'react';
import type { AudioTrack, PlaybackInfo, Quality, QualityId, SubtitleTrack } from '../api/types';
import { audioTrackLabel, subtitleLabel } from '../utils/format';
import type { WebPrefs } from '../utils/webPrefs';

export const RATES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
export const rateLabel = (r: number) => `${r.toLocaleString('nb-NO')}×`;

const SIZE: Record<WebPrefs['subtitleSize'], string> = { small: 'Liten', normal: 'Normal', large: 'Stor', xlarge: 'Ekstra stor' };
const BACKGROUND: Record<WebPrefs['subtitleBackground'], string> = { none: 'Ingen', shadow: 'Skygge', translucent: 'Halvgjennomsiktig', solid: 'Svart' };
const POSITION: Record<WebPrefs['subtitlePosition'], string> = { bottom: 'Nederst', raised: 'Litt høyere', top: 'Øverst' };

/** One form row: right-aligned grey label, left-aligned gold value. */
function Row({ label, id, disabled, children }: { label: string; id?: string; disabled?: boolean; children: ReactNode }) {
  return (
    <div className={`pset__row ${disabled ? 'is-disabled' : ''}`}>
      <label className="pset__label" htmlFor={id}>
        {label}
      </label>
      <div className="pset__value">{children}</div>
    </div>
  );
}

/** Native select drawn as gold text with a small ▾ (keyboard and screen readers get the real control). */
function Choice<T extends string | number>({
  id,
  value,
  options,
  onChange,
  disabled,
}: {
  id: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  disabled?: boolean;
}) {
  return (
    <span className="pset__select">
      <select
        id={id}
        value={String(value)}
        disabled={disabled}
        onChange={(e) => {
          const o = options.find((x) => String(x.value) === e.target.value);
          if (o) onChange(o.value);
        }}
      >
        {options.map((o) => (
          <option key={String(o.value)} value={String(o.value)}>
            {o.label}
          </option>
        ))}
      </select>
      <span className="pset__caret" aria-hidden="true">
        ▾
      </span>
    </span>
  );
}

const fmtOffset = (ms: number) => `${ms > 0 ? '+' : ''}${(ms / 1000).toLocaleString('nb-NO', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} s`;

export interface PlaybackSettingsProps {
  qualities: Quality[];
  quality: QualityId;
  onQuality: (q: QualityId) => void;
  rate: number;
  onRate: (r: number) => void;
  info: PlaybackInfo | null;
  onAudio: (i: number) => void;
  subTracks: SubtitleTrack[];
  subtitleId: string | null;
  onSubtitle: (id: string | null) => void;
  /** The subtitle the browser renders (text based) – size / position / offset only apply to it. */
  activeSub: SubtitleTrack | null;
  offsetMs: number;
  onOffset: (ms: number) => void;
  webPrefs: WebPrefs;
  onWebPrefs: (patch: Partial<WebPrefs>) => void;
  autoPlayNext: boolean;
  onAutoPlayNext: (on: boolean) => void;
  isEpisode: boolean;
  casting: boolean;
}

/** «Avspillingsinnstillinger»: full-width panel above the bottom bar with a two-column form. */
export const PlaybackSettings = forwardRef<HTMLDivElement, PlaybackSettingsProps>(function PlaybackSettings(p, ref) {
  useEffect(() => {
    const el = (ref && typeof ref === 'object' ? ref.current : null)?.querySelector<HTMLElement>('select:not(:disabled), input, button');
    el?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const audio: AudioTrack[] = p.info?.audioTracks ?? [];
  const subsOff = p.subtitleId == null;
  const styleOff = !p.activeSub;

  return (
    <div className="pset" ref={ref} role="dialog" aria-label="Avspillingsinnstillinger" data-nav-scope>
      <h2 className="pset__title">Avspillingsinnstillinger</h2>
      <div className="pset__form">
        <Row label="Kvalitet" id="pset-quality" disabled={p.casting}>
          <Choice id="pset-quality" value={p.quality} options={p.qualities.map((q) => ({ value: q.id, label: q.label }))} onChange={p.onQuality} disabled={p.casting} />
        </Row>
        <Row label="Avspillingshastighet" id="pset-rate" disabled={p.casting}>
          <Choice id="pset-rate" value={p.rate} options={RATES.map((r) => ({ value: r, label: r === 1 ? '1× (normal)' : rateLabel(r) }))} onChange={p.onRate} disabled={p.casting} />
        </Row>
        <Row label="Lydspor" id="pset-audio" disabled={audio.length === 0 || p.casting}>
          {audio.length === 0 ? (
            <span className="pset__static">Ingen lydspor</span>
          ) : (
            <Choice
              id="pset-audio"
              value={p.info?.selectedAudioIndex ?? audio[0].index}
              options={audio.map((t) => ({ value: t.index, label: audioTrackLabel(t) }))}
              onChange={p.onAudio}
              disabled={p.casting}
            />
          )}
        </Row>
        <Row label="Undertekster" id="pset-subs">
          <Choice<string>
            id="pset-subs"
            value={p.subtitleId ?? ''}
            options={[{ value: '', label: 'Av' }, ...p.subTracks.map((t) => ({ value: t.id, label: t.textBased ? subtitleLabel(t) : `${subtitleLabel(t)} (brennes inn)` }))]}
            onChange={(v) => p.onSubtitle(v || null)}
          />
        </Row>
        <Row label="Skrift" id="pset-font" disabled={styleOff}>
          <Choice id="pset-font" value={p.webPrefs.subtitleFont} options={entries({'sans-serif':'Standard',serif:'Antikva',monospace:'Fast bredde'})} onChange={v=>p.onWebPrefs({subtitleFont:v})} disabled={styleOff}/>
        </Row>
        <Row label="Farge" id="pset-ink" disabled={styleOff}>
          <Choice id="pset-ink" value={p.webPrefs.subtitleInk} options={entries({white:'Hvit',yellow:'Gul',cyan:'Lyseblå'})} onChange={v=>p.onWebPrefs({subtitleInk:v})} disabled={styleOff}/>
        </Row>
        <Row label="Størrelse" id="pset-size" disabled={styleOff}>
          <Choice id="pset-size" value={p.webPrefs.subtitleSize} options={entries(SIZE)} onChange={(v) => p.onWebPrefs({ subtitleSize: v })} disabled={styleOff} />
        </Row>
        <Row label="Bakgrunn" id="pset-bg" disabled={styleOff}>
          <Choice id="pset-bg" value={p.webPrefs.subtitleBackground} options={entries(BACKGROUND)} onChange={(v) => p.onWebPrefs({ subtitleBackground: v })} disabled={styleOff} />
        </Row>
        <Row label="Posisjon" id="pset-pos" disabled={styleOff}>
          <Choice id="pset-pos" value={p.webPrefs.subtitlePosition} options={entries(POSITION)} onChange={(v) => p.onWebPrefs({ subtitlePosition: v })} disabled={styleOff} />
        </Row>
        <Row label="Forskyvning" disabled={styleOff}>
          <span className="pset__offset" role="group" aria-label="Forskyvning av undertekster">
            <button className="pset__step" onClick={() => p.onOffset(p.offsetMs - 1000)} disabled={styleOff} aria-label="1 sekund tidligere">
              −1
            </button>
            <button className="pset__step" onClick={() => p.onOffset(p.offsetMs - 100)} disabled={styleOff} aria-label="0,1 sekund tidligere">
              −0,1
            </button>
            <button
              className="pset__offset-value tabular"
              onClick={() => p.onOffset(0)}
              disabled={styleOff || p.offsetMs === 0}
              title="Nullstill"
              aria-label={`Forskyvning ${fmtOffset(p.offsetMs)}, trykk for å nullstille`}
            >
              {fmtOffset(styleOff ? 0 : p.offsetMs)}
            </button>
            <button className="pset__step" onClick={() => p.onOffset(p.offsetMs + 100)} disabled={styleOff} aria-label="0,1 sekund senere">
              +0,1
            </button>
            <button className="pset__step" onClick={() => p.onOffset(p.offsetMs + 1000)} disabled={styleOff} aria-label="1 sekund senere">
              +1
            </button>
          </span>
        </Row>
        {p.isEpisode && (
          <Row label="Automatisk avspilling" id="pset-autoplay">
            <span className="pset__check">
              <input id="pset-autoplay" type="checkbox" checked={p.autoPlayNext} onChange={(e) => p.onAutoPlayNext(e.target.checked)} />
              <span>Neste episode</span>
            </span>
          </Row>
        )}
      </div>
      {styleOff && (
        <p className="pset__hint">
          {subsOff ? 'Slå på undertekster for å endre størrelse, posisjon og forskyvning.' : 'Innbrente undertekster kan ikke justeres her.'}
        </p>
      )}
    </div>
  );
});

function entries<K extends string>(map: Record<K, string>): { value: K; label: string }[] {
  return (Object.keys(map) as K[]).map((k) => ({ value: k, label: map[k] }));
}
