/*
 * «Logg inn med Skjold»: den felles knappen i alle Skjold-appene (docs/logg-inn-med-skjold.md).
 * Den viser Skjold-kontomerket, aldri logoen til appen. Stilen (.skjold-knapp) ligger i src/styles/onboarding.css.
 */
const STAVER = [[0, 58.82], [36.76, 88.24], [73.53, 117.65], [110.29, 88.24], [147.06, 58.82]] as const;

/** Skjold-kontomerket: fem stolper som henger fra en felles topp. Fargen følger teksten (currentColor). */
export function SkjoldAccountMark() {
  return (
    <svg viewBox="0 0 169.12 117.65" aria-hidden="true" focusable="false">
      {STAVER.map(([x, h], i) => <rect key={x} className={i === 2 ? 'skjold-midt' : undefined} x={x} width={22.06} height={h} rx={11.03} fill="currentColor" />)}
    </svg>
  );
}

/**
 * Knappen. Med `href` blir den en lenke (innloggingen går via serveren). `sekundaer`: mørk med gull kant, når en
 * annen knapp er hovedknappen. `laster` bytter merket med en spinner og slår av knappen.
 */
export function SkjoldLoginButton({ href, onClick, laster, deaktivert, sekundaer, tittel = 'Logg inn med Skjold', autoFocus }: {
  href?: string; onClick?: () => void; laster?: boolean; deaktivert?: boolean; sekundaer?: boolean; tittel?: string; autoFocus?: boolean;
}) {
  const cls = 'skjold-knapp' + (sekundaer ? ' skjold-knapp--sekundaer' : '');
  const innhold = (
    <>
      {laster ? <span className="skjold-knapp__spinner" aria-hidden="true" /> : <SkjoldAccountMark />}
      <span>{tittel}</span>
    </>
  );
  if (href && !laster && !deaktivert) return <a className={cls} href={href} autoFocus={autoFocus}>{innhold}</a>;
  return (
    <button type="button" className={cls} onClick={onClick} disabled={laster || deaktivert} aria-busy={laster || undefined} autoFocus={autoFocus}>
      {innhold}
    </button>
  );
}

/** Skillet under knappen, med 16 luft over og under. */
export function SkjoldOrDivider({ tekst = 'eller med brukernavn og passord' }: { tekst?: string }) {
  return <div className="skjold-eller">{tekst}</div>;
}
