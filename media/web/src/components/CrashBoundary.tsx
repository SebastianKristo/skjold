// Når en side krasjer i nettleseren, viser vi en feilside i stedet for en tom, grå side.
// Feil som kommer av at serveren er oppdatert mens fanen var åpen (gamle filer som ikke finnes lenger),
// løses ved å laste siden på nytt én gang av seg selv.
import { Component, type ReactNode } from 'react';

const RELOADED_KEY = 'skjold.crashReload';

/** «Failed to fetch dynamically imported module», «Importing a module script failed», MIME-feil for .js … */
export function isStaleBuildError(e: unknown): boolean {
  const msg = String((e as { message?: string } | null)?.message ?? e ?? '');
  return /dynamically imported module|Importing a module script failed|error loading dynamically imported|Loading chunk|ChunkLoadError|MIME type/i.test(msg);
}

/** Last inn på nytt én gang per økt (unngår en evig løkke hvis feilen ikke går over). */
export function reloadOnce(): boolean {
  try {
    if (sessionStorage.getItem(RELOADED_KEY)) return false;
    sessionStorage.setItem(RELOADED_KEY, String(Date.now()));
  } catch {
    /* privat modus: last inn likevel */
  }
  window.location.reload();
  return true;
}

/** En vellykket sidevisning: neste gamle-filer-feil får lov til å laste inn på nytt igjen. */
export function clearReloadFlag() {
  try {
    sessionStorage.removeItem(RELOADED_KEY);
  } catch {
    /* ignorer */
  }
}

interface State {
  error: Error | null;
}

export class CrashBoundary extends Component<{ children: ReactNode; resetKey?: string }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error('[skjold] siden krasjet', error);
    if (isStaleBuildError(error)) reloadOnce();
  }

  componentDidUpdate(prev: { resetKey?: string }) {
    // Ny side (annen adresse): prøv igjen
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null });
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const stale = isStaleBuildError(error);
    return (
      <div className="crash" role="alert">
        <div className="crash__card">
          <div className="crash__eyebrow">{stale ? 'NY VERSJON' : 'FEIL'}</div>
          <h1 className="crash__title">{stale ? 'Skjold Media er oppdatert' : 'Siden kunne ikke vises'}</h1>
          <p className="crash__text">
            {stale
              ? 'Serveren har fått en ny versjon mens siden var åpen. Last inn på nytt for å fortsette.'
              : 'Noe gikk galt i nettleseren. Prøv å laste inn på nytt. Skjer det igjen, send gjerne feilteksten under til den som drifter serveren.'}
          </p>
          {!stale && <pre className="crash__detail">{error.message || String(error)}</pre>}
          <div className="crash__actions">
            <button type="button" className="btn btn--primary" onClick={() => window.location.reload()}>
              Last inn på nytt
            </button>
            <a className="crash__link" href="/">
              Til Hjem
            </a>
          </div>
        </div>
      </div>
    );
  }
}
