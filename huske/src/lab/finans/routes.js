// Skjold Huske · app-token (Authorization: Bearer), med samme form som bearerOk i Skjoldlab (server/finans/routes.js).
// src/app.js slår opp tokenet før rutene kjøres og legger brukeren i c.get('token'). Huske-tokenene gir både lesing og
// skriving (som et fh_-token med finance:read og finance:write i lab).
export function bearerOk(c, _scope) {
  const t = c.get?.('token');
  if (!t?.user) return false;
  c.set('user', t.user);
  return true;
}
