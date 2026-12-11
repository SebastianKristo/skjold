// Glimt-tjenesten: Skjold Glimt bruker Glimt i Skjoldlab (samme minne, samtaler og personlighet). docs/glimt-tjeneste.md.
//   filter.js  hva Skjold Glimt aldri får se (økonomi, helse, hemmeligheter)
//   lenker.js  samtykket per bruker, engangskodene og lenkene (sgl_…)
//   api.js     /api/ai/glimt-tjeneste/* for Skjold Glimt (tjenestenøkkel med «Glimt for brukere» + lenke)
//   bruker.js  /api/me/skjold-glimt for brukeren selv (samtykke, kode, koblinger)
import { glimtTjenesteApi } from './api.js';
import { skjoldGlimtBrukerApi } from './bruker.js';

/** Monteres før AI-kontrollen (/api/ai krever økt) og før mobileApi (/api/me/*). */
export function mountGlimtTjeneste(app) {
  app.route('/api/ai/glimt-tjeneste', glimtTjenesteApi);
  app.route('/api/me/skjold-glimt', skjoldGlimtBrukerApi);
}
