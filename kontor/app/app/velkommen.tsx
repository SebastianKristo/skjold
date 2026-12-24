import { router } from 'expo-router';
import { FirstRun } from '../FirstRun';

/** Velkomsten før innlogging. Selve skjermene ligger i src/studio/ (etter Skjold-OS/Studio). */
export default function Velkommen() {
  return <FirstRun done={() => router.replace('/')} />;
}
