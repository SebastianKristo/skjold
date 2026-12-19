// Ser etter nye versjoner og bytter ut en container med en ny fra det nyeste imaget, med samme oppsett.
// Går noe galt etter at den gamle er stoppet, settes den gamle tilbake (rull tilbake).
import { delRef, DockerFeil } from './docker.js';

/** Bare våre egne images kan oppdateres herfra. */
export const PREFIKS = 'ghcr.io/sebastiankristo/skjold/';
const eldre = new Map([
  ['skjold-skriv', 'kobling-server'],
  ['skjold-notat', 'skjold-notat-web'],
  ['skjold-notat-api', 'skjold-notat-api'],
]);
function eldrePakke(navn, image) {
  return eldre.has(navn) && image === 'ghcr.io/sebastiankristo/' + eldre.get(navn) + ':latest';
}

const EGET_IMAGE = PREFIKS + 'oppdaterer';
const SEKS_TIMER = 6 * 3600_000;
const LOGGLINJER = 400;

const likt = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const navnAv = (info) => String(info.Name ?? '').replace(/^\//, '');

/**
 * Fjerner det containeren har arvet fra det gamle imaget (miljøvariabler, etiketter, kommando …), så det nye imaget
 * får bruke sine egne standarder. Det brukeren har satt selv (Unraid-malen, compose) blir med.
 */
export function utenImageStandarder(cfg, imageCfg = {}) {
  const c = { ...cfg };
  const img = imageCfg ?? {};
  if (Array.isArray(c.Env)) {
    const fraImage = new Set(img.Env ?? []);
    c.Env = c.Env.filter((e) => !fraImage.has(e));
  }
  if (c.Labels) {
    const l = {};
    for (const [k, v] of Object.entries(c.Labels)) if (img.Labels?.[k] !== v) l[k] = v;
    c.Labels = l;
  }
  for (const k of ['Cmd', 'Entrypoint', 'WorkingDir', 'User', 'Healthcheck', 'StopSignal', 'Shell']) {
    if (c[k] !== undefined && likt(c[k], img[k])) delete c[k];
  }
  for (const k of ['ExposedPorts', 'Volumes']) {
    if (c[k] && img[k]) {
      const rest = Object.fromEntries(Object.entries(c[k]).filter(([n]) => !(n in img[k])));
      if (Object.keys(rest).length) c[k] = rest;
      else delete c[k];
    }
  }
  delete c.OnBuild;
  return c;
}

/** Nettverksoppsettet til ett nettverk, uten det Docker fant på selv for den gamle containeren. */
function endepunkt(e, kortId) {
  const ut = {};
  if (e.IPAMConfig && Object.values(e.IPAMConfig).some(Boolean)) ut.IPAMConfig = e.IPAMConfig;
  if (e.Links?.length) ut.Links = e.Links;
  const aliaser = (e.Aliases ?? []).filter((a) => a !== kortId);
  if (aliaser.length) ut.Aliases = aliaser;
  if (e.DriverOpts) ut.DriverOpts = e.DriverOpts;
  return ut;
}

export class Oppdaterer {
  /**
   * @param {object} o
   * @param {import('./docker.js').Docker} o.docker
   * @param {string} [o.selvId] id-en til denne containeren (oppdatereren rører aldri seg selv)
   * @param {number} [o.ventPaaStart] hvor lenge vi venter på at den nye containeren skal bli klar (ms)
   * @param {number} [o.stabil] hvor lenge en container uten helsesjekk må ha kjørt før vi regner den som oppe (ms)
   * @param {number} [o.intervall] hvor ofte vi spør Docker mens vi venter (ms)
   */
  constructor({ docker, selvId = '', ventPaaStart = 180_000, stabil = 5_000, intervall = 1_000, sov } = {}) {
    this.docker = docker;
    this.selvId = selvId;
    this.ventPaaStart = ventPaaStart;
    this.stabil = stabil;
    this.intervall = intervall;
    this.sov = sov ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    /** navn → { tilstand, startet, ferdig, feil, melding } */
    this.jobber = new Map();
    /** navn → loggen fra siste oppdatering */
    this.logger = new Map();
    /** navn → { naa, nyeste, tilgjengelig, sistSjekket, feil } */
    this.sjekker = new Map();
    this.opptatt = null;
  }

  /** Kaster hvis containeren ikke er vår å oppdatere. Gir tilbake info om den. */
  async godkjenn(navnEllerId) {
    const info = await this.docker.inspiser(navnEllerId);
    if (!info) throw new DockerFeil(404, `Fant ingen container som heter ${navnEllerId}`);
    const image = String(info.Config?.Image ?? '').toLowerCase();
    if (this.selvId && (info.Id === this.selvId || info.Id.startsWith(this.selvId))) throw new DockerFeil(403, 'Oppdatereren oppdaterer ikke seg selv');
    if (image.startsWith(EGET_IMAGE)) throw new DockerFeil(403, 'Oppdatereren oppdaterer ikke seg selv');
    if (!image.startsWith(PREFIKS) && !eldrePakke(navnAv(info), image)) throw new DockerFeil(403, `Bare Skjold-containere (${PREFIKS}…) kan oppdateres herfra`);
    if (delRef(image).digest) throw new DockerFeil(409, 'Containeren er låst til én bestemt versjon (digest), og kan ikke oppdateres');
    return info;
  }

  /** Hvilken versjon som kjører, og om registeret har en nyere. Sjekker registeret høyst hver 6. time, med mindre `tving`. */
  async status(navnEllerId, { tving = false } = {}) {
    const info = await this.godkjenn(navnEllerId);
    const navn = navnAv(info);
    const ref = info.Config.Image;
    const { repo } = delRef(ref.toLowerCase());
    const img = (await this.docker.image(info.Image)) ?? {};
    const lab = img.Config?.Labels ?? {};
    const naa = {
      digest: (img.RepoDigests ?? []).map((d) => d.split('@')).find(([r]) => r.toLowerCase() === repo)?.[1] ?? null,
      id: info.Image,
      opprettet: img.Created ?? null,
      revisjon: lab['org.opencontainers.image.revision'] ?? null,
      versjon: lab['org.opencontainers.image.version'] ?? null,
    };
    let s = this.sjekker.get(navn);
    if (tving || !s || s.naaId !== info.Image || Date.now() - Date.parse(s.sistSjekket) > SEKS_TIMER) {
      s = { naaId: info.Image, nyeste: s?.nyeste ?? null, sistSjekket: new Date().toISOString(), feil: null };
      try {
        const d = await this.docker.distribusjon(ref);
        s.nyeste = { digest: d?.Descriptor?.digest ?? null };
      } catch (e) {
        s.feil = `Fikk ikke sjekket registeret: ${e.message}`;
      }
      this.sjekker.set(navn, s);
    }
    const tilgjengelig = Boolean(s.nyeste?.digest && naa.digest && s.nyeste.digest !== naa.digest);
    return {
      container: navn,
      image: ref,
      naa,
      nyeste: s.nyeste,
      oppdateringTilgjengelig: tilgjengelig,
      sistSjekket: s.sistSjekket,
      sjekkFeil: s.feil,
      jobb: this.jobber.get(navn) ?? null,
    };
  }

  logg(navn) {
    return (this.logger.get(navn) ?? []).join('\n');
  }

  /**
   * Starter oppdateringen og svarer med en gang (containeren som ba om den blir jo stoppet underveis).
   * Gir tilbake { navn, ferdig } der `ferdig` er et løfte som blir oppfylt når jobben er ferdig (brukes i testene).
   */
  async start(navnEllerId) {
    const info = await this.godkjenn(navnEllerId);
    const navn = navnAv(info);
    if (this.opptatt) throw new DockerFeil(409, `Oppdaterer allerede ${this.opptatt}. Vent til den er ferdig.`);
    this.opptatt = navn;
    const jobb = { tilstand: 'henter', startet: new Date().toISOString(), ferdig: null, feil: null, melding: null };
    this.jobber.set(navn, jobb);
    const linjer = [];
    this.logger.set(navn, linjer);
    const logg = (t) => {
      const l = `${new Date().toISOString().slice(11, 19)} ${t}`;
      linjer.push(l);
      if (linjer.length > LOGGLINJER) linjer.splice(0, linjer.length - LOGGLINJER);
      console.log(`[${navn}] ${t}`);
    };
    const ferdig = this.#kjoer(info, navn, jobb, logg)
      .catch((e) => {
        jobb.tilstand = jobb.tilstand === 'rullet-tilbake' ? jobb.tilstand : 'feilet';
        jobb.feil = e.message;
        logg(`Feil: ${e.message}`);
      })
      .finally(() => {
        jobb.ferdig = new Date().toISOString();
        this.opptatt = null;
      });
    return { navn, ferdig };
  }

  async #kjoer(info, navn, jobb, logg) {
    const d = this.docker;
    const ref = info.Config.Image;
    logg(`Oppdaterer ${navn} (${ref})`);

    // 1. Hent den nyeste versjonen av samme tagg.
    logg(`Henter ${ref} …`);
    await d.pull(ref, logg);
    const nytt = await d.image(ref);
    if (!nytt) throw new DockerFeil(500, `Fant ikke ${ref} etter nedlastingen`);
    if (nytt.Id === info.Image) {
      jobb.tilstand = 'ferdig';
      jobb.melding = 'Har allerede nyeste versjon';
      logg('Har allerede nyeste versjon. Ingenting å gjøre.');
      return;
    }

    // 2. Lag den nye containeren ved siden av, med samme oppsett.
    jobb.tilstand = 'lager';
    const gammeltImage = (await d.image(info.Image)) ?? {};
    const kortId = info.Id.slice(0, 12);
    const cfg = utenImageStandarder(info.Config, gammeltImage.Config);
    if (cfg.Hostname === kortId) delete cfg.Hostname; // Docker satte den selv; den nye får sin egen
    cfg.Image = ref;
    const hostCfg = { ...info.HostConfig };
    const modus = String(hostCfg.NetworkMode ?? '');
    const nett = Object.entries(info.NetworkSettings?.Networks ?? {});
    const egneNett = !/^(host|none|container:)/.test(modus) && nett.length > 0;
    const forste = egneNett ? (nett.find(([n]) => n === modus) ?? nett[0]) : null;
    const kropp = { ...cfg, HostConfig: hostCfg };
    if (forste) kropp.NetworkingConfig = { EndpointsConfig: { [forste[0]]: endepunkt(forste[1], kortId) } };

    const forrige = `${navn}-forrige`;
    if (await d.inspiser(forrige)) throw new DockerFeil(409, `${forrige} finnes allerede. Kontroller den før nytt forsøk.`);
    const midlertidig = `${navn}-ny`;
    if (await d.inspiser(midlertidig)) throw new DockerFeil(409, `${midlertidig} finnes allerede. Kontroller den før nytt forsøk.`);
    logg(`Lager ny container (${midlertidig})`);
    const nyId = await d.lag(midlertidig, kropp);
    let stoppet = false;
    let omdopt = false;
    const varIGang = Boolean(info.State?.Running);
    try {
      if (egneNett) {
        for (const [n, e] of nett) {
          if (n === forste[0]) continue;
          logg(`Kobler til nettverket ${n}`);
          await d.kobleTil(n, nyId, endepunkt(e, kortId));
        }
      }

      // 3. Bytt: stopp den gamle og gi den et annet navn, gi den nye det riktige navnet.
      jobb.tilstand = 'bytter';
      logg('Stopper den gamle containeren');
      await d.stopp(info.Id);
      stoppet = true;
      await d.giNavn(info.Id, forrige);
      omdopt = true;
      await d.giNavn(nyId, navn);

      // 4. Start den nye, og vent til den kjører (eller er frisk, hvis den har helsesjekk).
      jobb.tilstand = 'starter';
      logg('Starter den nye containeren');
      await d.start(nyId);
      await this.#ventPaa(nyId, logg);
    } catch (e) {
      // 5. Rull tilbake: fjern den nye, og sett den gamle tilbake som den var.
      jobb.tilstand = 'rullet-tilbake';
      logg(`Feil: ${e.message}`);
      logg('Ruller tilbake til den gamle versjonen');
      await d.fjern(nyId).catch((x) => logg(`Klarte ikke å fjerne den nye containeren: ${x.message}`));
      if (omdopt) await d.giNavn(info.Id, navn).catch((x) => logg(`Klarte ikke å gi den gamle navnet tilbake: ${x.message}`));
      if (stoppet && varIGang) await d.start(info.Id).catch((x) => logg(`Klarte ikke å starte den gamle: ${x.message}`));
      throw new DockerFeil(500, `Oppdateringen feilet og ble rullet tilbake: ${e.message}`);
    }

    // 6. Rydd: fjern den gamle containeren og imaget (imaget bare hvis ingen andre bruker det).
    logg('Fjerner den gamle containeren');
    await d.fjern(info.Id).catch((x) => logg(`Klarte ikke å fjerne ${forrige}: ${x.message}`));
    await d.fjernImage(info.Image).catch(() => logg('Det gamle imaget er i bruk andre steder og blir liggende'));
    const s = this.sjekker.get(navn);
    if (s) s.naaId = nytt.Id;
    jobb.tilstand = 'ferdig';
    logg('Ferdig');
  }

  async #ventPaa(id, logg) {
    const slutt = Date.now() + this.ventPaaStart;
    let oppeSiden = 0;
    for (;;) {
      const i = await this.docker.inspiser(id);
      const st = i?.State ?? {};
      const helse = st.Health?.Status;
      if (!i || st.Status === 'exited' || st.Status === 'dead') throw new DockerFeil(500, `Den nye containeren stoppet (kode ${st.ExitCode ?? '?'})`);
      if (helse === 'unhealthy') throw new DockerFeil(500, 'Den nye containeren er ikke frisk (helsesjekken feiler)');
      if (st.Running && helse === 'healthy') return logg('Den nye containeren er frisk');
      if (st.Running && !helse) {
        oppeSiden ||= Date.now();
        if (Date.now() - oppeSiden >= this.stabil) return logg('Den nye containeren kjører');
      }
      if (Date.now() > slutt) throw new DockerFeil(504, 'Den nye containeren ble ikke klar i tide');
      await this.sov(this.intervall);
    }
  }
}
