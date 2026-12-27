import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import type { Map as Globe } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { verdensrom } from './Verdensrom.web';
import { api } from '../api';
import { plural } from '../format';
import { bildesteder, kartbilde, klodeZoom, kartreise, kartpanel, type Kartpanel } from '../kartSteder';
import { setViewerList } from '../store';
import { colors } from '../theme';
import type { Marker, Asset } from '../types';
import type { KartValg } from './KartUtforsker';
import { PhotoMap } from './PhotoMap';
import { KartpanelWeb } from './Kartpanel.web';
import { IconButton, T } from './ui';
import { Pressable } from './Trykk';

function vis(a: Asset, bilder: Marker[]) {
  setViewerList(bilder.map(kartbilde));
  router.push(('/bilde/' + encodeURIComponent(a.id)) as never);
}

function startZoom(el: HTMLElement, lat: number) {
  return klodeZoom(el.clientWidth, el.clientHeight, lat);
}

export function KartUtforsker({ markers }: KartValg) {
  const element = useRef<HTMLDivElement>(null);
  const kart = useRef<Globe | null>(null);
  const [roterer, roter] = useState(false);
  const [oversikt, settOversikt] = useState(false);
  const [flatt, settFlatt] = useState(false);
  const [bredde, settBredde] = useState(0);
  const [synlige, settSynlige] = useState<Marker[]>([]);
  const [gruppe, velg] = useState<Marker[]>();
  const [panelvalg, settPanel] = useState<Kartpanel>('venter');
  const smal = bredde < 680;
  const visPanel = panelvalg === 'manuelt' || (panelvalg === 'automatisk' && !smal && !flatt);
  const bilder = gruppe ?? (flatt ? markers : synlige);
  // Bildene kan endre seg mens kartet er åpent (sikkerhetskopi, favoritt, sletting). Da tegnes bildestedene på nytt,
  // men kloden og utsnittet blir stående.
  const alleBilder = useRef(markers);
  // Stedet med flest bilder i utsnittet. Knappen for å zoome inn går dit når hele kloden vises.
  const flest = useRef<Marker | undefined>(undefined);
  const oppdater = useRef<(() => void) | undefined>(undefined);
  const start = markers[0];
  const lat = Math.max(-42, Math.min(42, start?.lat ?? 38));
  const lon = (start?.lon ?? 10) - 16;
  useEffect(() => {
    const map = kart.current;
    if (!map || !roterer || flatt) return;
    let ramme = 0;
    const snurr = () => {
      const midt = map.getCenter();
      map.easeTo({ center: [midt.lng + 9, midt.lat], duration: 1800, easing: x => x, essential: true });
    };
    const fortsett = () => { cancelAnimationFrame(ramme); ramme = requestAnimationFrame(snurr); };
    const stopp = () => roter(false);
    const el = map.getContainer();
    el.addEventListener('pointerdown', stopp);
    el.addEventListener('wheel', stopp);
    document.addEventListener('visibilitychange', stopp);
    map.on('moveend', fortsett);
    snurr();
    return () => {
      map.off('moveend', fortsett);
      cancelAnimationFrame(ramme);
      el.removeEventListener('pointerdown', stopp);
      el.removeEventListener('wheel', stopp);
      document.removeEventListener('visibilitychange', stopp);
      if (kart.current === map && !map.isZooming()) map.stop();
    };
  }, [roterer, flatt]);
  useEffect(() => {
    alleBilder.current = markers;
    velg(forrige => {
      if (!forrige) return forrige;
      const finnes = new Map(markers.map(m => [m.id, m]));
      const igjen = forrige.flatMap(m => finnes.get(m.id) ?? []);
      return igjen.length ? igjen : undefined;
    });
    oppdater.current?.();
  }, [markers]);
  const aapne = (utvalg: Marker[], alle: Marker[]) => {
    if (utvalg.length === 1) vis(kartbilde(utvalg[0]), alle);
    else { velg(utvalg); settPanel('manuelt'); }
  };

  useEffect(() => {
    const el = element.current;
    if (!el || flatt) return;
    let avsluttet = false;
    let rydd: (() => void) | undefined;
    // Bare offentlige rutenumre sendes til karttjenestene. Alle
    // bildekoordinater, grupper og miniatyrer håndteres lokalt i appen.
    import('maplibre-gl').then(lib => {
      if (avsluttet) return;
      const map = new lib.Map({
        container: el, center: [lon, lat],
        zoom: startZoom(el, lat), minZoom: -2, maxZoom: 18, maxPitch: 0,
        dragRotate: false, attributionControl: false,
        style: {
          version: 8,
          projection: { type: ['interpolate', ['cubic-bezier', 0.33, 0, 0.67, 1], ['zoom'],
            9, 'vertical-perspective', 12, 'mercator'] },
          sky: { 'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 5, 0] },
          sources: {
            jord: { type: 'raster', tileSize: 256, maxzoom: 6, attribution: 'NASA GIBS · Blue Marble',
              tiles: ['https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_ShadedRelief_Bathymetry/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg'] },
            gate: { type: 'raster', tileSize: 256, minzoom: 5, maxzoom: 19,
              attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>',
              tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'] },
          },
          layers: [
            { id: 'hav', type: 'background', paint: { 'background-color': '#163454' } },
            { id: 'jord', type: 'raster', source: 'jord', maxzoom: 9,
              paint: { 'raster-brightness-max': 0.87, 'raster-saturation': 0.1 } },
            { id: 'gate', type: 'raster', source: 'gate', minzoom: 4,
              // Mørk bare gatekartet før lagene blandes. Da følger begge
              // samme kamera, også når brukeren snur midt i overgangen.
              paint: { 'raster-opacity': ['interpolate', ['cubic-bezier', 0.33, 0, 0.67, 1], ['zoom'], 4, 0, 7, 1],
                'raster-saturation': -0.45, 'raster-hue-rotate': 180,
                'raster-brightness-min': 0.96, 'raster-brightness-max': 0.18 } },
          ],
        },
      });
      map.scrollZoom.setZoomRate(1 / 165);
      map.scrollZoom.setWheelZoomRate(1 / 530);
      kart.current = map;
      rydd = () => { map.remove(); kart.current = null; };
      map.addControl(new lib.AttributionControl({ compact: true }), 'bottom-left');
      const fjernLys = verdensrom(map, lib);
      const pins = new Map<string, InstanceType<typeof lib.Marker>>();
      let kilde: Marker[] | undefined;
      let punkter = new Map<Marker, InstanceType<typeof lib.LngLat>>();
      function tegn() {
        const markers = alleBilder.current;
        if (markers !== kilde) {
          kilde = markers;
          punkter = new Map(markers.map(m => [m, new lib.LngLat(m.lon, m.lat)]));
          // Et bilde kan ha fått nytt sted.
          for (const pin of pins.values()) pin.remove();
          pins.clear();
        }
        const w = el!.clientWidth, h = el!.clientHeight;
        const { steder, synlige } = bildesteder(markers, m => {
          const pos = punkter.get(m)!;
          if (map.transform.isLocationOccluded(pos)) return null;
          const p = map.project(pos);
          return p.x >= 0 && p.x <= w && p.y >= 0 && p.y <= h ? p : null;
        }, 78);
        flest.current = steder.reduce<(typeof steder)[number] | undefined>((a, b) => (!a || b.bilder.length > a.bilder.length ? b : a), undefined)?.forside;
        settSynlige(synlige);
        const zoom = map.getZoom(), breddegrad = map.getCenter().lat;
        settPanel(forrige => kartpanel(forrige, zoom, breddegrad, synlige.length));
        settOversikt(map.getZoom() <= startZoom(el!, map.getCenter().lat) + 1);
        const aktive = new Set(steder.map(s => s.forside.id));
        for (const [id, pin] of pins) {
          if (!aktive.has(id)) { pin.remove(); pins.delete(id); }
        }
        for (const { forside: m, bilder } of steder) {
          let pin = pins.get(m.id);
          if (!pin) {
            const knapp = document.createElement('button');
            knapp.className = 'bilder-sted';
            const img = document.createElement('img');
            img.alt = '';
            img.src = api.fileUrl(m.id, 'thumb');
            img.draggable = false;
            knapp.append(img, document.createElement('span'));
            pin = new lib.Marker({ element: knapp, opacityWhenCovered: '0' }).setLngLat(punkter.get(m)!).addTo(map);
            pins.set(m.id, pin);
          }
          const knapp = pin.getElement();
          knapp.lastElementChild!.textContent = bilder.length > 1 ? String(bilder.length) : '';
          knapp.title = plural(bilder.length, 'bilde', 'bilder') + ' her';
          knapp.setAttribute('aria-label', knapp.title);
          knapp.onclick = e => {
            e.stopPropagation();
            if (bilder.length > 1 && map.getZoom() < 16 && bilder.some(b => b.lon !== m.lon || b.lat !== m.lat)) {
              const zoom = Math.min(16, map.getZoom() + 3);
              map.easeTo({ center: [m.lon, m.lat], zoom, ...kartreise(map.getZoom(), zoom) });
            } else aapne(bilder, synlige);
          };
        }
      }
      oppdater.current = tegn;
      map.on('load', tegn);
      map.on('movestart', e => { if (!('panelEndret' in e)) velg(undefined); });
      map.on('moveend', tegn);
      // Én rute som mangler er bare et hull. Bruk det flate kartet når jordkloden ikke kan hentes i det hele tatt.
      let harJord = false, feil = 0;
      map.on('sourcedata', e => { if (e.sourceId === 'jord' && e.tile) harJord = true; });
      map.on('error', e => { if ('sourceId' in e && e.sourceId === 'jord' && !harJord && ++feil >= 3) settFlatt(true); });
      const observer = new ResizeObserver(() => map.resize({ panelEndret: true }));
      observer.observe(el);
      rydd = () => { observer.disconnect(); oppdater.current = undefined; fjernLys(); map.remove(); kart.current = null; };
    }).catch(() => { if (!avsluttet) settFlatt(true); });
    return () => { avsluttet = true; rydd?.(); };
    // Startstedet leses bare når kloden bygges.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flatt]);

  function zoomSteg(steg: number) {
    roter(false);
    const map = kart.current;
    if (!map) return;
    const fra = map.getZoom();
    const mot = steg > 0 && oversikt ? flest.current : undefined;
    map.easeTo({ zoom: fra + steg, ...(mot ? { center: [mot.lon, mot.lat] as [number, number] } : {}), ...kartreise(fra, fra + steg) });
  }

  const panel = smal ? bredde : Math.min(396, Math.max(302, Math.round(bredde * 0.36)));
  return <View style={{ flex: 1, flexDirection: smal ? 'column' : 'row', backgroundColor: colors.bgDeep }}
    onLayout={e => settBredde(e.nativeEvent.layout.width)}>
    <View style={{ flex: 1, overflow: 'hidden' }}>
      {flatt ? <PhotoMap markers={markers} onSelect={c => {
        const ids = new Set(c.ids);
        aapne(markers.filter(m => ids.has(m.id)), markers);
      }} /> : <>
        <style>{`
          .bilder-klode{position:absolute;inset:0;background:radial-gradient(ellipse at 78% 28%,#142235 0%,#050c16 49%,#01040a 100%)}
          .bilder-sted{width:58px;height:58px;border:2.5px solid white;border-radius:16px;background:${colors.card};padding:0;cursor:pointer;box-shadow:0 4px 14px #0008}
          .bilder-sted img{width:100%;height:100%;display:block;object-fit:cover;border-radius:13px}
          .bilder-sted:hover,.bilder-sted:focus-visible{outline:3px solid ${colors.accentLight};outline-offset:2px;z-index:2}
          .bilder-sted span:not(:empty){position:absolute;right:-10px;top:-10px;min-width:24px;padding:0 6px;border-radius:20px;background:white;color:#131314;font:700 12px/24px system-ui;box-sizing:border-box}
        `}</style>
        <div ref={element} className="bilder-klode" />
        {oversikt && <IconButton icon={roterer ? 'pause' : 'play'} label={roterer ? 'Stopp rotasjon' : 'Roter kloden'}
          onPress={() => roter(!roterer)} style={{ position: 'absolute', bottom: 22, right: 70, backgroundColor: colors.card, borderRadius: 24 }} />}
        <View style={{ position: 'absolute', right: 14, bottom: 22, backgroundColor: colors.card, borderRadius: 24 }}>
          <IconButton icon="globe" label="Tilbake til kloden" onPress={() => {
            roter(false);
            const map = kart.current;
            if (!map) return;
            const zoom = startZoom(map.getContainer(), lat);
            map.flyTo({ center: [lon, lat], zoom, ...kartreise(map.getZoom(), zoom) }); }} />
          <IconButton icon="plus" label="Zoom inn" onPress={() => zoomSteg(1)} />
          <IconButton icon="minus" label="Zoom ut" onPress={() => zoomSteg(-1)} />
        </View>
      </>}
      {!visPanel && <Pressable accessibilityRole="button" onPress={() => { roter(false); settPanel('manuelt'); }}
        style={{ position: 'absolute', top: 16, right: 16, padding: 15, borderRadius: 25, backgroundColor: colors.card }}>
        <T weight="semibold" color={colors.text}>{!markers.length ? 'Ingen bilder med sted' :
          flatt ? 'Alle bildesteder' : plural(synlige.length, 'bilde', 'bilder') + ' i området'}</T>
      </Pressable>}
    </View>
    {visPanel && <View style={{ width: panel, height: smal ? '42%' : '100%' }}>
      <KartpanelWeb key={gruppe?.[0]?.id ?? 'omraade'} bilder={bilder} bredde={panel} gruppe={!!gruppe}
        vis={vis} lukk={() => { settPanel('lukket'); velg(undefined); }} />
    </View>}
  </View>;
}
