// Byggeklossene for oppsett og innlogging etter Studio i Skjold OS (Innlogging.html og Velkomst.html):
// omslag med notatboka øverst på telefon, scenen «Fra tanke til notat» ved siden av på bred skjerm, «Tilbake» som
// pille, stor tittel, felt med etikett over, serverbrikke med adresse, versjon og «Bytt», og «Logg inn med Skjold»
// først. Stilen ligger i onboarding.css og følger lyst og mørkt tema.
import React, { useContext, useId, useState } from 'react';
import './onboarding.css';
import { DemoMeny } from './DemoMeny';
import { InngangKontekst } from './inngang.js';
import { demo as demoSted } from './innloggingApp.js';
import { iconLayers } from './brand.mjs';

// Linjeikoner (24×24) som bare brukes her
const P = {
  person: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5a7.5 7.5 0 0 1 15 0',
  mail: 'M3.5 6.5h17v11h-17zM3.5 7l8.5 6.5L20.5 7',
  lock: 'M6 10.5h12a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-8.5a1 1 0 0 1 1-1zM8 10.5V7.5a4 4 0 0 1 8 0v3',
  eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  eyeOff: 'M3 3l18 18M10.6 5.6A9.6 9.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-3 3.8M6.6 6.6C4 8.3 2.5 12 2.5 12S6 18.5 12 18.5c1.8 0 3.3-.6 4.6-1.4M9.9 9.9a3 3 0 0 0 4.2 4.2',
  server: 'M4 4h16v6H4zM4 14h16v6H4zM7.5 7h.01M7.5 17h.01',
  home: 'M3.5 11 12 4l8.5 7M6 9.5V20h12V9.5',
  key: 'M14.5 4a5.5 5.5 0 1 1-4.9 8L3 18.5V21h3v-2h2v-2h2l1.6-1.6A5.5 5.5 0 0 1 14.5 4zM16 8h.01',
  hash: 'M9 3.5 7 20.5M17 3.5l-2 17M4 8.5h16.5M3.5 15.5H20',
  back: 'M20 12H4m7-7-7 7 7 7',
  pencil: 'M4 20l1-5L16.5 3.5a2.1 2.1 0 0 1 3 3L8 18zM14.5 5.5l3 3',
  plus: 'M12 5v14M5 12h14',
  info: 'M12 21.5a9.5 9.5 0 1 0 0-19 9.5 9.5 0 0 0 0 19zM12 7.5v6M12 16.5h.01',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  chevronDown: 'M6 9l6 6 6-6',
  gear: 'M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4zM19.4 13.5l1.6 1.2-2 3.4-1.9-.7a7.5 7.5 0 0 1-2 1.2l-.3 2h-4l-.3-2a7.5 7.5 0 0 1-2-1.2l-1.9.7-2-3.4 1.6-1.2a7.6 7.6 0 0 1 0-3l-1.6-1.2 2-3.4 1.9.7a7.5 7.5 0 0 1 2-1.2l.3-2h4l.3 2a7.5 7.5 0 0 1 2 1.2l1.9-.7 2 3.4-1.6 1.2a7.6 7.6 0 0 1 0 3z',
  globe: 'M12 21.5a9.5 9.5 0 1 0 0-19 9.5 9.5 0 0 0 0 19zM2.5 12h19M12 2.5c2.5 2.6 3.8 5.8 3.8 9.5s-1.3 6.9-3.8 9.5c-2.5-2.6-3.8-5.8-3.8-9.5S9.5 5.1 12 2.5z',
};

export const OnbIcon = ({ name, size = 20 }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}
  strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d={P[name]} /></svg>;

// Skjold-merket: fem staver, den midterste i gull (eller i `color` på gull-knappen)
const BARS = [[0, 58.82, false], [36.76, 88.24, false], [73.53, 117.65, true], [110.29, 88.24, false], [147.06, 58.82, false]];
export const BrandMark = ({ height = 28, color = '#F4F2F7', mid = '#D9A441' }) => <svg width={(height * 169.12) / 117.65} height={height} viewBox="0 0 169.12 117.65" aria-hidden="true" focusable="false">
  {BARS.map(([x, h, gold]) => <rect key={x} x={x} y={0} width={22.06} height={h} rx={11.03} fill={gold ? mid : color} />)}</svg>;

// Appmerket til Skjold Notat: de samme sju lagene som i oppstarten (brand.mjs). Fargene settes i onboarding.css.
const MERKE = iconLayers({ ink: 'var(--blekk)', face: 'var(--ark)', mid: 'var(--blekk)' }).join('');
export const AppMerke = () => <svg viewBox="0 0 1024 1024" aria-hidden="true" focusable="false" dangerouslySetInnerHTML={{ __html: MERKE }} />;

