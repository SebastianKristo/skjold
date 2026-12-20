// Ingen enhetstokener eller kontodata i statusen. Bare for økten som er åpen.
const listeners = new Set<() => void>();
let status = 'Venter på registrering …';
let retry: (() => void) | undefined;
export const pushStatus = {
  les: () => status,
  abonnér(fn: () => void) {
    listeners.add(fn);
    return () => { listeners.delete(fn); };
  },
  vis(melding: string) {
    status = melding;
    listeners.forEach(fn => fn());
  },
  koble(fn?: () => void) {
    retry = fn;
    if (!fn) pushStatus.vis('Venter på registrering …');
  },
  oppdater() { retry?.(); },
};
