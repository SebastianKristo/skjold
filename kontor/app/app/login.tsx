import { router, useLocalSearchParams } from 'expo-router';
import { FirstRun } from '../FirstRun';

/**
 * Innloggingen med adressen til Skjold Drive: «Logg inn med Skjold» eller brukernavn og passord. Appen bruker
 * Drive-kontoen; Kontor (motoren) må være satt opp i Drive.
 * `server`: fra en lenke fra Skjold Drive (app/fil.tsx), så du logger inn på serveren filen ligger på.
 * Selve skjermene ligger i src/studio/ (etter Skjold-OS/Studio).
 */
export default function Login() {
  const p = useLocalSearchParams<{ skjold?: string; metode?: string; server?: string }>();
  return <FirstRun done={() => router.replace('/')} drive={{ server: p.server ? String(p.server) : undefined, skjold: p.skjold === '1', metode: p.metode ? String(p.metode) : undefined }} />;
}
