// QR-koden på TV-en (og andre enheter som logger inn med kode) peker på /link?code=…. Skannes den med kameraet på en
// iPhone, iPad eller Android-telefon, åpner nettleseren denne siden først: «Åpne i Skjold Media-appen» sender koden til
// appen (skjold://link?code=…), der du allerede er logget inn og godkjenner med ett trykk. Uten appen fortsetter du i
// nettleseren som før. Siden virker både innlogget og ikke innlogget.
import { useEffect, useState } from 'react';
import { Icon } from '../components/Icon';
import { useDocumentTitle } from '../utils/hooks';
import '../styles/linkdevice.css';

/** Android-pakken til Skjold Media for telefon og nettbrett (apps/android/app). */
const ANDROID_PACKAGE = 'no.kristo.skjold.media';
/** Husker «Fortsett i nettleseren» for denne fanen, så siden ikke spør igjen. */
export const HANDOFF_SKIP_KEY = 'skjold.link.web';

export type MobilePlatform = 'ios' | 'android' | null;

/** iPhone, iPad (også iPadOS som later som den er en Mac) eller Android – ellers null. */
export function mobilePlatform(ua: string, maxTouchPoints = 0): MobilePlatform {
  if (/android/i.test(ua)) return 'android';
  if (/iphone|ipad|ipod/i.test(ua)) return 'ios';
  if (/macintosh/i.test(ua) && maxTouchPoints > 1) return 'ios';
  return null;
}

/** Lenken som åpner appen med koden. Android får en intent-lenke som faller tilbake til nettsiden uten appen. */
export function appLink(platform: Exclude<MobilePlatform, null>, code: string, origin: string): string {
  const q = `code=${encodeURIComponent(code)}&server=${encodeURIComponent(origin)}`;
  if (platform === 'ios') return `skjold://link?${q}`;
  const fallback = `${origin}/link?code=${encodeURIComponent(code)}&web=1`;
  return `intent://link?${q}#Intent;scheme=skjold;package=${ANDROID_PACKAGE};S.browser_fallback_url=${encodeURIComponent(fallback)};end`;
}

/** Skal overgangen til appen vises for denne adressen? */
export function wantsHandoff(pathname: string, search: string): { code: string; platform: Exclude<MobilePlatform, null> } | null {
  if (pathname !== '/link' || typeof navigator === 'undefined') return null;
  const params = new URLSearchParams(search);
  const code = (params.get('code') ?? '').trim();
  if (!code || params.get('web') === '1') return null;
  try {
    if (sessionStorage.getItem(HANDOFF_SKIP_KEY) === code) return null;
  } catch {
    /* privat modus */
  }
  const platform = mobilePlatform(navigator.userAgent, navigator.maxTouchPoints ?? 0);
  return platform ? { code, platform } : null;
}

const pretty = (c: string) => (c.length > 3 ? `${c.slice(0, 3)}-${c.slice(3)}` : c).toUpperCase();

export function AppHandoffPage({ code, platform, onContinue }: { code: string; platform: Exclude<MobilePlatform, null>; onContinue: () => void }) {
  useDocumentTitle('Godkjenn i appen');
  const href = appLink(platform, code, window.location.origin);
  const [tried, setTried] = useState(false);

  // Android: intent-lenken åpner appen, eller kommer tilbake hit med &web=1 – trygt å prøve med en gang.
  useEffect(() => {
    if (platform !== 'android') return;
    const t = setTimeout(() => {
      setTried(true);
      window.location.href = href;
    }, 150);
    return () => clearTimeout(t);
  }, [platform, href]);

  const continueInBrowser = () => {
    try {
      sessionStorage.setItem(HANDOFF_SKIP_KEY, code);
    } catch {
      /* privat modus */
    }
    onContinue();
  };

  return (
    <div className="page page--padded-top linkdev">
      <div className="linkdev__card glass-card">
        <div className="linkdev__badge" aria-hidden="true">
          <Icon name="link" size={26} />
        </div>
        <h1 className="linkdev__title">Godkjenn innloggingen</h1>
        <p className="linkdev__lead">
          En enhet vil logge inn med koden <strong className="mono">{pretty(code)}</strong>. Åpne Skjold Media-appen, så
          godkjenner du med kontoen du allerede er logget inn med.
        </p>
        <a className="btn btn--primary btn--block" href={href} onClick={() => setTried(true)} data-nav>
          <Icon name="share" size={18} /> Åpne i Skjold Media-appen
        </a>
        <button className="btn btn--secondary btn--block" onClick={continueInBrowser} data-nav>
          Fortsett i nettleseren
        </button>
        <p className="field__hint linkdev__hint">
          {tried && platform === 'ios'
            ? 'Skjedde ingenting? Da er appen ikke installert på denne enheten. Fortsett i nettleseren og logg inn der.'
            : 'Har du ikke appen? Fortsett i nettleseren og logg inn der.'}
        </p>
      </div>
    </div>
  );
}
