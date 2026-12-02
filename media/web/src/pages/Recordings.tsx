// Opptak (DVR, docs/DIREKTE-TV.md § Opptak): «Ta opp» / «Ta opp serien» fra programdetaljene og spilleren (med
// kvalitet), og opptakssiden («opptaksmaskinen», recordings/RecordingsView.tsx). Ferdige opptak ligger i biblioteket
// «Opptak» og spilles som vanlige titler – med «Hopp over reklame».
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { REC_QUALITIES, livetvApi, type LiveProgram, type RecQuality } from '../api/livetv';
import { useAuth } from '../auth/AuthContext';
import { Icon } from '../components/Icon';
import { useToast } from '../components/Toast';
import { errorMessage } from '../utils/hooks';

const KEEP_COUNTS = [0, 3, 5, 10, 20];
const KEEP_DAYS = [0, 7, 14, 30, 90];

/**
 * «Ta opp dette programmet» og «Ta opp serien» (med «bare nye», «behold de siste N» og «slett etter X dager»).
 * Vises i programdetaljene (TV-guiden) og i spilleren.
 */
export function RecordActions({ program, onChanged, compact = false }: { program: LiveProgram; onChanged?: (p: LiveProgram) => void; compact?: boolean }) {
  const { user } = useAuth();
  const notify = useToast();
  const [busy, setBusy] = useState(false);
  const [series, setSeries] = useState(false);
  const [newOnly, setNewOnly] = useState(true);
  const [keepCount, setKeepCount] = useState(0);
  const [keepDays, setKeepDays] = useState(0);
  const [quality, setQuality] = useState<RecQuality | ''>('');
  if (user?.isKid || program.placeholder || Date.parse(program.end) <= Date.now()) return null;

  if (program.recording) {
    return (
      <div className="rec-state">
        <span className={`rec-dot ${program.recordingNow ? 'is-live' : ''}`} aria-hidden />{' '}
        {program.recordingNow ? 'Tas opp nå' : program.recording === 'series' ? 'Serien tas opp' : 'Programmet tas opp'}
        <Link to="/tv/opptak" className="rec-state__link" data-nav>
          Opptak ›
        </Link>
      </div>
    );
  }

  const record = async (asSeries: boolean) => {
    setBusy(true);
    try {
      await livetvApi.recordings.create(
        asSeries
          ? { programId: program.id, series: true, newOnly, keepCount: keepCount || null, keepDays: keepDays || null, quality: quality || null }
          : { programId: program.id, quality: quality || null },
      );
      notify(asSeries ? `«${program.title}» tas opp som serie` : `«${program.title}» tas opp`, 'success');
      onChanged?.({ ...program, recording: asSeries ? 'series' : 'program' });
      setSeries(false);
    } catch (e) {
      notify(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`rec-actions ${compact ? 'rec-actions--compact' : ''}`}>
      <div className="btn-row rec-actions__row">
        <button className="btn rec-btn" onClick={() => void record(false)} disabled={busy} data-nav>
          <span className="rec-btn__dot" aria-hidden /> Ta opp
        </button>
        <button className={`btn ${series ? 'is-on' : ''}`} onClick={() => setSeries((s) => !s)} aria-expanded={series} disabled={busy} data-nav>
          <Icon name="stack" size={16} /> Ta opp serien
        </button>
        <label className="rec-q">
          <Icon name="quality" size={16} />
          <select value={quality} onChange={(e) => setQuality(e.target.value as RecQuality | '')} aria-label="Kvalitet">
            <option value="">Standardkvalitet</option>
            {REC_QUALITIES.map((q) => (
              <option key={q.id} value={q.id}>
                {q.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      {series && (
        <div className="rec-series">
          <p className="rec-series__help">Alle sendinger av «{program.title}» på denne kanalen.</p>
          <label className="rec-check">
            <input type="checkbox" checked={newOnly} onChange={(e) => setNewOnly(e.target.checked)} /> Bare nye episoder (ikke reprise)
          </label>
          <div className="rec-series__row">
            <label>
              Behold
              <select value={keepCount} onChange={(e) => setKeepCount(Number(e.target.value))}>
                {KEEP_COUNTS.map((n) => (
                  <option key={n} value={n}>
                    {n ? `de siste ${n}` : 'alle'}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Slett etter
              <select value={keepDays} onChange={(e) => setKeepDays(Number(e.target.value))}>
                {KEEP_DAYS.map((n) => (
                  <option key={n} value={n}>
                    {n ? `${n} dager` : 'aldri'}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <button className="btn btn--primary" onClick={() => void record(true)} disabled={busy} data-nav>
            {busy ? 'Lagrer …' : 'Ta opp serien'}
          </button>
        </div>
      )}
    </div>
  );
}

// Opptakssiden («opptaksmaskinen») ligger i recordings/RecordingsView.tsx
export { RecordingsView } from './recordings/RecordingsView';
