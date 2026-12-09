// Byggeklossene for oppsett og innlogging: samme mal som de andre Skjold-appene (Skjold Media sin web-versjon,
// media/web/src/components/Onboarding.tsx i skjold-repoet). Stilen ligger i onboarding.css.
import React, { useId, useState } from 'react';
import { AppIcon } from './appicons.jsx';
import './onboarding.css';

// Linjeikoner (24×24) som bare brukes her
const P = {
  person: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5a7.5 7.5 0 0 1 15 0',
  mail: 'M3.5 6.5h17v11h-17zM3.5 7l8.5 6.5L20.5 7',
  lock: 'M6 10.5h12a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-8.5a1 1 0 0 1 1-1zM8 10.5V7.5a4 4 0 0 1 8 0v3',
  eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  eyeOff: 'M3 3l18 18M10.6 5.6A9.6 9.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-3 3.8M6.6 6.6C4 8.3 2.5 12 2.5 12S6 18.5 12 18.5c1.8 0 3.3-.6 4.6-1.4M9.9 9.9a3 3 0 0 0 4.2 4.2',
  server: 'M4 4h16v6H4zM4 14h16v6H4zM7.5 7h.01M7.5 17h.01',
  key: 'M14.5 4a5.5 5.5 0 1 1-4.9 8L3 18.5V21h3v-2h2v-2h2l1.6-1.6A5.5 5.5 0 0 1 14.5 4zM16 8h.01',
  hash: 'M9 3.5 7 20.5M17 3.5l-2 17M4 8.5h16.5M3.5 15.5H20',
  back: 'M15 5l-7 7 7 7',
  info: 'M12 21.5a9.5 9.5 0 1 0 0-19 9.5 9.5 0 0 0 0 19zM12 7.5v6M12 16.5h.01',
  chevronDown: 'M6 9l6 6 6-6',
  gear: 'M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4zM19.4 13.5l1.6 1.2-2 3.4-1.9-.7a7.5 7.5 0 0 1-2 1.2l-.3 2h-4l-.3-2a7.5 7.5 0 0 1-2-1.2l-1.9.7-2-3.4 1.6-1.2a7.6 7.6 0 0 1 0-3l-1.6-1.2 2-3.4 1.9.7a7.5 7.5 0 0 1 2-1.2l.3-2h4l.3 2a7.5 7.5 0 0 1 2 1.2l1.9-.7 2 3.4-1.6 1.2a7.6 7.6 0 0 1 0 3z',
  globe: 'M12 21.5a9.5 9.5 0 1 0 0-19 9.5 9.5 0 0 0 0 19zM2.5 12h19M12 2.5c2.5 2.6 3.8 5.8 3.8 9.5s-1.3 6.9-3.8 9.5c-2.5-2.6-3.8-5.8-3.8-9.5S9.5 5.1 12 2.5z',
};

export const OnbIcon = ({ name, size = 20 }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7}
  strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d={P[name]} /></svg>;

// Skjold-merket: fem staver, den midterste i gull
const BARS = [[0, 58.82, false], [36.76, 88.24, false], [73.53, 117.65, true], [110.29, 88.24, false], [147.06, 58.82, false]];
export const BrandMark = ({ height = 28 }) => <svg width={(height * 169.12) / 117.65} height={height} viewBox="0 0 169.12 117.65" aria-hidden="true" focusable="false">
  {BARS.map(([x, h, gold]) => <rect key={x} x={x} y={0} width={22.06} height={h} rx={11.03} fill={gold ? '#D9A441' : '#F2F2EE'} />)}</svg>;

// Merket + SKJOLD NOTAT, øverst til venstre
export const BrandWordmark = ({ height = 24 }) => <span className="onb-wordmark" aria-label="Skjold Notat" role="img">
  <BrandMark height={height} />
  <span className="onb-wordmark__text" aria-hidden="true" style={{ fontSize: height * 0.78 }}>SKJOLD<span className="onb-wordmark__product">NOTAT</span></span>
</span>;

