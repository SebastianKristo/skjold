// Velkomsten og innloggingen ligger i src/studio/ (bygget etter Skjold-OS/Studio/Velkomst.html og Innlogging.html, med
// egne ord, farger og illustrasjon for Kontor, Dokument, Regneark og Presentasjon).
// Denne fila er bare inngangen de andre filene importerer. `name` og `login` brukes ikke lenger: appen vet selv hvilken
// den er, og de andre innloggingsvalgene er en del av den samme innloggingen.
import { StudioInnlogging } from './src/studio/Innlogging';
import type { DriveStart } from './src/studio/DriveInnlogging';

export function FirstRun({ done, drive }: { name?: string; done: () => void; login?: () => void; drive?: DriveStart }) {
  return <StudioInnlogging done={done} drive={drive} />;
}
