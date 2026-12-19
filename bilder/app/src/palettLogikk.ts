// Android leverer Material-fargene som #rrggbb. Behold Skjold-paletten hvis en rolle mangler.
export function systemAksent(primary: unknown, container: unknown, onContainer: unknown) {
  const gyldig = (f: unknown): f is string => typeof f === 'string' && /^#[0-9a-f]{6}$/i.test(f);
  if (!gyldig(primary) || !gyldig(container) || !gyldig(onContainer)) return null;
  return {
    accent: primary, accentSoft: container, accentLight: onContainer, accentDeep: container,
    gold: primary, goldSoft: container,
  };
}
