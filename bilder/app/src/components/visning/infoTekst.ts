// Tekstene i infopanelet på brede skjermer: tidssone, eksponering, megapiksler og hvor bildet kom fra.
// Ren logikk, så den kan testes (npm test).

/** «1/250 s», «2 s». Lukkertiden kommer som brøk («1/250»), desimal («0.004») eller sekunder. */
export function lukkerTekst(v?: string | null): string | null {
  if (!v) return null;
  const n = Number(v);
  if (Number.isFinite(n) && n > 0 && n < 1) return `1/${Math.round(1 / n)} s`;
  return /s$/.test(v) ? v : `${v} s`;
}

/** Blender, lukker, brennvidde og ISO: «ƒ/1,8 · 1/250 s · 26 mm · ISO 100». */
export function eksponering(e: { aperture?: number | null; shutter?: string | null; focalLength?: number | null; iso?: number | null }, skille = '  ·  '): string {
  return [
    e.aperture ? `ƒ/${String(e.aperture).replace('.', ',')}` : null,
    lukkerTekst(e.shutter),
    e.focalLength ? `${Math.round(e.focalLength)} mm` : null,
    e.iso ? `ISO ${e.iso}` : null,
  ].filter(Boolean).join(skille);
}

/** «12 MP» (eller «0,8 MP» for små bilder). Null uten størrelse. */
export function megapiksler(w?: number | null, h?: number | null): string | null {
  if (!w || !h) return null;
  const mp = (w * h) / 1e6;
  if (mp < 1) return `${mp.toFixed(1).replace('.', ',')} MP`;
  return `${Math.round(mp)} MP`;
}

/** Oppløsning, megapiksler og HDR: «4032 × 3024  ·  12 MP  ·  HDR». */
export function filLinje(w?: number | null, h?: number | null, hdr?: boolean): string | null {
  return [w && h ? `${w} × ${h}` : null, megapiksler(w, h), hdr ? 'HDR' : null].filter(Boolean).join('  ·  ') || null;
}

/**
 * Tidssonen som forskyvning og navn: «GMT+01:00 · Europe/Oslo». Uten sone (eller med en sone vi ikke kjenner)
 * gis bare navnet tilbake, eller null.
 */
export function tidssone(iso: string, sone?: string | null): string | null {
  if (!sone) return null;
  try {
    const d = new Date(iso);
    const deler = new Intl.DateTimeFormat('en-US', { timeZone: sone, timeZoneName: 'longOffset' }).formatToParts(Number.isNaN(d.getTime()) ? new Date() : d);
    const off = deler.find((p) => p.type === 'timeZoneName')?.value;
    if (!off) return sone;
    // «GMT» alene betyr +00:00.
    const tekst = off === 'GMT' ? 'GMT+00:00' : off;
    return tekst === sone ? sone : `${tekst}  ·  ${sone}`;
  } catch {
    return sone;
  }
}

/**
 * Hvor bildet kom fra. `source` er «upload», «library» (en mappe på serveren) eller «immich»;
 * `deviceId` er det appen sendte ved opplasting (f.eks. «ios-…», «skjold-bilder-web»).
 */
export function opplastetFra(source?: string | null, deviceId?: string | null): string {
  if (source === 'library') return 'Fra en mappe på serveren';
  if (source === 'immich') return 'Hentet fra Immich';
  const d = (deviceId ?? '').toLowerCase().replace(/^skjold-bilder-/, '');
  if (d.startsWith('ios')) return 'Lastet opp fra iPhone eller iPad';
  if (d.startsWith('android')) return 'Lastet opp fra Android';
  if (d.startsWith('macos')) return 'Lastet opp fra Mac';
  if (d.startsWith('windows')) return 'Lastet opp fra Windows';
  if (d.startsWith('web')) return 'Lastet opp fra nettleseren';
  return 'Lastet opp';
}
