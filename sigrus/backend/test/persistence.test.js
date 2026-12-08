// Roda só com TEST_DATABASE_URL (banco descartável!). Ex.: TEST_DATABASE_URL=postgres://u:p@127.0.0.1:5433/sigrus_t npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { store } from '../src/store.js';
import { Persistence } from '../src/persistence.js';
import { seed } from '../src/data/seed.js';

const url = process.env.TEST_DATABASE_URL;
test('persistência: grava só o que mudou, recarrega e propaga exclusões', { skip: !url }, async () => {
  const admin = new pg.Pool({ connectionString: url });
  await admin.query('DROP TABLE IF EXISTS sigrus_entidades');
  const p = new Persistence(url); await p.init();
  seed(); await p.flush();
  const n0 = (await admin.query('SELECT count(*)::int n FROM sigrus_entidades')).rows[0].n;
  assert.ok(n0 > 500);
  // alteração pequena → 1 linha atualizada
  store.beds[0].status = 'bloqueado'; const id = store.beds[0].id;
  const before = (await admin.query("SELECT atualizado_em FROM sigrus_entidades WHERE colecao='beds' AND id<>$1 LIMIT 1", [id])).rows[0].atualizado_em;
  await p.flush();
  const after = (await admin.query("SELECT atualizado_em FROM sigrus_entidades WHERE colecao='beds' AND id<>$1 LIMIT 1", [id])).rows[0].atualizado_em;
  assert.equal(String(before), String(after)); // outras linhas não foram reescritas
  // exclusão
  const removed = store.auditLog.length; store.auditLog.length = 0; await p.flush();
  assert.equal((await admin.query("SELECT count(*)::int n FROM sigrus_entidades WHERE colecao='auditLog'")).rows[0].n, 0);
  assert.ok(removed >= 0);
  // recarga em "novo processo"
  const bedsN = store.beds.length;
  store.beds = []; store.users = []; store.integration = null;
  const p2 = new Persistence(url); assert.equal(await p2.load(), true);
  assert.equal(store.beds.length, bedsN);
  assert.equal(store.beds.find((b) => b.id === id).status, 'bloqueado');
  assert.ok(store.users.length === 5 && store.integration.mode === 'demo');
  await p.pool.end(); await p2.pool.end(); await admin.query('DROP TABLE sigrus_entidades'); await admin.end();
});
