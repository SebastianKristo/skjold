import { useCallback, useEffect, useRef, useState } from 'react';
import { PixelRatio, Platform, View } from 'react-native';
import type Svg from 'react-native-svg';
import { api } from '../../api';
import { INGEN_RETTING, exifRetting, rettStorrelse, svgTekst, utdata, type Redigering, type Retting } from '../../redigering/justering';
import { bildeStorrelse, lokalKilde, somDataUrl } from '../../redigering/kilde';
import type { Asset, AssetDetail } from '../../types';
import { Forhandsvisning } from './Forhandsvisning';

// Lagring av et redigert bilde. Serveren har ingen versjoner av et bilde, så det redigerte lastes opp som et nytt
// bilde med samme dato (og sted, beskrivelse og favoritt). «Erstatt» legger det nye i de samme albumene og flytter
// originalen til papirkurven (der den ligger i 30 dager).
//
// Tegningen: på web tegner nettleseren SVG-en fra svgTekst() til en canvas (JPEG). På telefon tegnes den samme
// SVG-en med react-native-svg i en usynlig flate (EksportVert), og toDataURL gir en PNG.

type Jobb = { href: string; w: number; h: number; retting: Retting; redigering: Redigering; ut: { w: number; h: number }; ok: (b64: string) => void; feil: (e: Error) => void };

let leggTil: ((j: Jobb) => void) | null = null;

/** Usynlig flate som tegner bildet i full størrelse på telefon. Ligger i visningen. */
export function EksportVert() {
  const [jobb, setJobb] = useState<Jobb | null>(null);
  const ref = useRef<Svg>(null);
  const tatt = useRef(false);

  useEffect(() => {
    leggTil = (j) => { tatt.current = false; setJobb(j); };
    return () => { leggTil = null; };
  }, []);

  const ta = useCallback(() => {
    if (!jobb || tatt.current) return;
    tatt.current = true;
    // Litt tid til å tegne ferdig etter at bildet er lastet.
    setTimeout(() => {
      // iOS tegner i punkter (ganger skjermens skala), Android i piksler.
      const skala = Platform.OS === 'ios' ? PixelRatio.get() : 1;
      const svg = ref.current as unknown as { toDataURL?: (cb: (b64: string) => void, o?: { width: number; height: number }) => void } | null;
      if (!svg?.toDataURL) { jobb.feil(new Error('Kunne ikke tegne bildet.')); setJobb(null); return; }
      svg.toDataURL((b64) => {
        if (b64) jobb.ok(b64);
        else jobb.feil(new Error('Kunne ikke tegne bildet.'));
        setJobb(null);
      }, { width: Math.max(1, Math.round(jobb.ut.w / skala)), height: Math.max(1, Math.round(jobb.ut.h / skala)) });
    }, 150);
  }, [jobb]);

  // Kommer ikke onLoad (noen versjoner sender den ikke for lokale filer), tegn likevel etter en liten stund.
  useEffect(() => {
    if (!jobb) return;
    const t = setTimeout(ta, 2500);
    return () => clearTimeout(t);
  }, [jobb, ta]);

  if (!jobb || Platform.OS === 'web') return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width: 4, height: 4, opacity: 0, overflow: 'hidden' }}>
      <Forhandsvisning ref={ref} href={jobb.href} w={jobb.w} h={jobb.h} retting={jobb.retting} redigering={jobb.redigering} bredde={4} hoyde={4} onLoad={ta} />
    </View>
  );
}

function lastBildeWeb(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new window.Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Nettleseren kan ikke vise denne filen.'));
    img.src = src;
  });
}

type Fil = Blob | { uri: string; name: string; type: string };

