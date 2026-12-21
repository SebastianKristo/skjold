// Ekstern betagjennomgang. Ingen endringer i grupper, testere, offentlig lenke eller App Store-utgivelser.
import { pathToFileURL } from 'node:url';
import { lagAsc, sleep } from './asc.mjs';
import { apper } from './betainfo.mjs';

export function nyeste({ data, included = [] }) {
  const versjoner = new Map(
    included.filter((x) => x.type === 'preReleaseVersions').map((x) => [x.id, x.attributes])
  );
  const resultat = new Map();
  for (const b of data) {
    const v = versjoner.get(b.relationships.preReleaseVersion.data?.id);
    if (!v?.platform || resultat.has(v.platform)) continue;
    resultat.set(v.platform, {
      id: b.id,
      versjon: v.version,
      bygg: b.attributes.version,
      intern: b.attributes.internalBuildOnly,
    });
  }
  return resultat;
}

// Ikke logg API-responser, kontaktdata eller legitimasjon.
function feilkode(e) {
  const status = e.message.match(/→ (\d{3})/)?.[1] || 'API';
  const kode = e.message.match(/"code"\s*:\s*"([A-Z_.0-9]+)"/)?.[1] ?? '';
  const felt = e.message.match(/"pointer"\s*:\s*"([a-zA-Z/]+)"/)?.[1] ?? '';
  const tema = [
    'group',
    'export compliance',
    'demo',
    'contact',
    'agreement',
    'metadata',
    'localization',
    'privacy',
    'what to test',
    'already',
    'version',
    'review',
    'expired',
    'permission',
    'feedback',
    'platform',
    'required',
  ]
    .filter((t) => e.message.toLowerCase().includes(t))
    .join('/');
  return [status, kode, felt, tema].join(' ');
}

export async function vurder(asc, bygg, send) {
  if (bygg.intern) return 'INTERNAL_ONLY';
  const status = async () =>
    (await asc('/v1/builds/' + bygg.id + '/buildBetaDetail')).data.attributes.externalBuildState;
  const forrige = await status();
  if (!send || forrige !== 'READY_FOR_BETA_SUBMISSION') return forrige || 'UKJENT';
  const data = {
    type: 'betaAppReviewSubmissions',
    relationships: { build: { data: { type: 'builds', id: bygg.id } } },
  };
  let svar;
  try {
    svar = (await asc('/v1/betaAppReviewSubmissions', { method: 'POST', body: JSON.stringify({ data }) })).data;
  } catch (e) {
    return 'STOPP ' + feilkode(e) + ' ' + (await status());
  }
  if (!svar?.id) return 'MANGLER_KVITTERING';
  const bekreftet = await asc('/v1/betaAppReviewSubmissions/' + svar.id);
  return 'SENDT ' + (bekreftet.data.attributes.betaReviewState || (await status()));
}

async function main() {
  const asc = lagAsc();
  const liste = apper.filter(([, navn]) => process.env.APP === 'alle' || navn === process.env.APP);
  if (!liste.length) throw new Error('Ukjent app');
  let feil = 0;
  for (const [app, navn] of liste) {
    try {
      const bygg = nyeste(
        await asc(
          '/v1/builds?filter[app]=' +
            app +
            '&filter[processingState]=VALID&filter[expired]=false&sort=-uploadedDate&limit=200&include=preReleaseVersion'
        )
      );
      if (!bygg.size) {
        console.log('BETA', navn, 'INGEN_BYGG');
        feil++;
      }
      for (const [plattform, b] of bygg) {
        if (process.env.PLATFORM !== 'alle' && process.env.PLATFORM !== plattform) continue;
        let resultat;
        try {
          resultat = await vurder(asc, b, process.env.SEND === 'true');
        } catch (e) {
          resultat = 'STOPP ' + feilkode(e);
        }
        console.log('BETA', navn, plattform, b.versjon, b.bygg, resultat);
        if (
          !/^(SENDT|WAITING_FOR_BETA_REVIEW|IN_BETA_REVIEW|BETA_APPROVED|IN_BETA_TESTING|READY_FOR_BETA_TESTING)/.test(
            resultat
          ) &&
          process.env.SEND === 'true'
        )
          feil++;
      }
    } catch (e) {
      console.log('BETA', navn, 'STOPP', feilkode(e));
      feil++;
    }
    await sleep(200);
  }
  if (feil) process.exitCode = 1;
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main().catch(() => {
    console.error('Kunne ikke fullføre');
    process.exitCode = 1;
  });
}