// Notatboka fra Studio (setupScene for Notater): arket, spiralen, linjene og blyanten.
const Notatbok = () => <svg className="onb-bok" viewBox="0 0 320 110" aria-hidden="true" focusable="false">
  <g transform="rotate(-8 160 55)">
    <rect x="124" y="12" width="72" height="86" rx="6" fill="#fff" />
    <rect x="134" y="24" width="32" height="6" rx="6" fill="#236054" />
    {[[41, 52], [51, 52], [61, 52], [71, 34]].map(([y, w]) => <rect key={y} className="onb-bok__linje" x="134" y={y} width={w} height="3" rx="2" fill="#d1d5e1" />)}
    {[24, 38, 52, 66, 80].map(y => <rect key={y} x="119" y={y} width="11" height="4" rx="6" fill="#24243a" />)}
  </g>
  <g className="onb-bok__blyant" fill="none" strokeLinecap="round" strokeLinejoin="round">
    <path d="M178 80l30-53" stroke="#ffdb79" strokeWidth="10" />
    <path d="M178 80l-3 5" stroke="#24243a" strokeWidth="3" />
  </g>
</svg>;

// Hele skjermen: omslaget (telefon) eller scenen (bred skjerm), appmerket, menyen og innholdet.
// Lyst eller mørkt følger systemet (og appens egen innstilling under Utseende). Innloggingen har ingen egen temabryter.
// Bakgrunnen går ut under statusfelt og hjemindikator. Skjermen ruller selv, så ingenting havner bak tastaturet.
// På telefon legges omslaget bort mens du skriver, og feltet du skriver i rulles til midten (FieldRow).
// Innholdet glir inn på nytt når skjermen byttes (key i Auth.jsx). Serverbrikken legges under tittelen (OnboardingTitle).
export function OnboardingScaffold({ back, children }) {
  const [skriver, settSkriver] = useState(false);
  // «Prøv demo» står i menyen bare på bred nettskjerm og Mac. iPhone og iPad har den på første skjerm, Android ikke.
  const { harVelkomst } = useContext(InngangKontekst);
  return <div className={'onb' + (skriver ? ' onb--skriver' : '')}
    onFocus={e => { if (e.target.matches?.('input')) settSkriver(true); }}
    onBlur={e => { if (!e.relatedTarget?.matches?.('input')) settSkriver(false); }}>
    <div className="drag" />
    <div className="onb__ark">
      <section className="onb__scene" aria-hidden="true">
        <p className="onb__slagord">
          <span>Fra<i className="onb__bred"><OnbIcon name="pencil" /></i></span>
          <span><i className="onb__pluss"><OnbIcon name="plus" /></i>tanke</span>
          <span>til notat</span>
        </p>
        <div className="onb__kunst"><Notatbok /></div>
      </section>
      <div className="onb__tilgang">
        <div className="onb__omslag" aria-hidden="true"><Notatbok /></div>
        <div className="onb__merke"><AppMerke />Notater</div>
        <div className="onb__verktoy">
          <DemoMeny demo={!harVelkomst && demoSted() === 'som-før'} />
        </div>
        <main className="onb__inner">
          <div className="onb__bottom">{back}{children}</div>
        </main>
      </div>
    </div>
  </div>;
}

export const OnboardingTitle = ({ title, subtitle, chip }) => <div>
  <h1 className="onb__title">{title}</h1>
  {subtitle && <p className="onb__subtitle">{subtitle}</p>}
  {chip && <div className="onb__chiprad">{chip}</div>}
</div>;

// Liten etikett over et felt, f.eks. «LOKAL ADRESSE (HJEMME)»
export const FieldLabel = ({ children }) => <div className="onb-label">{children}</div>;

export const FieldBox = ({ error, children }) => <div className={`onb-fieldbox ${error ? 'is-error' : ''}`}>{children}</div>;

// Feltet du skriver i rulles til midten når tastaturet har kommet opp.
const visFelt = e => { const el = e.target; setTimeout(() => el.scrollIntoView?.({ block: 'center', behavior: 'smooth' }), 320); };

// Ett felt: etiketten står over feltet, som i Studio. `icon` tas imot som før, men tegnes ikke lenger.
export function FieldRow({ icon, label, trailing, prefiks, placeholder, onFocus, ...input }) {
  const id = useId();
  return <div className="onb-field">
    <label className="onb-field__navn" htmlFor={id}>{label}</label>
    <div className="onb-field__rad">
      {prefiks && <span className="onb-field__prefiks" aria-hidden="true">{prefiks}</span>}
      <input id={id} className="onb-field__input" placeholder={placeholder} onFocus={e => { visFelt(e); onFocus?.(e); }} {...input} />
      {trailing}
    </div>
  </div>;
}

export function PasswordRow(props) {
  const [show, setShow] = useState(false);
  return <FieldRow {...props} icon="lock" type={show ? 'text' : 'password'} autoCapitalize="off" autoCorrect="off" spellCheck={false}
    trailing={<button type="button" className="onb-field__trailing" onClick={() => setShow(s => !s)} aria-label={show ? 'Skjul passord' : 'Vis passord'}>
      <OnbIcon name={show ? 'eyeOff' : 'eye'} size={20} /></button>} />;
}

export const ErrorRow = ({ message }) => message ? <p className="onb-error" role="alert"><OnbIcon name="info" size={18} /><span>{message}</span></p> : null;

