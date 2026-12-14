// Skjold Huske · monterer Gjøremål (/api/tasks) og Huske (/api/huske) i samme rekkefølge som server/gjoremal/index.js i
// Skjoldlab. Glimt-rutene (KI) finnes bare i Skjoldlab. Filene routes.js, huske.js, tolker.js, order.js og ha.js er kopier
// fra lab/server/gjoremal/ (test/kopier.test.js sjekker at de er like).
import tasksApi from './routes.js';
import { haSummaryApi } from './ha.js';
import { listOrderApi } from './order.js';
import { huskeRoutes } from './huske.js';

export function mountGjoremal(app) {
  app.route('/api/tasks', haSummaryApi); // GET /ha/summary
  app.route('/api/tasks', listOrderApi); // GET/PUT /lists/order
  app.route('/api/tasks', tasksApi); // listene og oppgavene, delt og i sanntid
  app.route('/api/huske', huskeRoutes); // Skjold Huske (lab/docs/huske-kontrakt.md)
}
export { actionPage } from './huske.js';
