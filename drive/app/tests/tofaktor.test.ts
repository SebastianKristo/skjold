import { describe, expect, it } from 'vitest';
import { ApiError, DriveClient, trengerTofaktor } from '../src/core/client';

// Tofaktor: uten kode svarer serveren 401 med two_factor, og appen sender alt på nytt med `code`.
describe('tofaktor i klienten', () => {
  it('sender koden og kjenner igjen svaret som ber om den', async () => {
    const bodies: any[] = [];
    const fetch = (async (_url: string, init: RequestInit) => {
      const b = JSON.parse(String(init.body));
      bodies.push(b);
      if (b.code !== '123456') return new Response(JSON.stringify({ error: 'Skriv inn koden fra autentiseringsappen', two_factor: true }), { status: 401 });
      return new Response(JSON.stringify({ token: 'tok', user: { id: '1', username: 'kari', name: 'Kari' } }), { status: 200 });
    }) as unknown as typeof globalThis.fetch;
    const c = new DriveClient({ fetch, deviceName: 'iPhone' });
    const feil = await c.login('http://192.168.1.20:8484', 'kari', 'pw').catch((e) => e);
    expect(feil).toBeInstanceOf(ApiError);
    expect(trengerTofaktor(feil)).toBe(true);
    expect(feil.message).toBe('Skriv inn koden fra autentiseringsappen');
    expect(bodies[0].code).toBeUndefined();
    const ok = await c.login('http://192.168.1.20:8484', 'kari', 'pw', ' 123456 ');
    expect(ok.token).toBe('tok');
    expect(bodies[1]).toMatchObject({ username: 'kari', password: 'pw', code: '123456', device_name: 'iPhone' });
    expect(trengerTofaktor(new ApiError(401, 'Feil brukernavn eller passord'))).toBe(false);
    expect(trengerTofaktor(new Error('x'))).toBe(false);
  });
});
