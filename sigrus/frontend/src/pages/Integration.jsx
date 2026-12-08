import React, { useEffect, useRef, useState } from 'react';
import { api, fmtDateTime, ago } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Card, PageHead, Loading, ErrorBox, Pill, Icon, Empty } from '../components/ui.jsx';

const STATUS_TXT = { demonstracao: ['gold', 'Modo demonstração'], nao_configurado: ['warn', 'Não configurado'], configurado: ['ok', 'Configurado'], erro: ['bad', 'Com erro'] };
const toB64 = (file) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(file); });

export default function Integration() {
  const { can, demo } = useAuth(); const edit = can('integracao:configurar');
  const [cfg, setCfg] = useState(null); const [form, setForm] = useState(null); const [log, setLog] = useState([]); const [err, setErr] = useState(''); const [msg, setMsg] = useState('');
  const [createUnits, setCreateUnits] = useState(false); const [busy, setBusy] = useState(''); const [prev, setPrev] = useState(null); const [file, setFile] = useState(null); const fileRef = useRef();
  const load = async () => { const [c, l] = await Promise.all([api.get('/integration'), api.get('/integration/log')]); setCfg(c); setForm({ ...c, secret: '' }); setLog(l); };
  useEffect(() => { load().catch((e) => setErr(e.message)); }, []);
  if (!cfg) return err ? <ErrorBox error={err} /> : <Loading />;
  const run = (k, fn) => async () => { setBusy(k); setErr(''); setMsg(''); try { await fn(); await load(); } catch (e) { setErr(e.message); } finally { setBusy(''); } };
  const [tone, label] = STATUS_TXT[cfg.status];
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const save = run('save', async () => { await api.put('/integration', { mode: form.mode, baseUrl: form.baseUrl, authType: form.authType, secret: form.secret, autoSync: form.autoSync, intervalMin: Number(form.intervalMin), entities: form.entities, endpoints: form.endpoints }); setMsg('Configuração salva.'); });
  const test = run('test', async () => { const r = await api.post('/integration/test'); setMsg((r.ok ? '✓ ' : '✗ ') + r.message); });
  const sync = run('sync', async () => { const r = await api.post('/integration/sync'); setMsg(`${r.ok ? '✓' : '✗'} ${r.message}`); });
  const pick = async (e) => {
    const f = e.target.files?.[0]; if (!f) return; setFile(f); setPrev(null); setErr('');
    try { setPrev(await api.post('/integration/import', { filename: f.name, contentBase64: await toB64(f), dryRun: true, createUnits })); } catch (x) { setErr(x.message); }
  };
  const doImport = run('imp', async () => { const r = await api.post('/integration/import', { filename: file.name, contentBase64: await toB64(file), createUnits }); setMsg(r.message); setPrev(null); setFile(null); if (fileRef.current) fileRef.current.value = ''; });
  return (
    <>
      <PageHead title="Integração GMUS" sub="Conexão oficial, sincronização e importação autorizada" actions={<Pill tone={tone}>{label}</Pill>} />
      {cfg.mode === 'demo' && (
        <div className="alert alert-demo" style={{ marginBottom: 18 }}>
          <b>Nenhuma conexão real com o GMUS está ativa.</b> Os dados exibidos no sistema são fictícios. A integração está preparada, mas depende de <b>credenciais, documentação técnica e autorização formal do fornecedor do GMUS</b>. O botão “Sincronizar” abaixo executa apenas uma simulação local de demonstração.
        </div>
      )}
      <ErrorBox error={err} />{msg && <div className="alert alert-info" role="status" style={{ margin: '0 0 14px' }}>{msg}</div>}

      <div className="grid g-2" style={{ marginBottom: 18 }}>
        <Card title="Estado da sincronização" className="stack">
          <div className="row"><div className="grow"><div className="muted small">Última sincronização</div><b style={{ fontSize: 18 }}>{cfg.lastSyncAt ? fmtDateTime(cfg.lastSyncAt) : 'Nunca sincronizado'}</b> {cfg.lastSyncAt && <span className="muted small">({ago(cfg.lastSyncAt)})</span>}</div>
            <div><div className="muted small">Resultado</div>{cfg.lastSyncStatus ? <Pill tone={cfg.lastSyncStatus === 'ok' ? 'ok' : 'bad'}>{cfg.lastSyncStatus === 'ok' ? 'Sucesso' : 'Erro'}</Pill> : '—'}</div></div>
          <div className="muted small">Origem dos leitos atuais: {Object.entries(cfg.sourceCount).map(([k, v]) => `${k} (${v})`).join(' · ')}</div>
          {edit && <div className="row"><button className="btn" disabled={!!busy} onClick={test}>Testar conexão</button><button className="btn gold" disabled={!!busy} onClick={sync}><Icon name="sync" /> {cfg.mode === 'demo' ? 'Sincronizar (demonstração)' : 'Sincronizar agora'}</button></div>}
        </Card>
        <Card title="Para integrar de verdade" className="stack">
          <ol style={{ margin: 0, paddingLeft: 20 }} className="stack">
            <li>Formalizar a solicitação ao fornecedor do GMUS (ofício da Secretaria de Saúde).</li>
            <li>Obter a documentação da API (endpoints, formato, limites) e credenciais de serviço com perfil somente leitura.</li>
            <li>Confirmar a base legal/LGPD e os campos autorizados (sem dados de pacientes).</li>
            <li>Ajustar o mapeamento em <code>integration/gmus/restConnector.js</code> e homologar em ambiente de teste.</li>
          </ol>
          <div className="muted small">Alternativa imediata: importação de CSV/Excel exportado do GMUS por servidor autorizado.</div>
        </Card>
      </div>

      <Card title="Configuração da conexão" className="stack">
        <fieldset disabled={!edit} style={{ border: 0, padding: 0, margin: 0 }} className="stack">
          <div className="form-grid">
            <label className="f">Modo<select value={form.mode} onChange={set('mode')}>{demo && <option value="demo">Demonstração (dados fictícios)</option>}<option value="rest">API REST do GMUS</option></select></label>
            <label className="f">URL base da API (HTTPS)<input type="url" placeholder="https://…" value={form.baseUrl} onChange={set('baseUrl')} /></label>
            <label className="f">Autenticação<select value={form.authType} onChange={set('authType')}><option value="bearer">Bearer token</option><option value="apikey">Chave de API (X-API-Key)</option></select></label>
            <label className="f">Credencial {cfg.hasSecret && <span>(salva: {cfg.secretHint})</span>}<input type="password" autoComplete="off" placeholder={cfg.hasSecret ? 'deixe vazio para manter' : 'cole a credencial'} value={form.secret} onChange={set('secret')} /></label>
            <label className="f">Intervalo (min)<input type="number" min="5" max="1440" value={form.intervalMin} onChange={set('intervalMin')} /></label>
          </div>
          <label className="switch"><input type="checkbox" checked={form.autoSync} onChange={set('autoSync')} /> Sincronização automática (só executa com modo API, URL e credencial válidos)</label>
          <div><div className="muted small" style={{ marginBottom: 6 }}>Informações que podem ser sincronizadas</div>
            <div className="row" style={{ gap: 18 }}>{Object.keys(form.entities).map((k) => <label key={k} className="check"><input type="checkbox" checked={form.entities[k]} disabled={k === 'pacientes'} onChange={(e) => setForm({ ...form, entities: { ...form.entities, [k]: e.target.checked } })} />{{ pacientes: 'pacientes (bloqueado — exige autorização específica)', ocupacao: 'ocupação', unidades: 'unidades', setores: 'setores', leitos: 'leitos' }[k]}</label>)}</div></div>
          <div className="form-grid">{Object.keys(form.endpoints).map((k) => <label className="f" key={k}>Endpoint “{k}”<input type="text" value={form.endpoints[k]} onChange={(e) => setForm({ ...form, endpoints: { ...form.endpoints, [k]: e.target.value } })} /></label>)}</div>
          {edit && <div><button type="button" className="btn" disabled={!!busy} onClick={save}>Salvar configuração</button></div>}
        </fieldset>
        {!edit && <p className="muted small" style={{ margin: 0 }}>Somente administradores alteram a configuração.</p>}
        <p className="muted small" style={{ margin: 0 }}>A credencial é cifrada (AES-256-GCM) antes de ser armazenada e nunca é exibida de volta.</p>
      </Card>

      {edit && (
        <Card title="Importação alternativa (CSV ou Excel)" className="stack" >
          <p className="muted" style={{ margin: 0 }}>Colunas: unidade, setor, quarto, leito, situacao, atualizado_em. Colunas com dados pessoais (paciente, CPF, prontuário…) são <b>descartadas automaticamente</b>. Registros repetidos são ignorados e o mesmo arquivo não é importado duas vezes.</p>
          <label className="check"><input type="checkbox" checked={createUnits} onChange={(e) => { setCreateUnits(e.target.checked); setPrev(null); if (fileRef.current) fileRef.current.value = ''; }} /> Cadastrar automaticamente unidades que ainda não existem no SIGRUS (na primeira carga, marque esta opção)</label>
          <div className="row"><input ref={fileRef} type="file" accept=".csv,.xlsx,.txt" onChange={pick} /><button className="btn line sm" onClick={() => api.download('/integration/template.csv', 'modelo-importacao-leitos.csv')}>Baixar modelo</button></div>
          {prev && (
            <div className="alert alert-info stack" style={{ gap: 8 }}>
              <b>Pré-visualização (nada foi gravado ainda)</b>
              <div>{prev.rows} linhas → {prev.inserted} novos · {prev.updated} atualizados · {prev.duplicates} sem alteração · {prev.rejected} rejeitados</div>
              {prev.ignoredPersonal?.length > 0 && <div>🔒 Colunas descartadas por conterem dados pessoais: <b>{prev.ignoredPersonal.join(', ')}</b></div>}
              {prev.errors?.length > 0 && <ul style={{ margin: 0, paddingLeft: 18 }}>{prev.errors.slice(0, 6).map((e, i) => <li key={i}>{e}</li>)}</ul>}
              <div><button className="btn" disabled={!!busy} onClick={doImport}>Confirmar importação</button></div>
            </div>
          )}
        </Card>
      )}

      <Card title="Registro de sincronizações, erros e tentativas" pad={false}>
        <div className="table-wrap" style={{ marginTop: 8 }}><table className="t"><thead><tr><th>Quando</th><th>Tipo</th><th>Modo</th><th>Resultado</th><th>Detalhe</th></tr></thead>
          <tbody>{log.map((l) => <tr key={l.id}><td className="nowrap">{fmtDateTime(l.at)}</td><td>{l.trigger}</td><td>{l.mode}</td><td><Pill tone={l.level === 'erro' ? 'bad' : l.level === 'aviso' ? 'warn' : 'ok'}>{l.level}</Pill></td><td>{l.message}{l.file ? ` (${l.file})` : ''}</td></tr>)}</tbody></table>
          {log.length === 0 && <Empty>Nenhum evento ainda.</Empty>}</div>
      </Card>
    </>
  );
}
