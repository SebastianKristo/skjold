// En falsk Docker Engine på en unix-socket: nok av API-et til å teste oppdateringen, tilbakerullingen og avvisningene.
import http from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let teller = 0;
const nyId = () => (++teller).toString(16).padStart(4, '0').repeat(16);

export async function falskDocker() {
  const d = {
    containere: new Map(), // id → container
    images: new Map(), // id → image
    tagger: new Map(), // ref → image-id (lokalt)
    register: new Map(), // ref → { id, digest } det nyeste i registeret
    kall: [],
    /** Navn (eller «alle») der den nye containeren stopper med en gang den startes. */
    krasjVedStart: new Set(),
    /** Helsestatus den nye containeren får (f.eks. 'unhealthy'). */
    helseVedStart: null,
  };

  d.leggTilImage = (ref, { id = nyId(), digest = 'sha256:' + nyId(), env = [], labels = {} } = {}) => {
    const repo = ref.split(':').slice(0, -1).join(':') || ref;
    d.images.set(id, { Id: id, RepoDigests: [`${repo}@${digest}`], Created: '2026-11-01T10:00:00Z', Config: { Env: env, Labels: labels, Cmd: ['node', 'dist/index.js'], ExposedPorts: { '4747/tcp': {} } } });
    d.tagger.set(ref, id);
    return id;
  };
  d.leggTilContainer = (navn, ref, { ip = '172.18.0.9', env = [], labels = {}, nett = { skjold: ip } } = {}) => {
    const id = nyId();
    const imgId = d.tagger.get(ref) ?? d.leggTilImage(ref);
    const img = d.images.get(imgId);
    d.containere.set(id, {
      Id: id,
      Name: '/' + navn,
      Image: imgId,
      Config: { Hostname: id.slice(0, 12), Image: ref, Env: [...img.Config.Env, ...env], Labels: { ...img.Config.Labels, ...labels }, Cmd: img.Config.Cmd, ExposedPorts: img.Config.ExposedPorts },
      HostConfig: { NetworkMode: Object.keys(nett)[0] ?? 'bridge', Binds: ['/mnt/user/appdata/x:/data'], RestartPolicy: { Name: 'unless-stopped' } },
      NetworkSettings: { Networks: Object.fromEntries(Object.entries(nett).map(([n, a]) => [n, { IPAddress: a, Aliases: [id.slice(0, 12), navn] }])) },
      State: { Running: true, Status: 'running' },
    });
    return id;
  };
  d.finn = (x) => {
    x = decodeURIComponent(x);
    for (const c of d.containere.values()) if (c.Id === x || c.Name === '/' + x || (x.length >= 12 && c.Id.startsWith(x))) return c;
    return null;
  };
  d.medNavn = (navn) => [...d.containere.values()].find((c) => c.Name === '/' + navn) ?? null;

  const imageAv = (ref) => d.images.get(d.tagger.get(ref) ?? ref) ?? null;

  const svar = (res, status, body) => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(body === undefined ? '' : JSON.stringify(body));
  };

  const server = http.createServer((req, res) => {
    let tekst = '';
    req.on('data', (b) => (tekst += b));
    req.on('end', () => {
      const u = new URL(req.url, 'http://docker');
      const p = u.pathname;
      const body = tekst ? JSON.parse(tekst) : null;
      d.kall.push(`${req.method} ${p}${u.search}`);
      let m;
      if (req.method === 'GET' && p === '/containers/json') {
        return svar(res, 200, [...d.containere.values()].filter((c) => c.State.Running).map((c) => ({ Id: c.Id, Names: [c.Name], Image: c.Config.Image, NetworkSettings: c.NetworkSettings })));
      }
      if ((m = p.match(/^\/containers\/([^/]+)\/json$/))) {
        const c = d.finn(m[1]);
        return c ? svar(res, 200, c) : svar(res, 404, { message: 'No such container' });
      }
      if (req.method === 'POST' && p === '/containers/create') {
        const navn = u.searchParams.get('name');
        if (d.medNavn(navn)) return svar(res, 409, { message: 'Conflict' });
        const img = imageAv(body.Image);
        if (!img) return svar(res, 404, { message: 'No such image' });
        const id = nyId();
        const { HostConfig, NetworkingConfig, ...Config } = body;
        const nett = Object.fromEntries(Object.entries(NetworkingConfig?.EndpointsConfig ?? {}).map(([n, e]) => [n, { ...e, IPAddress: '' }]));
        // Som Docker: det containeren ikke satt, kommer fra imaget.
        const env = new Map([...(img.Config.Env ?? []), ...(Config.Env ?? [])].map((e) => [e.split('=')[0], e]));
        d.containere.set(id, {
          Id: id,
          Name: '/' + navn,
          Image: img.Id,
          Opprettet: body,
          Config: { ...Config, Hostname: Config.Hostname ?? id.slice(0, 12), Env: [...env.values()], Labels: { ...img.Config.Labels, ...Config.Labels } },
          HostConfig,
          NetworkSettings: { Networks: nett },
          State: { Running: false, Status: 'created' },
        });
        return svar(res, 201, { Id: id });
      }
      if ((m = p.match(/^\/containers\/([^/]+)\/(start|stop|rename)$/)) && req.method === 'POST') {
        const c = d.finn(m[1]);
        if (!c) return svar(res, 404, { message: 'No such container' });
        if (m[2] === 'stop') c.State = { Running: false, Status: 'exited', ExitCode: 0 };
        if (m[2] === 'rename') {
          const navn = u.searchParams.get('name');
          if (d.medNavn(navn)) return svar(res, 409, { message: 'Conflict. The name is already in use' });
          c.Name = '/' + navn;
        }
        if (m[2] === 'start') {
          const ny = !c.Opprettet ? false : true;
          if (ny && (d.krasjVedStart.has('alle') || d.krasjVedStart.has(c.Name.slice(1)))) c.State = { Running: false, Status: 'exited', ExitCode: 1 };
          else if (ny && d.helseVedStart) c.State = { Running: true, Status: 'running', Health: { Status: d.helseVedStart } };
          else c.State = { Running: true, Status: 'running' };
        }
        return svar(res, 204);
      }
      if ((m = p.match(/^\/containers\/([^/]+)$/)) && req.method === 'DELETE') {
        const c = d.finn(m[1]);
        if (!c) return svar(res, 404, { message: 'No such container' });
        d.containere.delete(c.Id);
        return svar(res, 204);
      }
      if ((m = p.match(/^\/networks\/([^/]+)\/connect$/)) && req.method === 'POST') {
        const c = d.finn(body.Container);
        c.NetworkSettings.Networks[decodeURIComponent(m[1])] = { ...body.EndpointConfig, IPAddress: '' };
        return svar(res, 200);
      }
      if ((m = p.match(/^\/images\/(.+)\/json$/))) {
        const img = imageAv(decodeURIComponent(m[1]));
        return img ? svar(res, 200, img) : svar(res, 404, { message: 'No such image' });
      }
      if ((m = p.match(/^\/images\/([^/]+)$/)) && req.method === 'DELETE') {
        const id = decodeURIComponent(m[1]);
        if ([...d.containere.values()].some((c) => c.Image === id)) return svar(res, 409, { message: 'image is in use' });
        d.images.delete(id);
        return svar(res, 200, []);
      }
      if ((m = p.match(/^\/distribution\/(.+)\/json$/))) {
        const r = d.register.get(decodeURIComponent(m[1]));
        return r ? svar(res, 200, { Descriptor: { digest: r.digest } }) : svar(res, 404, { message: 'manifest unknown' });
      }
      if (req.method === 'POST' && p === '/images/create') {
        const ref = `${u.searchParams.get('fromImage')}:${u.searchParams.get('tag')}`;
        res.writeHead(200, { 'content-type': 'application/json' });
        const r = d.register.get(ref);
        if (!r) return res.end(JSON.stringify({ errorDetail: { message: 'manifest unknown' }, error: 'manifest unknown' }) + '\n');
        if (!d.images.has(r.id)) {
          d.leggTilImage(ref, { id: r.id, digest: r.digest, env: r.env ?? [], labels: r.labels ?? {} });
        } else d.tagger.set(ref, r.id);
        res.write(JSON.stringify({ status: `Pulling from ${u.searchParams.get('fromImage')}`, id: u.searchParams.get('tag') }) + '\n');
        res.write(JSON.stringify({ status: 'Downloading', progressDetail: { current: 1, total: 2 }, id: 'abc' }) + '\n');
        return res.end(JSON.stringify({ status: `Status: Downloaded newer image for ${ref}` }) + '\n');
      }
      svar(res, 404, { message: `falsk docker kan ikke ${req.method} ${p}` });
    });
  });

  const socketPath = join(mkdtempSync(join(tmpdir(), 'falsk-docker-')), 'docker.sock');
  await new Promise((r) => server.listen(socketPath, r));
  d.socketPath = socketPath;
  d.lukk = () => new Promise((r) => server.close(r));
  return d;
}
