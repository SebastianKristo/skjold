// Bare de tre enhetssidene kan åpnes uten Musikk-konto. Nye sider må vurderes separat.
export function lokalEnhetsside(sti: readonly string[], lan: boolean): boolean {
  return lan && sti.length === 3 && sti[0] === '(main)' && sti[1] === '(skjold)' &&
    ['skjold', 'skjold-ny', 'skjold-enhet'].includes(sti[2]);
}