export const StatusRow = ({ text, busy = true }) => <p className="onb-status" role="status">{busy && <span className="onb-spinner" aria-hidden="true" />}{text}</p>;

const Inner = ({ loading, icon, children }) => loading ? <span className="onb-spinner" aria-label="Laster" /> : <>{icon}<span>{children}</span></>;

export const PrimaryButton = ({ loading, icon, children, disabled, ...rest }) => <button className="onb-primary" disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
  <Inner loading={loading} icon={icon}>{children}</Inner></button>;

export const SecondaryButton = ({ loading, icon, children, disabled, type = 'button', ...rest }) => <button type={type} className="onb-secondary" disabled={disabled || loading}
  aria-busy={loading || undefined} {...rest}><Inner loading={loading} icon={icon}>{children}</Inner></button>;

// «Logg inn med Skjold»: den felles knappen i alle Skjold-appene (docs/logg-inn-med-skjold.md), med Skjold-kontomerket.
// Stilen (.skjold-knapp) står i onboarding.css. `sekundaer`: mørk med gull kant, når en annen knapp er hovedknappen.
const STAVER = [[0, 58.82], [36.76, 88.24], [73.53, 117.65], [110.29, 88.24], [147.06, 58.82]];
// Et valg i en liste, som i «Velg innlogging» i Studio: alle valgene er like store.
export const ChoiceButton = ({ loading, children, disabled, ...rest }) => <button type="button" className="onb-secondary onb-valg" disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
  <Inner loading={loading}>{children}</Inner></button>;

export const SkjoldKontoMerke = () => <svg viewBox="0 0 169.12 117.65" aria-hidden="true" focusable="false">
  {STAVER.map(([x, h], i) => <rect key={x} className={i === 2 ? 'skjold-midt' : undefined} x={x} width={22.06} height={h} rx={11.03} fill="currentColor" />)}</svg>;
export const SkjoldButton = ({ loading, children = 'Logg inn med Skjold', disabled, sekundaer, ...rest }) => <button type="button"
  className={'skjold-knapp' + (sekundaer ? ' skjold-knapp--sekundaer' : '')} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
  {loading ? <span className="skjold-knapp__spinner" aria-hidden="true" /> : <SkjoldKontoMerke />}<span>{children}</span></button>;
/** Skillet under «Logg inn med Skjold», med 16 luft over og under. */
export const SkjoldEller = ({ label = 'eller med brukernavn og passord' }) => <div className="skjold-eller">{label}</div>;

export const BackButton = ({ onClick, label = 'Tilbake' }) => <button type="button" className="onb-back" onClick={onClick}>
  <OnbIcon name="back" size={20} />{label}</button>;

// Serverbrikken: grønn prikk, adressen, versjonen og «Bytt»
export const ServerChip = ({ address, version, onChange }) => {
  const kort = (address || '').replace(/^https?:\/\//, '').replace(/\/$/, '');
  const Tag = onChange ? 'button' : 'span';
  return <Tag type={onChange ? 'button' : undefined} className="onb-chip" title={address} onClick={onChange} aria-label={`Server ${kort}${onChange ? '. Bytt server' : ''}`}>
    <span className="onb-chip__dot" aria-hidden="true" />
    <span className="onb-chip__name">{kort}</span>
    {version && <span className="onb-chip__ver">v{version}</span>}
    {onChange && <span className="onb-chip__bytt">Bytt</span>}
  </Tag>;
};

// Det automatiske søket på hjemmenettet, med serverne som ble funnet
export const ScanBox = ({ scanning, found, selected, onSelect }) => <div className="onb-scan">
  <div className="onb-scan__status">
    {scanning ? <span className="onb-spinner onb-spinner--small" aria-hidden="true" /> : <span className={found.length ? 'onb-scan__ok' : ''}><OnbIcon name={found.length ? 'check' : 'home'} size={16} /></span>}
    <span role="status">{scanning ? 'Søker i hjemmet ditt …' : found.length ? `Fant ${found.length === 1 ? 'serveren' : `${found.length} servere`} på hjemmenettet` : 'Fant ingen server på hjemmenettet'}</span>
  </div>
  {found.map(f => <button type="button" key={f.url} className={`onb-scan__item ${selected === f.url ? 'is-on' : ''}`} role="radio" aria-checked={selected === f.url} onClick={() => onSelect(f.url)}>
    <BrandMark height={11} color="currentColor" /><span className="onb-scan__url">{f.url.replace(/^https?:\/\//, '')}</span>
    {selected === f.url && <span className="onb-scan__ok"><OnbIcon name="check" size={16} /></span>}
  </button>)}
</div>;

export const OrDivider = ({ label = 'eller' }) => <div className="onb-or" aria-hidden="true">{label}</div>;

export const AdvancedToggle = ({ open, onToggle, label = 'Avanserte valg' }) => <button type="button" className="onb-link" aria-expanded={open} onClick={onToggle}>
  <OnbIcon name="gear" size={18} />{label}<span className="onb-link__chev"><OnbIcon name="chevronDown" size={15} /></span></button>;
