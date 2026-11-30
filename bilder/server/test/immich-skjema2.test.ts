// Nyere Immich (2.x): person har ikke egen id, men primærnøkkel (ownerId, personGroupId), og asset_face peker på
// personGroupId. Samme personGroupId kan ha ulike navn hos ulike brukere (person_user-deling).
import { describe, expect, it } from 'vitest';
import { openDatabase } from '../src/db.js';
import { DbSource } from '../src/immich-db.js';

const u = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

describe('Immich 2.x: personer med personGroupId', () => {
  it('leser personene og navnene på ansiktene for brukeren som importeres', async () => {
    const db = await openDatabase('');
    for (const s of [
      `CREATE TABLE "user" (id uuid PRIMARY KEY, email text NOT NULL, name text NOT NULL DEFAULT '', "isAdmin" boolean NOT NULL DEFAULT false, "profileImagePath" text NOT NULL DEFAULT '', "deletedAt" timestamptz)`,
      `CREATE TABLE asset (id uuid PRIMARY KEY, "ownerId" uuid NOT NULL, type varchar NOT NULL, "originalPath" text NOT NULL, "originalFileName" text NOT NULL, "fileCreatedAt" timestamptz NOT NULL, "localDateTime" timestamptz NOT NULL, checksum bytea NOT NULL, "deletedAt" timestamptz)`,
      `CREATE TABLE album (id uuid PRIMARY KEY, "ownerId" uuid NOT NULL, "albumName" text NOT NULL)`,
      `CREATE TABLE album_asset ("albumsId" uuid NOT NULL, "assetsId" uuid NOT NULL)`,
      `CREATE TABLE album_user ("albumsId" uuid NOT NULL, "usersId" uuid NOT NULL)`,
      `CREATE TABLE person ("ownerId" uuid NOT NULL, "personGroupId" uuid NOT NULL, name varchar NOT NULL DEFAULT '', "isHidden" boolean NOT NULL DEFAULT false, "birthDate" date, PRIMARY KEY ("ownerId", "personGroupId"))`,
      `CREATE TABLE asset_face (id uuid PRIMARY KEY, "assetId" uuid NOT NULL, "personGroupId" uuid, "ownerId" uuid NOT NULL, "imageWidth" int NOT NULL, "imageHeight" int NOT NULL, "boundingBoxX1" int NOT NULL, "boundingBoxY1" int NOT NULL, "boundingBoxX2" int NOT NULL, "boundingBoxY2" int NOT NULL, "deletedAt" timestamptz, "isVisible" boolean NOT NULL DEFAULT true)`,
    ]) await db.query(s);
    const [kari, per, gruppe, bilde] = [u(1), u(2), u(10), u(20)];
    await db.query(`INSERT INTO person ("ownerId", "personGroupId", name) VALUES ($1, $3, 'Mormor'), ($2, $3, 'Bestemor')`, [kari, per, gruppe]);
    await db.query(`INSERT INTO asset_face (id, "assetId", "personGroupId", "ownerId", "imageWidth", "imageHeight", "boundingBoxX1", "boundingBoxY1", "boundingBoxX2", "boundingBoxY2")
      VALUES ($1, $2, $3, $4, 100, 100, 1, 2, 30, 40)`, [u(30), bilde, gruppe, kari]);
    const src = new DbSource(db, {} as any);
    const k = (await src.forUser(kari))!;
    expect(await k.people()).toEqual([{ id: gruppe, name: 'Mormor', birthDate: null, isHidden: false }]);
    expect((await k.faces(bilde))[0].person).toEqual({ id: gruppe, name: 'Mormor' });
    const p = (await src.forUser(per))!;
    expect((await p.people())[0].name).toBe('Bestemor');
    expect((await p.faces(bilde))[0].person).toEqual({ id: gruppe, name: 'Bestemor' });
  });
});
