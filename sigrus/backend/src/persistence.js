// Persistência em PostgreSQL.
// O app trabalha sobre o `store` em memória (rápido) e grava no banco, a cada poucos segundos, SOMENTE o que mudou
// (upsert/delete por entidade). Ao iniciar, recarrega tudo do banco. Perda máxima em queda brusca: ~2 s de alterações.
import pg from 'pg';
import { store } from './store.js';

const FLUSH_MS = 2000;
// coleção → função que dá a chave da entidade
const COLLECTIONS = {
  users: (x) => x.id, units: (x) => x.id, beds: (x) => x.id, inspections: (x) => x.id, schedule: (x) => x.id,
  reports: (x) => x.id, auditLog: (x) => x.id, accessLog: (x) => x.id, syncLog: (x) => x.id,
  occupancyHistory: (x) => `${x.date}|${x.unitId}`,
};
const NEWEST_FIRST = ['auditLog', 'accessLog', 'syncLog'];
const SINGLES = {
  integration: { get: () => store.integration, set: (v) => { store.integration = v; } },
  seq: { get: () => store.seq, set: (v) => { store.seq = v; } },
  importedKeys: { get: () => [...store.importedKeys], set: (v) => { store.importedKeys = new Set(v); } },
};

export const SQL_INIT = `
CREATE TABLE IF NOT EXISTS sigrus_entidades (
  colecao       TEXT   NOT NULL,
  id            TEXT   NOT NULL,
  dados         JSONB  NOT NULL,
  ordem         BIGINT GENERATED ALWAYS AS IDENTITY,
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (colecao, id)
);
CREATE INDEX IF NOT EXISTS sigrus_entidades_ordem_ix ON sigrus_entidades (colecao, ordem);`;

export class Persistence {
  constructor(url) {
    this.pool = new pg.Pool({ connectionString: url, max: 5 });
    this.last = new Map();   // "colecao" → Map(id → json)
    this.timer = null; this.flushing = false; this.lastError = null; this.lastFlushAt = null;
  }

  async init() { await this.pool.query(SQL_INIT); }

  /** @returns {boolean} true se havia dados no banco e o store foi preenchido */
  async load() {
    const { rows } = await this.pool.query('SELECT colecao, id, dados FROM sigrus_entidades ORDER BY ordem');
    if (!rows.length) return false;
    const by = {};
    for (const r of rows) (by[r.colecao] ||= []).push(r);
    for (const name of Object.keys(COLLECTIONS)) {
      const arr = (by[name] || []).map((r) => r.dados);
      if (NEWEST_FIRST.includes(name)) arr.sort((a, b) => b.at.localeCompare(a.at));
      if (name === 'occupancyHistory') arr.sort((a, b) => a.date.localeCompare(b.date));
      store[name] = arr;
    }
    for (const [name, h] of Object.entries(SINGLES)) {
      const r = (by._single || []).find((x) => x.id === name);
      if (r) h.set(r.dados);
    }
    this.snapshotBaseline();
    return true;
  }

  current() {
    const out = new Map();
    for (const [name, keyOf] of Object.entries(COLLECTIONS)) {
      const m = new Map(); for (const x of store[name]) m.set(keyOf(x), JSON.stringify(x)); out.set(name, m);
    }
    const s = new Map(); for (const [n, h] of Object.entries(SINGLES)) s.set(n, JSON.stringify(h.get())); out.set('_single', s);
    return out;
  }
  snapshotBaseline() { this.last = this.current(); }

  async flush() {
    if (this.flushing) return; this.flushing = true;
    try {
      const cur = this.current(); const ups = []; const dels = [];
      for (const [col, m] of cur) {
        const prev = this.last.get(col) || new Map();
        for (const [id, json] of m) if (prev.get(id) !== json) ups.push([col, id, json]);
        for (const id of prev.keys()) if (!m.has(id)) dels.push([col, id]);
      }
      if (!ups.length && !dels.length) { this.lastError = null; return; }
      const c = await this.pool.connect();
      try {
        await c.query('BEGIN');
        for (let i = 0; i < ups.length; i += 400) {
          const ch = ups.slice(i, i + 400);
          await c.query(
            `INSERT INTO sigrus_entidades (colecao, id, dados)
             SELECT * FROM unnest($1::text[], $2::text[], $3::jsonb[])
             ON CONFLICT (colecao, id) DO UPDATE SET dados = EXCLUDED.dados, atualizado_em = now()`,
            [ch.map((x) => x[0]), ch.map((x) => x[1]), ch.map((x) => x[2])]);
        }
        for (let i = 0; i < dels.length; i += 400) {
          const ch = dels.slice(i, i + 400);
          await c.query('DELETE FROM sigrus_entidades WHERE (colecao, id) IN (SELECT * FROM unnest($1::text[], $2::text[]))', [ch.map((x) => x[0]), ch.map((x) => x[1])]);
        }
        await c.query('COMMIT');
      } catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; } finally { c.release(); }
      this.last = cur; this.lastError = null; this.lastFlushAt = new Date().toISOString();
    } catch (e) {
      this.lastError = e.message; console.error('[persistência] falha ao gravar no PostgreSQL:', e.message); // tenta de novo no próximo ciclo
    } finally { this.flushing = false; }
  }

  start() { this.timer = setInterval(() => this.flush(), FLUSH_MS); }
  async stop() { clearInterval(this.timer); this.flushing = false; await this.flush(); await this.pool.end(); }
  status() { return { enabled: true, lastFlushAt: this.lastFlushAt, lastError: this.lastError }; }
}