// Header øverst (tilbakeknapp når det finnes en, og SKJOLD NOTAT), serverbrikken over tittelen.
// Innholdet glir inn (onboarding.css), og glir inn på nytt når skjermen byttes (key i Auth.jsx).
export function OnboardingScaffold({ warm, back, chip, top, children }) {
  return <div className={`onb ${warm ? 'onb--warm' : ''}`}>
    <div className="drag" />
    <div className="onb__bg" aria-hidden="true">
      <div className="onb__glow onb__glow--indigo" />
      <div className="onb__glow onb__glow--gold" />
      {warm && <div className="onb__glow onb__glow--ember" />}
      <div className="onb__fade" />
    </div>
    <main className="onb__inner">
      <header className="onb__top">{top ?? <>{back}<span className="onb__merke"><BrandWordmark height={back ? 20 : 24} /></span></>}</header>
      <div className="onb__bottom">{chip && <div className="onb__chiprad">{chip}</div>}{children}</div>
    </main>
  </div>;
}

export const OnboardingTitle = ({ title, subtitle }) => <div>
  <h1 className="onb__title">{title}</h1>
  {subtitle && <p className="onb__subtitle">{subtitle}</p>}
</div>;

export const FieldBox = ({ error, children }) => <div className={`onb-fieldbox ${error ? 'is-error' : ''}`}>{children}</div>;

// Én rad i en FieldBox: ikon foran, feltet (label er navnet for skjermlesere og plassholderen)
export function FieldRow({ icon, label, trailing, placeholder, ...input }) {
  const id = useId();
  return <label className="onb-field" htmlFor={id}>
    <span className="onb-field__icon"><OnbIcon name={icon} size={20} /></span>
    <input id={id} className="onb-field__input" aria-label={label} placeholder={placeholder ?? label} {...input} />
    {trailing}
  </label>;
}

export function PasswordRow(props) {
  const [show, setShow] = useState(false);
  return <FieldRow {...props} icon="lock" type={show ? 'text' : 'password'} autoCapitalize="off" autoCorrect="off" spellCheck={false}
    trailing={<button type="button" className="onb-field__trailing" onClick={() => setShow(s => !s)} aria-label={show ? 'Skjul passord' : 'Vis passord'}>
      <OnbIcon name={show ? 'eyeOff' : 'eye'} size={21} /></button>} />;
}

export const ErrorRow = ({ message }) => message ? <p className="onb-error" role="alert"><OnbIcon name="info" size={19} /><span>{message}</span></p> : null;

export const StatusRow = ({ text, busy = true }) => <p className="onb-status" role="status">{busy && <span className="onb-spinner" aria-hidden="true" />}{text}</p>;

const Inner = ({ loading, icon, children }) => loading ? <span className="onb-spinner" aria-label="Laster" /> : <>{icon}<span>{children}</span></>;

// gold: Skjold-gull, bare for «Logg inn med Skjold» (hovedvalget når serveren er koblet til Skjold Cloud)
export const PrimaryButton = ({ loading, icon, children, disabled, gold, ...rest }) => <button className={gold ? 'onb-primary onb-primary--gold' : 'onb-primary'} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
  <Inner loading={loading} icon={icon}>{children}</Inner></button>;

export const SecondaryButton = ({ loading, icon, children, disabled, type = 'button', ...rest }) => <button type={type} className="onb-secondary onb-glass" disabled={disabled || loading}
  aria-busy={loading || undefined} {...rest}><Inner loading={loading} icon={icon}>{children}</Inner></button>;

export const BackButton = ({ onClick, label = 'Tilbake' }) => <button type="button" className="onb-back onb-glass" onClick={onClick} aria-label={label} title={label}>
  <OnbIcon name="back" size={22} /></button>;

// Serverbrikken på innloggingen: appikonet og adressen
export const ServerChip = ({ name, address }) => <span className="onb-chip onb-glass" title={address} aria-label={`Server: ${name}`}>
  <span className="onb-appicon" style={{ width: 30, height: 30 }}><AppIcon size={30} /></span>
  <span className="onb-chip__name">{name}</span>
</span>;

export const OrDivider = ({ label = 'eller' }) => <div className="onb-or" aria-hidden="true">{label}</div>;

export const AdvancedToggle = ({ open, onToggle, label = 'Avanserte valg' }) => <button type="button" className="onb-link" aria-expanded={open} onClick={onToggle}>
  <OnbIcon name="gear" size={20} />{label}<span className="onb-link__chev"><OnbIcon name="chevronDown" size={16} /></span></button>;
