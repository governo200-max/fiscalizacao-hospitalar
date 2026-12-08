import { GmusConnector } from './connector.js';
import { store } from '../../store.js';

let tick = 0;
/** Origem FICTÍCIA: reemite o censo de demonstração. A cada execução altera 2 leitos
 *  para exibir como atualização/deduplicação funcionam. Não fala com o GMUS real. */
export class DemoConnector extends GmusConnector {
  async testConnection() {
    return { ok: true, message: 'Modo demonstração: nenhuma conexão real foi feita. Dados fictícios.', latencyMs: 0 };
  }
  async fetchBeds() {
    const unitName = (id) => store.units.find((u) => u.id === id)?.name;
    const rows = store.beds.map((b) => ({
      externalId: b.code, unidade: unitName(b.unitId), setor: b.sectorName, quarto: b.room,
      leito: b.label.replace(/\D/g, ''), situacao: b.status, atualizadoEm: new Date().toISOString(),
    }));
    tick++;
    const flip = { disponivel: 'ocupado', ocupado: 'disponivel' };
    for (const i of [(tick * 7) % rows.length, (tick * 13 + 5) % rows.length]) {
      if (flip[rows[i].situacao]) rows[i].situacao = flip[rows[i].situacao];
    }
    return rows;
  }
}
