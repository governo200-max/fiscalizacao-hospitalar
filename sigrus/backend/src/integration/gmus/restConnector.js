import { GmusConnector } from './connector.js';
import { decryptSecret } from '../../security.js';
import { validateBaseUrl, assertPublicOrPrivateHost } from './netguard.js';

/**
 * ESQUELETO de integração por API REST.
 * NÃO FOI HOMOLOGADO: o formato abaixo é uma suposição. Quando o fornecedor do GMUS
 * entregar a documentação, ajuste apenas `mapItem` e os caminhos em Integração > Endpoints.
 * Formato assumido: GET {baseUrl}{endpoint} → { items: [ { id, unidade, setor, quarto, leito, situacao, atualizadoEm } ] }
 */
export class RestConnector extends GmusConnector {
  constructor(cfg) { super(); this.cfg = cfg; }

  headers() {
    const h = { Accept: 'application/json' };
    if (!this.cfg.secretEnc) return h;
    const secret = decryptSecret(this.cfg.secretEnc);
    if (this.cfg.authType === 'apikey') h['X-API-Key'] = secret; else h.Authorization = `Bearer ${secret}`;
    return h;
  }

  assertSafeUrl() {
    const err = validateBaseUrl(this.cfg.baseUrl);
    if (err) throw new Error(err);
    return new URL(this.cfg.baseUrl);
  }

  async call(path) {
    const u = this.assertSafeUrl();
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 15_000);
    const t0 = Date.now();
    try {
      const target = new URL(path, u);
      if (target.origin !== u.origin) throw new Error('Endpoint fora do domínio configurado.');
      await assertPublicOrPrivateHost(target);
      const r = await fetch(target, { headers: this.headers(), signal: ctl.signal, redirect: 'error' }); // sem redirecionamentos
      if (!r.ok) throw new Error(`GMUS respondeu HTTP ${r.status}`);
      const text = await r.text();
      if (text.length > 20 * 1024 * 1024) throw new Error('Resposta grande demais.');
      return { json: JSON.parse(text), ms: Date.now() - t0 };
    } finally { clearTimeout(t); }
  }

  async testConnection() {
    if (!this.cfg.baseUrl) return { ok: false, message: 'URL da API não informada.' };
    if (!this.cfg.secretEnc) return { ok: false, message: 'Credencial não informada. Solicite ao fornecedor do GMUS.' };
    try { const { ms } = await this.call(this.cfg.endpoints.leitos || '/leitos'); return { ok: true, message: 'Conexão estabelecida.', latencyMs: ms }; }
    catch (e) { return { ok: false, message: `Falha na conexão: ${e.name === 'AbortError' ? 'tempo esgotado' : e.message}` }; }
  }

  mapItem(i) {
    return { externalId: i.id, unidade: i.unidade, setor: i.setor, quarto: i.quarto, leito: i.leito, situacao: i.situacao, atualizadoEm: i.atualizadoEm };
  }

  async fetchBeds() {
    const { json } = await this.call(this.cfg.endpoints.leitos || '/leitos');
    if (!Array.isArray(json?.items)) throw new Error('Resposta fora do formato esperado (campo "items").');
    return json.items.map((i) => this.mapItem(i));
  }
}
