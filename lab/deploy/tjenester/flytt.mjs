import Database from 'better-sqlite3';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, copyFileSync, writeFileSync, readFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const tabeller = {
  finans: /^(fh_(?!app_codes|tokens|refresh|companion|fts|idempotency)|fin51_|subscription_|trials$|receipts$|receipt_|import_rules$|merchant_logos$|search_items$|item_synonyms$)/,
  kalender: /^(kal[0-9]*_|birthdays$|birthday_photos$|study_subject_colors$)/,
};
const felt = {
  finans: /^(fh_(?!secret|cloud_mail|tokens)|finn42_clean_v1$)/,
  kalender: /^(kal[0-9]*_|ical[0-9]*_|birthday|bd_reminded$)/,
};

function kopier(fra, til) {
  if (!existsSync(fra)) return 0;
  mkdirSync(til, { mode: 0o700 });
  let antall = 0;
  for (const f of readdirSync(fra, { withFileTypes:true })) {
    const a = join(fra,f.name), b = join(til,f.name);
    if (f.isDirectory()) antall += kopier(a,b);
    else {
      if (!f.isFile()) throw Error('Uventet filtype');
      copyFileSync(a,b,1);
      if (!readFileSync(a).equals(readFileSync(b))) throw Error('Filkontroll feilet');
      antall++;
    }
  }
  return antall;
}

export function flytt(app, kilde, maal) {
  assert(Object.hasOwn(tabeller,app));
  assert(!readdirSync(maal).length, 'Bruk en tom målmappe');
  const src = new Database(join(kilde,'homelab.db'), {readonly:true,fileMustExist:true});
  const tmp = join(maal,'flytt.db');
  const dst = new Database(tmp);
  const resultat = {};
  try {
    dst.pragma('foreign_keys = OFF');
    src.transaction(() => dst.transaction(() => {
      assert.equal(src.pragma('quick_check',{simple:true}), 'ok');
      assert(!src.prepare('SELECT 1 FROM users WHERE totp_enabled OR length(pw_hash)=0').get(), 'Krever egen flytting av innlogging');
      const schema = src.prepare('SELECT type, tbl_name AS t, sql FROM sqlite_master WHERE sql IS NOT NULL').all()
        .filter(({t})=> ['users','kv'].includes(t) || tabeller[app].test(t));
      for (const {t,sql,type} of schema) {
        if (type !== 'table') continue;
        assert(/^\w+$/.test(t));
        dst.exec(sql);
        const rows = src.prepare('SELECT * FROM '+t).safeIntegers();
        const put = dst.prepare('INSERT INTO '+t+' VALUES ('+rows.columns().map(()=>'?').join(',')+')');
        let n = 0;
        for (const row of rows.iterate()) {
          if (t==='kv' && !felt[app].test(row.key)) continue;
          if (t==='users') { row.recovery_hashes='[]'; row.totp_secret_enc=null; }
          put.run(...Object.values(row));
          n++;
        }
        assert.equal(dst.prepare('SELECT count(*) FROM '+t).pluck().get(),n);
        resultat[t] = n;
      }
      for (const {sql,type} of schema) if (type==='index') dst.exec(sql);
      assert(resultat.users > 0 && resultat.kv !== undefined);
      assert.equal(dst.pragma('foreign_key_check').length,0);
    })())();
    assert.equal(dst.pragma('integrity_check',{simple:true}), 'ok');
  } finally { src.close(); dst.close(); }
  resultat.files = (app==='finans' ? ['receipts','finn','boliger','logos'] : ['ical35','birthday-photos'])
    .reduce((n,d)=>n+kopier(join(kilde,d),join(maal,d)),0);
  writeFileSync(join(maal,'session-secret'),randomBytes(48).toString('hex'),{mode:0o600,flag:'wx'});
  renameSync(tmp,join(maal,'homelab.db'));
  return resultat;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.umask(0o077);
  console.log(JSON.stringify(flytt(process.env.SKJOLD_APP,'/kilde','/data')));
}
