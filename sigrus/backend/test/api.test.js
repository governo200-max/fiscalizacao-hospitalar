import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../src/server.js';
import { DEMO_PASSWORD } from '../src/data/seed.js';

let server, base;
const tokens = {};
before(async () => {
  server = buildApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}/api`;
  for (const [role, email] of Object.entries({ admin: 'admin@sigrus.demo', gestor: 'gestor@sigrus.demo', fiscal: 'fiscal@sigrus.demo', fiscal2: 'fiscal2@sigrus.demo', consulta: 'consulta@sigrus.demo' })) {
    const r = await fetch(base + '/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: DEMO_PASSWORD }) });
    tokens[role] = (await r.json()).token;
  }
});
after(() => server.close());

const call = (role, path, opts = {}) => fetch(base + path, {
  method: opts.method || 'GET',
  headers: { 'content-type': 'application/json', ...(tokens[role] ? { authorization: 'Bearer ' + tokens[role] } : {}) },
  body: opts.body ? JSON.stringify(opts.body) : undefined,
});

test('exige autenticação', async () => {
  assert.equal((await call(null, '/dashboard')).status, 401);
});

test('login errado e bloqueio após 5 tentativas', async () => {
  for (let i = 0; i < 5; i++) {
    const r = await fetch(base + '/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'consulta@sigrus.demo', password: 'errada' }) });
    assert.equal(r.status, 401);
  }
  const r = await fetch(base + '/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'consulta@sigrus.demo', password: DEMO_PASSWORD }) });
  assert.equal(r.status, 429);
});

test('RBAC: perfis só acessam o que podem', async () => {
  assert.equal((await call('consulta', '/dashboard')).status, 200);
  assert.equal((await call('consulta', '/integration')).status, 403);
  assert.equal((await call('consulta', '/ai/ask', { method: 'POST', body: { question: 'resumo' } })).status, 403);
  assert.equal((await call('gestor', '/admin/users')).status, 403);
  assert.equal((await call('gestor', '/integration')).status, 200);
  assert.equal((await call('gestor', '/integration/sync', { method: 'POST' })).status, 403);
  assert.equal((await call('fiscal', '/admin/audit')).status, 403);
  assert.equal((await call('admin', '/admin/users')).status, 200);
});

test('dashboard traz indicadores coerentes', async () => {
  const d = await (await call('gestor', '/dashboard')).json();
  const k = d.kpis;
  assert.equal(k.bedsTotal, k.bedsAvailable + k.bedsOccupied + k.bedsBlocked + k.bedsMaintenance);
  assert.ok(k.hospitals >= 5 && k.units > k.hospitals);
  assert.ok(k.occupancyRate > 0 && k.occupancyRate <= 100);
  assert.equal(d.trend.length, 30);
});

test('fluxo do fiscal: iniciar → conferir leito → finalizar → PDF; consulta não exporta', async () => {
  const units = await (await call('fiscal', '/units')).json();
  const h = units.find((u) => u.hasBeds);
  const insp = await (await call('fiscal', '/inspections', { method: 'POST', body: { unitId: h.id, type: 'Rotina de leitos' } })).json();
  assert.equal(insp.status, 'em_andamento');
  const beds = await (await call('fiscal', `/units/beds?unitId=${h.id}`)).json();
  // finalizar vazio é recusado
  assert.equal((await call('fiscal', `/inspections/${insp.id}/finalize`, { method: 'POST', body: {} })).status, 400);
  // foto sem autorização é recusada
  const bad = await call('fiscal', `/inspections/${insp.id}/records`, { method: 'POST', body: { bedId: beds[0].id, foundStatus: 'ocupado', photos: [{ dataUrl: 'data:image/png;base64,AAAA', authorized: false }] } });
  assert.equal(bad.status, 400);
  const other = beds[0].status === 'ocupado' ? 'disponivel' : 'ocupado';
  const rec = await (await call('fiscal', `/inspections/${insp.id}/records`, { method: 'POST', body: { bedId: beds[0].id, foundStatus: other, observation: 'teste' } })).json();
  assert.equal(rec.divergent, true);
  // outro fiscal não enxerga
  assert.equal((await call('fiscal2', `/inspections/${insp.id}`)).status, 404);
  const fin = await (await call('fiscal', `/inspections/${insp.id}/finalize`, { method: 'POST', body: { notes: 'ok' } })).json();
  assert.equal(fin.status, 'finalizada');
  // não altera depois de finalizada
  assert.equal((await call('fiscal', `/inspections/${insp.id}/records`, { method: 'POST', body: { bedId: beds[1].id, foundStatus: 'ocupado' } })).status, 409);
  const pdf = await call('fiscal', `/inspections/${insp.id}/pdf`);
  assert.equal(pdf.status, 200);
  const buf = Buffer.from(await pdf.arrayBuffer());
  assert.equal(buf.subarray(0, 5).toString(), '%PDF-');
  assert.ok(buf.length > 2000);
  assert.equal((await call('consulta', `/inspections/${insp.id}/pdf`)).status, 403);
  // o sistema NÃO altera o status do leito (somente leitura em relação ao GMUS)
  const after = await (await call('fiscal', `/units/beds?unitId=${h.id}`)).json();
  assert.equal(after.find((b) => b.id === beds[0].id).status, beds[0].status);
});

test('relatórios: filtros, PDF consolidado e Excel', async () => {
  const r = await (await call('gestor', '/reports/inspections?bedStatus=ocupado')).json();
  assert.ok(r.summary.inspections > 0);
  const x = await call('gestor', '/reports/export?format=xlsx');
  assert.equal(x.status, 200);
  assert.equal(Buffer.from(await x.arrayBuffer()).subarray(0, 2).toString(), 'PK');
  const p = await call('gestor', '/reports/export?format=pdf');
  assert.equal(Buffer.from(await p.arrayBuffer()).subarray(0, 5).toString(), '%PDF-');
  // fiscal vê só as próprias
  const f = await (await call('fiscal2', '/reports/inspections')).json();
  assert.ok(f.items.every((i) => i.fiscalName === 'Fiscal Demo Dois'));
});

test('importação CSV: dedup, rejeita linhas ruins e descarta colunas pessoais', async () => {
  const csv = 'unidade;setor;quarto;leito;situacao;paciente;cpf\nHMA;Clínica Médica;101;01;ocupado;Fulano;000\nHMA;Clínica Médica;101;01;ocupado;Fulano;000\nXXX;Setor;1;1;ocupado;a;b\nHMA;Clínica Médica;101;02;inexistente;a;b\n';
  const body = { filename: 'teste.csv', contentBase64: Buffer.from(csv).toString('base64') };
  const prev = await (await call('admin', '/integration/import', { method: 'POST', body: { ...body, dryRun: true } })).json();
  assert.deepEqual(prev.ignoredPersonal.sort(), ['cpf', 'paciente']);
  assert.equal(prev.rejected, 2);
  const r1 = await (await call('admin', '/integration/import', { method: 'POST', body })).json();
  assert.equal(r1.rejected, 2);
  assert.ok(r1.duplicates >= 1);
  const r2 = await (await call('admin', '/integration/import', { method: 'POST', body })).json();
  assert.equal(r2.skipped, true); // mesmo arquivo → não reprocessa
  const log = JSON.stringify(await (await call('admin', '/integration/log')).json());
  assert.ok(!log.includes('Fulano'));
});

test('integração: demo não finge ser real; REST exige HTTPS e credencial', async () => {
  const t = await (await call('admin', '/integration/test', { method: 'POST' })).json();
  assert.match(t.message, /demonstra/i);
  assert.equal((await call('admin', '/integration', { method: 'PUT', body: { baseUrl: 'http://inseguro' } })).status, 400);
  const s = await (await call('admin', '/integration/sync', { method: 'POST' })).json();
  assert.equal(s.ok, true); assert.equal(s.mode, 'demo');
  await call('admin', '/integration', { method: 'PUT', body: { mode: 'rest', baseUrl: 'https://gmus.exemplo.invalid' } });
  const t2 = await (await call('admin', '/integration/test', { method: 'POST' })).json();
  assert.equal(t2.ok, false);
  await call('admin', '/integration', { method: 'PUT', body: { mode: 'demo', baseUrl: '' } });
  const cfg = await (await call('admin', '/integration', { method: 'PUT', body: { entities: { pacientes: true } } })).json();
  assert.equal(cfg.entities.pacientes, false);
});

test('IA: responde indicadores e recusa pacientes/alterações', async () => {
  const ok = await (await call('gestor', '/ai/ask', { method: 'POST', body: { question: 'Quais unidades têm tendência de alta?' } })).json();
  assert.equal(ok.topic, 'tendencias');
  const p = await (await call('gestor', '/ai/ask', { method: 'POST', body: { question: 'Qual o diagnóstico do paciente do leito 101?' } })).json();
  assert.equal(p.refused, true);
  const w = await (await call('gestor', '/ai/ask', { method: 'POST', body: { question: 'Altere o leito 101 para disponível no GMUS' } })).json();
  assert.equal(w.refused, true);
  const o = await (await call('gestor', '/ai/overview')).json();
  assert.ok(o.inconsistencies.length > 0);
});

test('usuários: política de senha, último admin e auditoria', async () => {
  assert.equal((await call('admin', '/admin/users', { method: 'POST', body: { name: 'X', email: 'x@y.com', role: 'fiscal', password: 'fraca' } })).status, 400);
  const c = await call('admin', '/admin/users', { method: 'POST', body: { name: 'Novo', email: 'novo@sigrus.demo', role: 'consulta', password: 'Forte@Senha123' } });
  assert.equal(c.status, 201);
  const users = await (await call('admin', '/admin/users')).json();
  const adm = users.find((u) => u.role === 'administrador');
  assert.equal((await call('admin', `/admin/users/${adm.id}`, { method: 'PATCH', body: { active: false } })).status, 400);
  const log = await (await call('admin', '/admin/audit')).json();
  assert.ok(log.some((a) => a.action === 'usuario.criar'));
  assert.ok(log.some((a) => a.action === 'acesso.negado'));
});

test('logout invalida a sessão', async () => {
  assert.equal((await call('fiscal2', '/auth/logout', { method: 'POST' })).status, 200);
  assert.equal((await call('fiscal2', '/dashboard')).status, 401);
});
