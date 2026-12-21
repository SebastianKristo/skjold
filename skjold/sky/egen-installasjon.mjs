// Lager bare lokale konfigurasjonsfiler. Ingen DNS-oppslag, opplasting eller nøkler.
import {readFile, writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';

export function oppsett(mal, rot, eier) {
  if (!rot || rot.length > 248 || !/^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(rot))
    throw Error('Oppgi et hoveddomene uten protokoll eller sti.');
  if (!eier || !/^[a-z0-9._+%-]+@[a-z0-9.-]+\.[a-z]{2,63}$/.test(eier)) throw Error('Oppgi eierens e-postadresse.');
  const url = 'https://hjem.' + rot;
  const sky = mal.replaceAll('skjold-lab.com', rot).replace('name = "skjold-hjem"', 'name = "min-skjold-sky"')
    .replace(/^(?:KONTOSOKNADER|BEVAR_TIDLIGERE_KONTOER) *=.*\n/gm, '')
    .replace('[vars]', ['[vars]', 'KONTOSOKNADER = "1"', 'OWNER_EMAILS = "'+eier+'"', 'OIDC_ISSUER = "'+url+'"',
      'MEDIA_TUNNEL_ZONE = "'+rot+'"','VAPID_SUBJECT = "'+url+'"'].join('\n'));
  return {sky, lab: 'PUBLIC_URL=https://os.'+rot+'\n', tjenester: 'SKJOLD_CLOUD_URL='+url+'\nOIDC_ISSUER='+url+'\n'};
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const mal = await readFile(new URL('wrangler.toml',import.meta.url),'utf8');
  const {sky,tjenester,lab} = oppsett(mal,process.argv[2]?.toLowerCase(),process.argv[3]?.toLowerCase());
  for (const [navn,innhold] of [['wrangler.egen.toml',sky],['tjenester.egen.env',tjenester],['lab.egen.env',lab]]) {
    await writeFile(new URL(navn,import.meta.url),innhold,{flag:'wx',mode:0o600});
  }
}
