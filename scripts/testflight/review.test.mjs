import test from 'node:test';
import assert from 'node:assert/strict';
import { nyeste, vurder } from './review.mjs';

test('Velger siste opplasting separat per plattform', () => {
  const included = ['IOS', 'MAC_OS', 'IOS'].map((platform, id) => ({
    type: 'preReleaseVersions',
    id,
    attributes: { platform },
  }));
  const data = included.map(({ id }) => ({
    id,
    attributes: { version: String(id) },
    relationships: { preReleaseVersion: { data: { id } } },
  }));
  assert.deepEqual(
    [...nyeste({ included, data }).values()].map((b) => b.id),
    [0, 1]
  );
});
test('Kun klare bygg ved eksplisitt innsending. Krever kvittering fra Apple.', async () => {
  let state = 'READY_FOR_BETA_SUBMISSION';
  const post = [];
  const asc = async (path, init) => {
    if (init) {
      post.push([path, JSON.parse(init.body).data.relationships.build.data.id]);
      return { data: { id: 'r' } };
    }
    if (path === '/v1/betaAppReviewSubmissions/r')
      return { data: { attributes: { betaReviewState: 'WAITING_FOR_REVIEW' } } };
    return { data: { attributes: { externalBuildState: state } } };
  };
  const b = { id: 'b' };
  await vurder(asc, b, false);
  await vurder(asc, { ...b, intern: true }, true);
  assert.equal(post.length, 0);
  assert.equal(await vurder(asc, b, true), 'SENDT WAITING_FOR_REVIEW');
  for (state of ['IN_BETA_REVIEW', 'IN_BETA_TESTING', 'BETA_REJECTED', 'MISSING_EXPORT_COMPLIANCE'])
    await vurder(asc, b, true);
  assert.deepEqual(post, [['/v1/betaAppReviewSubmissions', 'b']]);
});
test('409 er ikke en godkjenning', async () => {
  const asc = async (_, init) => {
    if (init) throw Error('→ 409: confidential');
    return { data: { attributes: { externalBuildState: 'READY_FOR_BETA_SUBMISSION' } } };
  };
  const resultat = await vurder(asc, { id: 'b' }, true);
  assert.match(resultat, /STOPP 409/);
  assert.ok(!resultat.includes('confidential'));
});
