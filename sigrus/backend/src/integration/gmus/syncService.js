import { store, uid, audit } from '../../store.js';
import { config } from '../../config.js';
import { DemoConnector } from './demoConnector.js';
import { RestConnector } from './restConnector.js';
import { applyBeds } from './normalize.js';
import { readTable } from './parsers.js';

export function getConnector() {
  const c = store.integration;
  // Com dados reais (SIGRUS_DEMO=0) o conector de demonstração NUNCA é usado: ele altera leitos.
  return c.mode === 'rest' || !config.demoMode ? new RestConnector(c) : new DemoConnector();
}

function log(entry) {
  const e = { id: uid('sy_'), at: new Date().toISOString(), ...entry };
  store.syncLog.unshift(e);
  if (store.syncLog.length > 500) store.syncLog.length = 500;
  return e;
}

export async function runSync(req, trigger = 'manual') {
  const cfg = store.integration;
  const mode = cfg.mode;
  if (!cfg.entities.leitos) {
    return log({ trigger, mode, ok: false, level: 'aviso', message: 'Sincronização de leitos desativada nas configurações.' });
  }
  const t0 = Date.now();
  try {
    const rows = await getConnector().fetchBeds();
    const source = mode === 'rest' ? 'GMUS (API)' : 'GMUS (demonstração)';
    const r = applyBeds(rows, source);
    cfg.lastSyncAt = new Date().toISOString(); cfg.lastSyncStatus = 'ok';
    const e = log({ trigger, mode, ok: true, level: 'info', durationMs: Date.now() - t0, ...r, errors: r.errors.slice(0, 20),
      message: `${r.inserted} novos, ${r.updated} atualizados, ${r.duplicates} sem alteração${r.rejected ? `, ${r.rejected} rejeitados` : ''}.` });
    audit(req, 'integracao.sync', e.message, { activity: true });
    return e;
  } catch (err) {
    cfg.lastSyncStatus = 'erro';
    const e = log({ trigger, mode, ok: false, level: 'erro', durationMs: Date.now() - t0, message: err.message });
    audit(req, 'integracao.sync.erro', err.message, { level: 'alerta' });
    return e;
  }
}

export async function importFile(req, { filename, contentBase64, dryRun, createUnits }) {
  const t = await readTable({ filename, contentBase64 });
  const already = store.syncLog.some((l) => l.fileHash === t.hash && l.ok && l.trigger === 'importacao' && !l.dryRun);
  if (already && !dryRun) {
    const e = log({ trigger: 'importacao', mode: 'arquivo', ok: true, level: 'aviso', file: filename, fileHash: t.hash, inserted: 0, updated: 0, duplicates: 0, rejected: 0,
      message: 'Arquivo idêntico já havia sido importado. Nada foi alterado.' });
    return { ...e, skipped: true, ignoredPersonal: t.ignoredPersonal };
  }
  if (dryRun) {
    // pré-visualização: simula sem gravar
    const snapshot = JSON.parse(JSON.stringify({ beds: store.beds, units: store.units }));
    const r = applyBeds(t.records, 'Arquivo (' + filename + ')', { createUnits });
    store.beds = snapshot.beds; store.units = snapshot.units;
    return { dryRun: true, ...r, errors: r.errors.slice(0, 50), ignoredPersonal: t.ignoredPersonal, unknown: t.unknown, rows: t.records.length };
  }
  const r = applyBeds(t.records, 'Arquivo (' + filename + ')', { createUnits });
  const e = log({ trigger: 'importacao', mode: 'arquivo', ok: true, level: r.rejected ? 'aviso' : 'info', file: filename, fileHash: t.hash,
    ...r, errors: r.errors.slice(0, 50), ignoredPersonal: t.ignoredPersonal,
    message: `${r.inserted} novos, ${r.updated} atualizados, ${r.duplicates} sem alteração, ${r.rejected} rejeitados.` });
  audit(req, 'integracao.importacao', `${filename}: ${e.message}`, { activity: true });
  return { ...e, unknown: t.unknown };
}

/* ---------- Agendador (só ativa em modo API e com credenciais) ---------- */
let timer = null;
export function reschedule() {
  if (timer) { clearInterval(timer); timer = null; }
  const c = store.integration;
  if (!c.autoSync) return;
  if (c.mode !== 'rest' || !c.secretEnc || !c.baseUrl) return; // nunca agenda sincronização “de mentira”
  timer = setInterval(() => runSync(null, 'automatica').catch(() => {}), Math.max(5, c.intervalMin) * 60_000);
  timer.unref?.();
}
