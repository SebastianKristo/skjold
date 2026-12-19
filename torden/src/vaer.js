// Skjold Torden · tjenesten: henter fra kildene og setter sammen det appen viser. Hver del tåler at en kilde svarer
// dårlig: Nå og varselet trenger MET, resten (nedbør nå, sol, luft, nordlys, observasjoner) blir null.
'use strict';
const V = require('./varsel');
const { sammenlign } = require('./sammenligning');
const { metSerie } = require('./kilder');
const { nordlys } = require('./nordlys');
const { uvNivå } = require('./met');
const { lokal, plussDager } = require('./tid');
const { byggVærside, ukeSammenligning: ukeSml } = require('./vaerside');

function lagVær({ kilder, nå = Date.now, log = () => {} }) {
  const myk = async (navn, p) => { try { return await p } catch (e) { log(`${navn}: ${e.message}`); return null } };

  /** Nå, teksten, periodene, time for time og ti dager. */
  async function oversikt(lat, lon, tz) {
    const t = nå();
    const [varsel, sol, fare] = await Promise.all([kilder.varsel(lat, lon), myk('Sunrise', kilder.sol(lat, lon, { tz, nå: t })), farevarsler(lat, lon)]);
    const dager = V.dager(varsel, { tz, nå: t });
    const timer = {};
    for (const d of dager) timer[d.dato] = V.timer(varsel, d.dato, { tz, nå: t });
    const iDag = dager[0] || null;
    return { oppdatert: varsel.oppdatert, hoyde: varsel.høyde, tz, nå: V.nå(varsel, { nå: t }), beskrivelse: V.beskrivelse(varsel, { tz, nå: t }),
      iDag: iDag && { tmin: iDag.tmin, tmaks: iDag.tmaks }, perioder: V.perioder(varsel, { tz, nå: t, dager: 10 }), timer, dager: dager.slice(0, 10),
      sol, ...fare, kreditering: ['met'] };
  }

  /** Farevarslene for punktet (MET MetAlerts), farligst først. Bare ok bekrefter at en tom liste betyr ingen varsler. */
  const farevarsler = async (lat, lon) => (await myk('MetAlerts', kilder.farevarsler(lat, lon)))
    ?? { farevarsler: [], farestatus: 'ukjent', fareHentet: null };

  /** Nedbør de neste 90 minuttene (Nowcast). null utenfor Norden eller når kilden ikke svarer. */
  const nedbør = (lat, lon) => myk('Nowcast', kilder.nowcast(lat, lon, nå()));

  /**
   * 21 dager: MET Locationforecast så langt det rekker (med symboler), så MET Subseasonal. Ensemblet fra Open-Meteo
   * fyller bare dagene MET ikke har (utenfor området til Subseasonal, eller når den ikke svarer).
   */
  async function langtid(lat, lon, tz) {
    const t = nå();
    const [varsel, lang, ens] = await Promise.all([kilder.varsel(lat, lon), myk('MET Subseasonal', kilder.langtid(lat, lon)),
      myk('Open-Meteo ensemble', kilder.ensemble(lat, lon))]);
    const met = V.dager(varsel, { tz, nå: t });
    const medMet = V.langtid(met, V.metLangtidDager(lang), 21);
    const dager = V.langtid(medMet, ens ? V.ensembleDager(ens, { tz }) : [], 21);
    const kreditering = dager.some(d => d.kilde === 'ensemble') ? ['met', 'openmeteo'] : ['met'];
    return { tz, dager, metDager: met.length, kreditering };
  }

  /** Andre forhold: observasjoner, UV, nordlys, luftkvalitet og sola. */
  async function forhold(lat, lon, tz) {
    const t = nå();
    const [varsel, obs, kp, luft, sol] = await Promise.all([kilder.varsel(lat, lon), myk('Frost', kilder.observasjoner(lat, lon, t)), myk('NOAA', kilder.kp()),
      myk('Luftkvalitet', kilder.luft(lat, lon, t)), myk('Sunrise', kilder.sol(lat, lon, { tz, nå: t }))]);
    const neste = varsel.tider.filter(x => x.tid + 3600e3 > t && x.tid < t + 24 * 3600e3);
    const uvMaks = neste.reduce((a, x) => (x.uv !== null && (!a || x.uv > a.uv) ? x : a), null);
    const uvNå = neste[0] && neste[0].uv;
    return {
      observasjoner: obs, observasjonerAv: !kilder.frostAktiv(),
      uv: { nå: uvNå ?? null, nåNivå: uvNivå(uvNå ?? null), maks: uvMaks ? uvMaks.uv : null, maksTid: uvMaks ? uvMaks.tid : null, maksNivå: uvNivå(uvMaks ? uvMaks.uv : null),
        timer: neste.map(x => ({ tid: x.tid, uv: x.uv })) },
      nordlys: kp ? nordlys({ kp, skydekke: varsel.tider.map(x => ({ tid: x.tid, sky: x.sky })), lat, lon, nå: t }) : null,
      luft, sol,
      kreditering: ['met', ...(obs ? ['frost'] : []), ...(kp ? ['noaa'] : [])],
    };
  }

  /** Sammenligningen: MET mot modellene i Open-Meteo, og Storm når den er satt opp. */
  async function sammenligning(lat, lon, tz) {
    const t = nå();
    const [varsel, mod] = await Promise.all([kilder.varsel(lat, lon), myk('Open-Meteo', kilder.modeller(lat, lon))]);
    const liste = [{ id: 'met', navn: 'MET Norway', om: 'Locationforecast fra Meteorologisk institutt (samme data som yr.no)', serie: metSerie(varsel) }];
    for (const m of kilder.MODELLER) if (mod && mod[m.id] && mod[m.id].length) liste.push({ id: m.id, navn: m.navn, om: m.om, serie: mod[m.id] });
    const storm = kilder.storm;
    let stormFeil = null;
    if (storm.aktiv()) {
      try { liste.push({ id: 'storm', navn: storm.navn, om: 'Fra StormGeo, etter avtale', serie: await storm.serie(lat, lon) }) }
      catch (e) { stormFeil = e.message }
    }
    const r = sammenlign(liste, { tz, nå: t });
    return { ...r, tz, kilder: r.kilder.map((k, i) => ({ ...k, om: liste[i].om })),
      utilgjengelige: [{ id: 'storm', navn: storm.navn, aktiv: storm.aktiv(), tekst: storm.aktiv() ? stormFeil : storm.krever }],
      kreditering: mod ? ['met', 'openmeteo'] : ['met'] };
  }

  /** Værsiden (som i Skjoldlab-appen): nå, timene, sju dager, kortene og Glimt · ukas vær. Open-Meteo fyller det MET mangler. */
  async function værside(lat, lon, tz) {
    const t = nå();
    const [varsel, fyll, sol, fare] = await Promise.all([kilder.varsel(lat, lon), myk('Open-Meteo', kilder.fyll(lat, lon)),
      myk('Sunrise', kilder.sol(lat, lon, { tz, nå: t })), farevarsler(lat, lon)]);
    return { ...byggVærside({ varsel, fyll, sol, tz, nå: t, lat, lon }), ...fare };
  }

  /** MET mot ECMWF (Open-Meteo) for uka. */
  async function ukeSammenligning(lat, lon, tz) {
    const t = nå();
    const [varsel, ecmwf] = await Promise.all([kilder.varsel(lat, lon), myk('Open-Meteo ECMWF', kilder.ecmwf(lat, lon))]);
    return ukeSml({ varsel, ecmwf, tz, nå: t });
  }

  /** Mine steder: i dag og de to neste dagene, med symbol og temperatur. */
  async function treDager(sted) {
    const tz = sted.tz || 'Europe/Oslo';
    const varsel = await kilder.varsel(sted.lat, sted.lon);
    const t = nå();
    const dager = V.dager(varsel, { tz, nå: t }).slice(0, 3);
    const n = V.nå(varsel, { nå: t });
    const dato0 = lokal(t, tz).dato;
    return { nå: n && { temp: n.temp, symbol: n.symbol, tekst: n.tekst }, dager: dager.map((d, i) => ({ dato: d.dato, symbol: d.symbol, tmaks: d.tmaks, tmin: d.tmin, iDag: d.dato === dato0 || (i === 0 && d.dato === plussDager(dato0, 0)) })) };
  }

  /** Temperaturen nå i et rutenett innenfor kartutsnittet. */
  const kart = boks => kilder.kartpunkter(boks);

  return { oversikt, nedbør, farevarsler, langtid, forhold, sammenligning, værside, ukeSammenligning, treDager, kart };
}

module.exports = { lagVær };
