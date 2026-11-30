// En liten klient for Docker Engine-API-et over unix-socketen. Bare det oppdatereren trenger, ingen avhengigheter.
import http from 'node:http';

export class DockerFeil extends Error {
  constructor(status, melding) {
    super(melding);
    this.status = status;
  }
}

// Image-referanser vi sender videre i adresser. Bare vanlige tegn, så ingen kan smugle inn noe annet i stien.
const REF = /^[a-z0-9][a-z0-9._\/:@-]*$/;
const sjekkRef = (ref) => {
  // «..» kunne gjort /images/<ref>/json til en annen sti i Docker-API-et (f.eks. /containers/…).
  if (!REF.test(ref) || ref.split(/[/:@]/).some((d) => d === '..' || d === '.')) throw new DockerFeil(400, `Ugyldig image: ${ref}`);
  return ref;
};
const id = (x) => encodeURIComponent(x);

export class Docker {
  constructor({ socketPath = '/var/run/docker.sock', tidsavbrudd = 60_000 } = {}) {
    this.socketPath = socketPath;
    this.tidsavbrudd = tidsavbrudd;
  }

  /** Ett kall. `onLinje` får hver linje i svaret (brukes til pull, som strømmer fremdrift som JSON-linjer). */
  kall(metode, sti, kropp, { onLinje, tidsavbrudd } = {}) {
    return new Promise((ok, feil) => {
      const data = kropp === undefined ? undefined : Buffer.from(JSON.stringify(kropp));
      const req = http.request(
        {
          socketPath: this.socketPath,
          method: metode,
          path: sti,
          headers: { host: 'docker', ...(data ? { 'content-type': 'application/json', 'content-length': data.length } : {}) },
          timeout: tidsavbrudd ?? this.tidsavbrudd,
        },
        (res) => {
          let tekst = '';
          let rest = '';
          res.setEncoding('utf8');
          res.on('data', (d) => {
            tekst += d;
            if (onLinje) {
              rest += d;
              const linjer = rest.split('\n');
              rest = linjer.pop() ?? '';
              for (const l of linjer) if (l.trim()) onLinje(l);
            }
          });
          res.on('end', () => {
            if (onLinje && rest.trim()) onLinje(rest);
            const status = res.statusCode ?? 0;
            let json = null;
            try { json = tekst ? JSON.parse(tekst) : null; } catch { /* ikke JSON (strøm eller tom) */ }
            if (status >= 400) return feil(new DockerFeil(status, json?.message || tekst.trim() || `Docker svarte ${status}`));
            ok({ status, json, tekst });
          });
        },
      );
      req.on('timeout', () => req.destroy(new DockerFeil(504, `Docker svarte ikke på ${metode} ${sti}`)));
      req.on('error', (e) => feil(e instanceof DockerFeil ? e : new DockerFeil(502, `Får ikke kontakt med Docker (${this.socketPath}): ${e.message}`)));
      if (data) req.write(data);
      req.end();
    });
  }

  /** Container-info, eller null hvis den ikke finnes. */
  async inspiser(navnEllerId) {
    try {
      return (await this.kall('GET', `/containers/${id(navnEllerId)}/json`)).json;
    } catch (e) {
      if (e.status === 404) return null;
      throw e;
    }
  }

  async liste() {
    return (await this.kall('GET', '/containers/json')).json ?? [];
  }

  async image(ref) {
    try {
      return (await this.kall('GET', `/images/${sjekkRef(ref)}/json`)).json;
    } catch (e) {
      if (e.status === 404) return null;
      throw e;
    }
  }

  /** Henter imaget. Feil i strømmen (errorDetail) blir en feil her. */
  async pull(ref, logg = () => {}) {
    const { repo, tag } = delRef(ref);
    let feil = null;
    const sett = new Set();
    await this.kall('POST', `/images/create?fromImage=${id(repo)}&tag=${id(tag)}`, undefined, {
      tidsavbrudd: 15 * 60_000,
      onLinje: (l) => {
        let m;
        try { m = JSON.parse(l); } catch { return; }
        if (m.errorDetail || m.error) feil = m.errorDetail?.message || m.error;
        // Bare de viktige linjene, ikke hver prosent av nedlastingen.
        else if (m.status && !m.progressDetail?.total && !sett.has(m.status + (m.id ?? ''))) {
          sett.add(m.status + (m.id ?? ''));
          if (!/^(Waiting|Downloading|Extracting|Verifying Checksum|Download complete)/.test(m.status)) logg(m.id ? `${m.id}: ${m.status}` : m.status);
        }
      },
    });
    if (feil) throw new DockerFeil(502, `Kunne ikke hente ${ref}: ${feil}`);
  }

  /** Det nyeste i registeret for en referanse (Docker spør registeret for oss, med sin egen innlogging). */
  async distribusjon(ref) {
    return (await this.kall('GET', `/distribution/${sjekkRef(ref)}/json`, undefined, { tidsavbrudd: 30_000 })).json;
  }

  async lag(navn, kropp) {
    return (await this.kall('POST', `/containers/create?name=${id(navn)}`, kropp)).json.Id;
  }

  kobleTil(nett, container, EndpointConfig) {
    return this.kall('POST', `/networks/${id(nett)}/connect`, { Container: container, EndpointConfig });
  }

  start(c) { return this.kall('POST', `/containers/${id(c)}/start`); }
  stopp(c, sek = 30) { return this.kall('POST', `/containers/${id(c)}/stop?t=${sek}`, undefined, { tidsavbrudd: (sek + 30) * 1000 }); }
  giNavn(c, navn) { return this.kall('POST', `/containers/${id(c)}/rename?name=${id(navn)}`); }
  fjern(c) { return this.kall('DELETE', `/containers/${id(c)}?force=true`); }
  fjernImage(i) { return this.kall('DELETE', `/images/${id(i)}`); }
}

/** «ghcr.io/a/b:latest» → { repo: 'ghcr.io/a/b', tag: 'latest' }. Uten tagg: latest. Med digest: digest = true. */
export function delRef(ref) {
  sjekkRef(ref);
  if (ref.includes('@')) return { repo: ref.split('@')[0], tag: '', digest: true };
  const skille = ref.lastIndexOf(':');
  if (skille > ref.lastIndexOf('/')) return { repo: ref.slice(0, skille), tag: ref.slice(skille + 1), digest: false };
  return { repo: ref, tag: 'latest', digest: false };
}
