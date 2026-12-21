import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'fh-search-'));
process.env.SESSION_SECRET = 'test-secret-test-secret-test-secret-12';
const { hashPassword } = await import('../server/auth/password.js');
process.env.APP_PASSWORD_HASH = hashPassword('testpassord1');
const { db } = await import('../server/finans/db.js');
const { default: api } = await import('../server/finans/routes.js');
const { finans42Api } = await import('../server/finans/glimt-routes.js');
const { finans43Api } = await import('../server/finans/overview.js');
const { osloDate, addDays } = await import('../server/dates/oslo.js');
const login = await api.request('/login', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ password: 'testpassord1', device: 'test' }),
});
const headers = { authorization: 'Bearer ' + (await login.json()).token, 'content-type': 'application/json' };
const ask = (scope = null) =>
  finans42Api.request('/search/ask', {
    method: 'POST',
    headers,
    body: JSON.stringify({ view: 'finans', q: 'Når kjøpte jeg sist skruer på Biltema?', scope }),
  });
const exec = (sql, ...args) => db.prepare(sql).run(...args).lastInsertRowid;
test('Skjold Finans filtrerer før sortering, skiller linje og kjøp, sjekker medlemskap hver gang', async () => {
  const account = exec("INSERT INTO fh_accounts(name,user_id) VALUES('Kort','owner')");
  const home = exec("INSERT INTO fh_folders(name,created) VALUES('Hytte',1)");
  exec("INSERT INTO fh_folder_members(folder_id,name,user_id) VALUES(?,'Test','owner')", home);
  for (const [i, merchant, item] of [
    [3, 'Biltema', 'Skruer'],
    [2, 'Biltema', 'M2-bolter'],
    [1, 'Obs', 'Treskruer'],
  ]) {
    const date = addDays(osloDate(), -i);
    const id = exec(
      "INSERT INTO fh_transactions(date, amount, description, merchant, created,user_id,account_id) VALUES(?,-3390,?,?,1,'owner',?)",
      date,
      merchant,
      merchant,
      account,
    );
    exec(
      "INSERT INTO fh_receipts(id,status,merchant,date,total,extraction,transaction_id,created,user_id) VALUES(?,'booked',?,?,3390,?,?,1,'owner')",
      'kv' + i,
      merchant,
      date,
      JSON.stringify({
        lines: [
          { description: item, amount: 12.34 },
          { description: 'Planke', amount: 21.56 },
        ],
      }),
      id,
    );
  }
  const result = await (await ask({ account_id: account })).json();
  assert.equal(result.hits, 2);
  assert.match(result.text, /M2-bolter.*beslektet/i);
  assert.equal(result.cards[0].lineOre, 1234);
  assert.equal(result.cards[0].amountOre, -3390);
  const get = (q) => finans42Api.request('/search?view=finans&q=' + encodeURIComponent(q), { headers });
  assert.equal((await (await get('biltema skruer planke')).json()).hits, 0);
  assert.equal((await (await get('Biltema skruer')).json()).sumOre, 2468);
  assert.equal((await (await get('Biltema')).json()).sumOre, -6780);
  assert.equal((await (await get('Biltema over 34 kr')).json()).hits, 0);
  assert.equal((await ask({ account_id: 999999 })).status, 404);
  const sc = { module: 'boliger', home_id: home };
  exec(
    "INSERT INTO fh_folder_entries(folder_id,receipt_id,description,date,amount,paid_by,created) VALUES(?,'kv2','Biltema',?,3390,'Test',1)",
    home,
    osloDate(),
  );
  const homeResult = await ask(sc);
  assert.equal(homeResult.status, 200);
  assert.match(homeResult.headers.get('cache-control'), /no-store/);
  assert.equal((await homeResult.json()).hits, 1);
  assert.equal((await (await ask()).json()).hits, 2);
  assert.equal((await get('x'.repeat(301))).status, 400);
  assert.equal((await ask({ account_id: account, home_id: home })).status, 400);
  assert.equal((await ask({ accountId: account })).status, 400);
  assert.equal((await get('BILTEMA!')).status, 200);
  assert.equal((await (await get('biltema m2')).json()).hits, 1);
  exec('DELETE FROM fh_folder_members WHERE folder_id=?', home);
  assert.equal((await ask(sc)).status, 404);
  const overview = await finans43Api.request('/overview?view=finans&days=7&account=' + account, { headers });
  const data = await overview.json();
  assert.equal(data.spentOre, 10170);
  assert.equal(data.daily.length, 7);
  assert.equal((await finans43Api.request('/overview?view=finans')).status, 401);
});

test('Abonnement viser pris i kroner, riktig syklus og virtuelle trekk uten dobbel kalenderføring', async () => {
  const { abEvents42 } = await import('../server/finans/subs-calendar.js');
  const sub = async (body, method = 'POST', id = '') => {
    const res = await api.request('/subscriptions' + id, { method, headers, body: JSON.stringify(body) });
    assert.equal(res.status, 200);
    return res.json();
  };
  const yt = await sub({ name: 'YouTube Premium', cycle: 'monthly', price: 179, chargeDay: 2 });
  assert.equal(yt.nextDate.slice(-2), '02');
  assert.equal(yt.monthly, 179);
  const vpn = await sub({ name: 'VPN', cycle: 'biennial', price: 2400, chargeDay: 29, billMonth: 2 });
  assert.equal(vpn.monthly, 100);
  const events = () =>
    abEvents42('owner', yt.nextDate, addDays(yt.nextDate, 6)).filter((e) => e.title.startsWith('YouTube Premium'));
  assert.equal(events().length, 1);
  assert.equal(events().length, 1);
  await sub({ active: false }, 'PATCH', '/' + yt.id);
  assert.equal(events().length, 0);
  await sub(undefined, 'DELETE', '/' + yt.id);
  assert.equal(events().length, 0);
});

test('Forhåndsvisning endrer ingen kontoer, massevalg bevarer manuell kategori', async () => {
  const [a, b] = db.prepare("SELECT id FROM fh_categories WHERE user_id='owner' LIMIT 2").all();
  const put = (path, data) => api.request(path, { method: 'POST', headers, body: JSON.stringify(data) });
  await put('/rules', { pattern: 'VARETEST*', categoryId: a.id, priority: 1 });
  const add = (category) =>
    exec(
      "INSERT INTO fh_transactions(date, amount, description, created,user_id,category_id) VALUES(?,-150,'VARETEST 123',1,'owner',?)",
      osloDate(),
      category,
    );
  const first = add(null);
  const manual = add(b.id);
  const get = (id) => db.prepare('SELECT category_id FROM fh_transactions WHERE id=?').get(id).category_id;
  const preview = await (await put('/rules/apply?preview=1')).json();
  assert.equal(preview.count, 1);
  assert.equal(get(first), null);
  add(null);
  assert.equal((await put('/rules/apply?count=1')).status, 409);
  assert.equal(get(first), null);
  assert.equal((await (await put('/rules/apply?count=2')).json()).updated, 2);
  assert.equal(get(first), a.id);
  assert.equal(get(manual), b.id);
});
