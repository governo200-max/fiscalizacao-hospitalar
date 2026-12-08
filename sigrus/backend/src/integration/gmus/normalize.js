// Normalização compartilhada por TODAS as origens (API, CSV, Excel, demo).
import { store } from '../../store.js';

export const STATUS_MAP = {
  disponivel: 'disponivel', disponível: 'disponivel', livre: 'disponivel', vago: 'disponivel', vaga: 'disponivel',
  ocupado: 'ocupado', ocupada: 'ocupado', internado: 'ocupado',
  bloqueado: 'bloqueado', bloqueada: 'bloqueado', interditado: 'bloqueado', reservado: 'bloqueado',
  manutencao: 'manutencao', manutenção: 'manutencao', 'em manutencao': 'manutencao', 'em manutenção': 'manutencao',
};

// Texto vindo de arquivo/API: remove controle e caracteres que iniciam fórmula em planilhas.
export const cleanText = (v, max = 100) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/^[\s=+\-@]+/, '').trim().slice(0, max);
export const strip = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

export function normStatus(v) {
  const k = strip(v);
  return STATUS_MAP[k] || STATUS_MAP[String(v ?? '').toLowerCase().trim()] || null;
}

// Colunas aceitas (aliases) → campo interno
export const COLUMN_ALIASES = {
  externalId: ['id', 'id_externo', 'codigo', 'codigo_leito', 'cod_leito'],
  unidade: ['unidade', 'hospital', 'unidade_hospitalar', 'estabelecimento', 'cnes'],
  setor: ['setor', 'ala', 'clinica', 'enfermaria'],
  quarto: ['quarto', 'sala', 'apartamento'],
  leito: ['leito', 'numero_leito', 'num_leito'],
  situacao: ['situacao', 'status', 'estado', 'situacao_leito'],
  atualizadoEm: ['atualizado_em', 'data_atualizacao', 'ultima_atualizacao', 'atualizacao'],
};

// Colunas que indicam DADO PESSOAL / SENSÍVEL — nunca são importadas (LGPD).
const PERSONAL = ['paciente', 'nome', 'cpf', 'rg', 'cns', 'prontuario', 'mae', 'nascimento', 'data_nascimento',
  'telefone', 'endereco', 'diagnostico', 'cid', 'procedimento', 'medico', 'email'];

export function isPersonalColumn(header) {
  const h = strip(header).replace(/[^a-z0-9_]+/g, '_');
  return PERSONAL.some((p) => h === p || h.startsWith(p + '_') || h.endsWith('_' + p) || h.includes('paciente'));
}

export function mapHeaders(headers) {
  const fieldOf = {}; const ignoredPersonal = []; const unknown = [];
  headers.forEach((h, i) => {
    const hn = strip(h).replace(/[^a-z0-9_]+/g, '_').replace(/^_|_$/g, '');
    if (isPersonalColumn(h)) { ignoredPersonal.push(h); return; }
    const f = Object.entries(COLUMN_ALIASES).find(([, al]) => al.includes(hn));
    if (f) fieldOf[i] = f[0]; else unknown.push(h);
  });
  return { fieldOf, ignoredPersonal, unknown };
}

export function findUnit(v) {
  const k = strip(v);
  if (!k) return null;
  return store.units.find((u) => strip(u.code) === k || strip(u.name) === k || strip(u.cnes) === k)
    || store.units.find((u) => strip(u.name).includes(k) && k.length >= 4) || null;
}

/** Aplica um lote já normalizado ao banco (upsert + deduplicação). */
function createUnitFrom(name) {
  const clean = String(name).trim().slice(0, 100);
  const base = (clean.split(/\s+/).filter((w) => w.length > 2).map((w) => strip(w)[0]).join('').toUpperCase().slice(0, 4)) || 'UN';
  let code = base; let n = 1;
  while (store.units.some((u) => u.code === code)) code = base + String(++n);
  const kind = /\bupa\b/i.test(clean) ? 'upa' : /\bubs\b|posto|unidade b[aá]sica/i.test(clean) ? 'ubs' : 'hospital';
  const u = { id: 'un_' + Math.random().toString(16).slice(2, 14), code, name: clean, kind, cnes: '', hasBeds: false, sectors: [], bairro: '' };
  store.units.push(u);
  return u;
}

export function applyBeds(records, source, opts = {}) {
  const res = { inserted: 0, updated: 0, duplicates: 0, rejected: 0, errors: [] };
  const seen = new Set();
  records.forEach((r, idx) => {
    r = { ...r, unidade: cleanText(r.unidade), setor: cleanText(r.setor), quarto: cleanText(r.quarto, 20), leito: cleanText(r.leito, 20) };
    const line = r._line ?? idx + 1;
    let unit = findUnit(r.unidade);
    if (!unit && opts.createUnits && String(r.unidade || '').trim().length >= 3) unit = createUnitFrom(r.unidade);
    const status = normStatus(r.situacao);
    if (!unit) { res.rejected++; res.errors.push(`Linha ${line}: unidade “${r.unidade ?? ''}” não encontrada`); return; }
    if (!status) { res.rejected++; res.errors.push(`Linha ${line}: situação “${r.situacao ?? ''}” inválida`); return; }
    if (!r.quarto || !r.leito) { res.rejected++; res.errors.push(`Linha ${line}: quarto/leito ausente`); return; }
    const num = String(r.leito).replace(/\D/g, '').padStart(2, '0') || String(r.leito);
    const code = `${unit.code}-${String(r.quarto).trim()}-${num}`;
    const key = `${source}|${code}`;
    if (seen.has(key)) { res.duplicates++; return; } // repetido dentro do mesmo lote
    seen.add(key);
    const when = r.atualizadoEm && !isNaN(Date.parse(r.atualizadoEm)) ? new Date(r.atualizadoEm).toISOString() : new Date().toISOString();
    let bed = store.beds.find((b) => b.code === code);
    if (bed) {
      if (bed.status === status) { res.duplicates++; bed.updatedAt = when; bed.source = source; return; }
      bed.status = status; bed.statusSince = when; bed.updatedAt = when; bed.source = source; res.updated++;
    } else {
      let sector = unit.sectors.find((s) => strip(s.name) === strip(r.setor));
      if (!sector) {
        sector = { id: 'sc_' + Math.random().toString(16).slice(2, 10), name: String(r.setor || 'Não informado'), rooms: 0, perRoom: 0 };
        unit.sectors.push(sector); unit.hasBeds = true;
      }
      store.beds.push({
        id: 'b_' + Math.random().toString(16).slice(2, 14), unitId: unit.id, sectorId: sector.id, sectorName: sector.name,
        room: String(r.quarto).trim(), label: `Leito ${num}`, code, status, source, updatedAt: when, statusSince: when,
      });
      res.inserted++;
    }
    store.importedKeys.add(key);
  });
  return res;
}
