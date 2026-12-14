// Skjold Huske · authOrToken: økt (nettleseren) eller app-token (appene), som i Skjoldlab (server/mobile.js).
import { sessionUser, userInfo } from './auth/session.js';
import { bearerOk } from './finans/routes.js';

export const authOrToken = async (c, next) => {
  const write = !['GET', 'HEAD'].includes(c.req.method);
  let id = sessionUser(c);
  if (!id && bearerOk(c, write ? 'finance:write' : 'finance:read')) id = c.get('user');
  if (!id || !userInfo(id)) return c.json({ error: 'Ikke innlogget' }, 401);
  c.set('user', id);
  await next();
};
