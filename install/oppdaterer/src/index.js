// Skjold Oppdaterer: oppdaterer Skjold-containerne når appene ber om det. Se README.md.
import { Docker } from './docker.js';
import { Oppdaterer } from './oppdater.js';
import { lagServer } from './server.js';

const docker = new Docker({ socketPath: process.env.DOCKER_SOCKET || '/var/run/docker.sock' });
const port = Number(process.env.PORT || 8099);

// Finn vår egen container (HOSTNAME er den korte id-en i Docker), så vi aldri bytter ut oss selv.
let selvId = '';
try {
  selvId = (await docker.inspiser(process.env.HOSTNAME || ''))?.Id ?? '';
} catch (e) {
  console.error(`Får ikke kontakt med Docker: ${e.message}. Er /var/run/docker.sock montert?`);
}

const oppdaterer = new Oppdaterer({ docker, selvId });
const nokkel = (process.env.SKJOLD_OPPDATERER_NOKKEL || '').trim();
const server = lagServer({ docker, oppdaterer, nokkel });
server.listen(port, '0.0.0.0', () => {
  console.log(`Skjold Oppdaterer lytter på port ${port}${nokkel ? ' (nøkkel er satt)' : ''}`);
});
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => server.close(() => process.exit(0)));

import { lyttTilLab } from './lab.js';
if (process.env.SKJOLD_LAB_SOCKET === '1') lyttTilLab(oppdaterer);
