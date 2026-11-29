import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { startProxy } from '../src/cluster/proxy.js';

const servers: Server[] = [];
afterEach(() => { for (const s of servers.splice(0)) s.close(); });
const listen = (s: Server, port = 0) => new Promise<number>((ok) => { servers.push(s); s.listen(port, '127.0.0.1', () => ok((s.address() as AddressInfo).port)); });
const leader = () => createServer((_req, res) => { res.end('hei fra lederen'); });

describe('proxy på reserven', () => {
  it('venter på lederen i stedet for å svare 503 med en gang', async () => {
    let target: string | null = null;
    const proxy = await startProxy({ port: 0, host: '127.0.0.1', node: 'hytta', target: () => target });
    servers.push(proxy);
    const port = (proxy.address() as AddressInfo).port;
    const lp = await listen(leader());
    setTimeout(() => { target = `http://127.0.0.1:${lp}`; }, 1200);
    const r = await fetch(`http://127.0.0.1:${port}/api/health`);
    expect(r.status).toBe(200);
    expect(await r.text()).toBe('hei fra lederen');
  });

  it('prøver igjen mens lederen starter på nytt (forbindelsen nektes)', async () => {
    const tmp = createServer();
    const lp = await listen(tmp);
    servers.splice(servers.indexOf(tmp), 1);
    await new Promise((ok) => tmp.close(ok));
    const proxy = await startProxy({ port: 0, host: '127.0.0.1', node: 'hytta', target: () => `http://127.0.0.1:${lp}` });
    servers.push(proxy);
    const port = (proxy.address() as AddressInfo).port;
    setTimeout(() => { void listen(leader(), lp); }, 1500);
    const r = await fetch(`http://127.0.0.1:${port}/x`);
    expect(r.status).toBe(200);
  });
});
