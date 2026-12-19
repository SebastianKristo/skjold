import { openDatabase } from './db.js';
import { kontrollerKopi } from './kopikontroll.js';

// Kjøres separat i Bilder-containeren med kopien montert skrivebeskyttet.
const sql = await openDatabase(process.env.DATABASE_URL || 'postgresql://bilder@/bilder?host=/run/postgresql');
try {
  const resultat = await kontrollerKopi(sql, '/kopi/bibliotek', process.env.UPLOAD_DIR);
  console.log(JSON.stringify(resultat));
  if (!resultat.kontrollert || resultat.kontrollert !== resultat.bekreftet) process.exitCode = 1;
} catch {
  console.error('Kunne ikke kontrollere kopien. Sjekk databasetilkoblingen og monteringen av /kopi/bibliotek.');
  process.exitCode = 2;
} finally {
  await sql.close();
}
