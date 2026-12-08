// Dados 100% FICTÍCIOS para demonstração. Nenhum dado real de paciente, servidor ou unidade.
import bcrypt from 'bcryptjs';
import { store, uid } from '../store.js';
import { config } from '../config.js';

// PRNG determinístico (os números do demo são sempre os mesmos).
function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}
const rand = rng(20260208);
const pick = (a) => a[Math.floor(rand() * a.length)];
const DAY = 86_400_000;
const now = Date.now();
const iso = (t) => new Date(t).toISOString();

export const DEMO_PASSWORD = 'Sigrus@Demo2026';

export function seed() {
  const hash = bcrypt.hashSync(DEMO_PASSWORD, 10);
  const mk = (name, email, role, matricula, extra = {}) => ({
    id: uid('u_'), name, email, role, matricula, active: true, passwordHash: hash,
    canExport: false, lastLogin: null, createdAt: iso(now - 90 * DAY), ...extra,
  });
  store.users = [
    mk('Administrador Demo', 'admin@sigrus.demo', 'administrador', 'DEMO-0001'),
    mk('Gestora Demo', 'gestor@sigrus.demo', 'gestor', 'DEMO-0002'),
    mk('Fiscal Demo Um', 'fiscal@sigrus.demo', 'fiscal', 'DEMO-0003'),
    mk('Fiscal Demo Dois', 'fiscal2@sigrus.demo', 'fiscal', 'DEMO-0004'),
    mk('Consulta Demo', 'consulta@sigrus.demo', 'consulta', 'DEMO-0005'),
  ];
  const fiscais = store.users.filter((u) => u.role === 'fiscal');

  /* ---- Unidades ---- */
  const H = (code, name, kind, sectors) => ({
    id: uid('un_'), code, name, kind, cnes: 'DEMO-' + code, hasBeds: sectors.length > 0,
    sectors: sectors.map(([sname, rooms, perRoom]) => ({ id: uid('sc_'), name: sname, rooms, perRoom })),
    bairro: pick(['Centro', 'Zona Norte', 'Zona Sul', 'Zona Leste', 'Zona Oeste']),
  });
  store.units = [
    H('HMA', 'Hospital Municipal Alfa (DEMO)', 'hospital', [['Clínica Médica', 8, 3], ['Clínica Cirúrgica', 6, 3], ['UTI Adulto', 5, 2], ['Pronto-Socorro / Observação', 6, 3]]),
    H('HMI', 'Hospital Materno-Infantil Beta (DEMO)', 'hospital', [['Maternidade', 8, 2], ['Pediatria', 6, 3], ['UTI Neonatal', 4, 3], ['Alojamento Conjunto', 5, 2]]),
    H('HRG', 'Hospital Regional Gama (DEMO)', 'hospital', [['Clínica Médica', 10, 3], ['Clínica Cirúrgica', 8, 3], ['UTI Adulto', 6, 2], ['Ortopedia', 6, 2]]),
    H('HOD', 'Hospital Ortopédico Delta (DEMO)', 'hospital', [['Ortopedia', 8, 3], ['Pós-operatório', 5, 3], ['UTI Adulto', 3, 2]]),
    H('PSE', 'Pronto-Socorro Municipal Épsilon (DEMO)', 'hospital', [['Observação Adulto', 8, 3], ['Observação Pediátrica', 4, 3], ['Sala de Emergência', 3, 2]]),
    H('UPN', 'UPA Zona Norte (DEMO)', 'upa', [['Observação', 6, 3], ['Sala Vermelha', 2, 2]]),
    H('UPS', 'UPA Zona Sul (DEMO)', 'upa', [['Observação', 6, 3], ['Sala Vermelha', 2, 2]]),
    ...Array.from({ length: 10 }, (_, i) => H('UBS' + String(i + 1).padStart(2, '0'), `UBS Bairro ${String(i + 1).padStart(2, '0')} (DEMO)`, 'ubs', [])),
  ];

  /* ---- Leitos ---- */
  const target = { HMA: 0.82, HMI: 0.68, HRG: 0.91, HOD: 0.58, PSE: 0.96, UPN: 0.74, UPS: 0.7 };
  const SYNC_SRC = 'GMUS (demonstração)';
  store.beds = [];
  for (const u of store.units.filter((x) => x.hasBeds)) {
    let roomNo = 0;
    for (const sc of u.sectors) {
      roomNo = Math.ceil((roomNo + 1) / 100) * 100; // cada setor começa em uma centena
      for (let r = 0; r < sc.rooms; r++) {
        roomNo++;
        for (let b = 1; b <= sc.perRoom; b++) {
          const x = rand();
          const t = target[u.code] || 0.7;
          let status;
          if (x < 0.06) status = 'bloqueado';
          else if (x < 0.11) status = 'manutencao';
          else status = rand() < t ? 'ocupado' : 'disponivel';
          const ageH = Math.floor(rand() * 30);
          store.beds.push({
            id: uid('b_'), unitId: u.id, sectorId: sc.id, sectorName: sc.name,
            room: String(roomNo), label: `Leito ${String(b).padStart(2, '0')}`,
            code: `${u.code}-${roomNo}-${String(b).padStart(2, '0')}`,
            status, source: SYNC_SRC, updatedAt: iso(now - ageH * 3_600_000),
            statusSince: iso(now - (1 + Math.floor(rand() * 6)) * DAY),
          });
        }
      }
    }
  }
  // Anomalias intencionais (para o assistente de IA encontrar):
  const hrg = store.units.find((u) => u.code === 'HRG');
  const hrgBeds = store.beds.filter((b) => b.unitId === hrg.id);
  hrgBeds[3].status = 'manutencao'; hrgBeds[3].statusSince = iso(now - 47 * DAY);
  hrgBeds[9].status = 'ocupado'; hrgBeds[9].updatedAt = iso(now - 12 * DAY);
  hrgBeds[10].status = 'ocupado'; hrgBeds[10].updatedAt = iso(now - 9 * DAY);
  const pse = store.units.find((u) => u.code === 'PSE');
  const pseBeds = store.beds.filter((b) => b.unitId === pse.id);
  pseBeds[2].status = 'bloqueado'; pseBeds[2].statusSince = iso(now - 21 * DAY);

  /* ---- Histórico de ocupação (30 dias) ---- */
  const trendOf = { HMA: 0.0015, HMI: -0.001, HRG: 0.004, HOD: 0, PSE: 0.002, UPN: -0.0005, UPS: 0.001 };
  store.occupancyHistory = [];
  for (const u of store.units.filter((x) => x.hasBeds)) {
    const beds = store.beds.filter((b) => b.unitId === u.id);
    const blocked = beds.filter((b) => b.status === 'bloqueado').length;
    const maint = beds.filter((b) => b.status === 'manutencao').length;
    const oper = beds.length - blocked - maint;
    const cur = beds.filter((b) => b.status === 'ocupado').length / oper;
    for (let d = 29; d >= 0; d--) {
      const rate = Math.min(1, Math.max(0.3, cur - (trendOf[u.code] || 0) * d + (rand() - 0.5) * 0.05));
      const occ = d === 0 ? beds.filter((b) => b.status === 'ocupado').length : Math.round(rate * oper);
      store.occupancyHistory.push({
        date: iso(now - d * DAY).slice(0, 10), unitId: u.id, occupied: occ,
        available: oper - occ, blocked, maintenance: maint,
      });
    }
  }

  /* ---- Fiscalizações finalizadas (últimos 75 dias) ---- */
  const types = ['Rotina de leitos', 'Conferência de censo', 'Extraordinária', 'Pós-manutenção'];
  const obsOk = ['Leito conferido, sem alterações.', 'Identificação do leito legível e correta.', 'Em conformidade com o registro do sistema.'];
  const obsDiv = ['Leito registrado como disponível, mas encontrado ocupado.', 'Leito consta como ocupado, encontrado vago e higienizado.', 'Leito sem identificação visível na cabeceira.', 'Bloqueio sem justificativa registrada no setor.'];
  const hospitals = store.units.filter((u) => u.hasBeds);
  const inspList = [];
  for (let i = 0; i < 34; i++) {
    const unit = pick(hospitals);
    const fiscal = pick(fiscais);
    const start = now - Math.floor(rand() * 75) * DAY - Math.floor(rand() * 8) * 3_600_000;
    const sector = pick(unit.sectors);
    const pool = store.beds.filter((b) => b.unitId === unit.id && b.sectorId === sector.id);
    const n = 4 + Math.floor(rand() * 6);
    const records = [];
    for (let k = 0; k < n; k++) {
      const bed = pool[Math.floor(rand() * pool.length)];
      const diverge = rand() < 0.22;
      const found = diverge ? pick(['disponivel', 'ocupado', 'bloqueado', 'manutencao'].filter((s) => s !== bed.status)) : bed.status;
      records.push({
        id: uid('r_'), bedId: bed.id, bedCode: bed.code, sectorId: sector.id, sectorName: sector.name,
        room: bed.room, bedLabel: bed.label, systemStatus: bed.status, foundStatus: found,
        divergent: found !== bed.status, observation: diverge ? pick(obsDiv) : pick(obsOk),
        photos: [], at: iso(start + (k + 1) * 6 * 60_000),
      });
    }
    const code = `FIS-${new Date(start).getFullYear()}-${String(++store.seq.inspection).padStart(4, '0')}`;
    inspList.push({
      id: uid('i_'), code, unitId: unit.id, type: pick(types), fiscalId: fiscal.id, fiscalName: fiscal.name,
      status: 'finalizada', startedAt: iso(start), finishedAt: iso(start + (n + 1) * 6 * 60_000),
      records, notes: rand() < 0.4 ? 'Setor com fluxo intenso durante a vistoria.' : '',
      signature: { required: true, signedBy: null, signedAt: null },
      history: [
        { at: iso(start), by: fiscal.name, action: 'Fiscalização iniciada' },
        { at: iso(start + (n + 1) * 6 * 60_000), by: fiscal.name, action: 'Fiscalização finalizada' },
      ],
    });
  }
  inspList.sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  // renumera na ordem cronológica
  store.seq.inspection = 0;
  for (const it of inspList) it.code = `FIS-${it.startedAt.slice(0, 4)}-${String(++store.seq.inspection).padStart(4, '0')}`;
  store.inspections = inspList;

  /* ---- Agenda (gera pendências) ---- */
  const sched = [
    [-6, 'HRG', 'Rotina de leitos', 0], [-2, 'PSE', 'Conferência de censo', 1], [-1, 'UPN', 'Rotina de leitos', 0],
    [0, 'HMA', 'Rotina de leitos', 1], [2, 'HMI', 'Rotina de leitos', 0], [4, 'HOD', 'Pós-manutenção', 1], [7, 'UPS', 'Rotina de leitos', 0],
  ];
  store.schedule = sched.map(([d, code, type, f]) => ({
    id: uid('s_'), dueDate: iso(now + d * DAY).slice(0, 10),
    unitId: store.units.find((u) => u.code === code).id, type, fiscalId: fiscais[f].id, done: false,
  }));

  /* ---- Relatórios já emitidos (histórico) ---- */
  for (let i = 0; i < 12; i++) {
    const it = pick(inspList);
    store.reports.push({
      id: uid('rp_'), seq: ++store.seq.report, kind: 'fiscalizacao', format: rand() < 0.7 ? 'pdf' : 'xlsx',
      title: `Relatório ${it.code}`, byId: it.fiscalId, byName: it.fiscalName, at: it.finishedAt, filters: { inspectionId: it.id },
    });
  }

  /* ---- Atividades iniciais ---- */
  // (o painel mistura estas com os eventos reais registrados na auditoria)
  store.seedActivity = inspList.slice(-6).reverse().map((it) => ({
    at: it.finishedAt, who: it.fiscalName, text: `Finalizou ${it.code}`, unitId: it.unitId,
  }));

  /* ---- Integração GMUS: começa NÃO configurada ---- */
  store.integration = {
    mode: 'demo',             // 'demo' | 'rest'
    baseUrl: '', authType: 'bearer', secretEnc: null, secretHint: null,
    autoSync: false, intervalMin: 60, lastSyncAt: null, lastSyncStatus: null,
    entities: { unidades: true, setores: true, leitos: true, ocupacao: true, pacientes: false },
    endpoints: { unidades: '/unidades', leitos: '/leitos', ocupacao: '/ocupacao' },
    verified: false,
  };
  store.syncLog = [];
  return config.demoMode;
}
