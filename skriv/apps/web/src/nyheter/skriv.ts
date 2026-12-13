// «Nytt i Skjold Skriv»: nyhetene som vises i et ark etter en oppdatering. Samme web-app på nettet, på Mac og Windows
// (Tauri) og på iPhone, iPad og Android (Capacitor), så lista er felles.
//
// Slik legger du til en nyhet:
// 1. Legg den ØVERST i NYHETER under. id må være unik og aldri endres (den lagres som sett på enheten).
// 2. illustrasjon er navnet på en tegning i tegninger.ts (lag en ny der om du trenger det).
// 3. plattformer: 'web' (nettleseren), 'mac', 'desktop' (Windows), 'ios' (iPhone og iPad), 'android'. Tom = overalt.
// Skriv kort og klart, på bokmål. Bare om ting som finnes.
import './ark.css';
import { visNyhetsark } from './ark';
import { lagNyhetslager, type Nyhet, type Plattform } from './nyheter';
import { TEGNINGER } from './tegninger';
import { detectPlatform } from '../platform';
import { isNativeApp } from '../api';

export const NYHETER: Nyhet[] = [
  {
    id: 'skriv-verktoy',
    tittel: 'Visuelle verktøy som lager LaTeX',
    tekst: 'Lag sannhetstabeller, Karnaugh-diagram, logiske kretser, diagrammer, plott, tabeller, formler, kjemi og enheter uten å skrive koden selv. Du finner dem under «Sett inn», og i kommandopaletten (⌘K eller Ctrl+K). Blokken kan åpnes og endres igjen.',
    illustrasjon: 'verktoy',
  },
  {
    id: 'skriv-bevegelse',
    tittel: 'Mykere bevegelser',
    tekst: 'Knapper gir litt etter når du trykker. Menyer, dialoger og arket nederst glir og toner inn. Arket på mobil kan dras ned for å lukkes. Har du slått på «Reduser bevegelse», blir det bare korte toninger.',
    illustrasjon: 'bevegelse',
  },
  {
    id: 'skriv-gjest',
    tittel: 'Del med gjester på e-post',
    tekst: 'Inviter noen på e-post, også folk uten konto. Gjesten skriver bare navnet sitt og kommer bare til det ene dokumentet. Du kan trekke tilbake invitasjonen når du vil.',
    illustrasjon: 'del-epost',
  },
  {
    id: 'skriv-skjold-login-ios',
    tittel: 'Logg inn med Skjold',
    tekst: 'Appen har fått den samme innloggingen som de andre Skjold-appene, med «Logg inn med Skjold» først. Serveren din blir funnet på kontoen. Egen serveradresse virker som før.',
    illustrasjon: 'skjold-login',
    plattformer: ['ios'],
  },
  {
    id: 'skriv-mac-meny',
    tittel: 'Norsk menylinje',
    tekst: 'Menylinja på Mac er på norsk: Skjold Skriv, Fil, Rediger, Sett inn, Vis, Vindu og Hjelp. Under «Sett inn» ligger alle de visuelle verktøyene.',
    illustrasjon: 'mac-meny',
    plattformer: ['mac'],
  },
];

export const skrivNyheter = lagNyhetslager('skjold-skriv:nyheter-sett', NYHETER);

/** Hvor appen kjører: nettleseren, Mac, Windows, iPhone/iPad eller Android. */
export function skrivPlattform(): Plattform {
  if (isNativeApp()) return (window as any).Capacitor?.getPlatform?.() === 'android' ? 'android' : 'ios';
  const p = detectPlatform();
  return p === 'mac' ? 'mac' : p === 'win' ? 'desktop' : 'web';
}

const vis = (liste: Nyhet[]) => visNyhetsark(liste, { app: 'Skjold Skriv', tegninger: TEGNINGER, påFerdig: (ids) => skrivNyheter.merkSett(ids) });

/** Etter en oppdatering: nyhetene som ikke er sett, én gang. Kalles når editoren er tegnet, aldri under innlogging. */
export function visNyeSkrivNyheter(): void {
  const u = skrivNyheter.usette(skrivPlattform());
  if (u.length) vis(u);
}

/** «Hva er nytt» i profilmenyen: hele lista igjen, også det som er sett. */
export function visAlleSkrivNyheter(): void {
  vis(skrivNyheter.alle(skrivPlattform()));
}