/** Tegn det redigerte bildet til en fil. */
export async function gjengi(id: string, r: Redigering, navn: string, orientering?: number | null): Promise<{ fil: Fil; navn: string }> {
  if (Platform.OS === 'web') {
    // Originalen hvis nettleseren kan lese den (HEIC kan den ofte ikke), ellers forhåndsvisningen.
    let href: string;
    let img: HTMLImageElement;
    try {
      href = await somDataUrl(api.fileUrl(id, 'original'));
      img = await lastBildeWeb(href);
    } catch {
      href = await somDataUrl(api.fileUrl(id, 'preview'));
      img = await lastBildeWeb(href);
    }
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    const ut = utdata(w, h, r.geometri);
    const url = URL.createObjectURL(new Blob([svgTekst(href, w, h, r, ut)], { type: 'image/svg+xml' }));
    try {
      const tegnet = await lastBildeWeb(url);
      const c = document.createElement('canvas');
      c.width = ut.w;
      c.height = ut.h;
      const ctx = c.getContext('2d');
      if (!ctx) throw new Error('Nettleseren kan ikke tegne bildet.');
      ctx.drawImage(tegnet, 0, 0, ut.w, ut.h);
      const blob = await new Promise<Blob | null>((res) => c.toBlob(res, 'image/jpeg', 0.92));
      if (!blob) throw new Error('Nettleseren kan ikke lagre bildet.');
      return { fil: blob, navn: `${navn}.jpg` };
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  // Forhåndsvisningen står alltid rett. Den brukes til å se hvilken vei originalen skal stå.
  const fvHref = await lokalKilde(id, 'preview');
  const fv = await bildeStorrelse(fvHref);
  let href = fvHref;
  let dim = fv;
  let retting: Retting = INGEN_RETTING;
  try {
    href = await lokalKilde(id, 'original');
    dim = rettStorrelse(await bildeStorrelse(href), fv);
    retting = exifRetting(orientering);
  } catch {
    href = fvHref;
    dim = fv;
  }
  const ut = utdata(dim.w, dim.h, r.geometri);
  if (!leggTil) throw new Error('Kan ikke lagre her.');
  const add = leggTil;
  const b64 = await new Promise<string>((ok, feil) => add({ href, w: dim.w, h: dim.h, retting, redigering: r, ut, ok, feil }));
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const FS = require('expo-file-system/legacy') as typeof import('expo-file-system/legacy');
  const sti = `${FS.cacheDirectory}${navn}-${Date.now()}.png`;
  // iOS deler base64 i linjer: fjern linjeskiftene.
  await FS.writeAsStringAsync(sti, b64.replace(/\s/g, ''), { encoding: FS.EncodingType.Base64 });
  return { fil: { uri: sti, name: `${navn}.png`, type: 'image/png' }, navn: `${navn}.png` };
}

/** Navnet på den nye filen: «IMG_1234-redigert». */
export function nyttNavn(asset: Asset, tillegg: string) {
  const base = (asset.fileName ?? 'bilde').replace(/\.[^.]+$/, '');
  return `${base}-${tillegg}`;
}

/** Lagre det redigerte (eller en kopi). Gir id-en til det nye bildet. */
export async function lagreRedigert(asset: Asset, detail: AssetDetail | null, r: Redigering, modus: 'kopi' | 'erstatt' | 'duplikat'): Promise<string> {
  // Orienteringen til originalen står i detaljene. Hent dem hvis visningen ikke har dem ennå.
  const d = detail ?? (Platform.OS === 'web' ? null : await api.asset(asset.id).catch(() => null));
  const { fil, navn } = await gjengi(asset.id, r, nyttNavn(asset, modus === 'duplikat' ? 'kopi' : 'redigert'), d?.exif?.orientation);
  const { id } = await api.lastOpp(fil, navn, asset.takenAt);
  const patch: Parameters<typeof api.updateAsset>[1] = {};
  if (asset.lat != null && asset.lon != null) { patch.lat = asset.lat; patch.lon = asset.lon; }
  if (detail?.description) patch.description = detail.description;
  if (detail?.isFavorite ?? asset.isFavorite) patch.is_favorite = true;
  if (Object.keys(patch).length) await api.updateAsset(id, patch).catch(() => undefined);
  if (modus === 'erstatt') {
    for (const a of detail?.albums ?? []) await api.addToAlbum(a.id, [id]).catch(() => undefined);
    await api.trashAssets([asset.id]);
  }
  api.changed();
  return id;
}
