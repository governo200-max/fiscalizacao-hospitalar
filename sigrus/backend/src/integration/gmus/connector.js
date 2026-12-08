// Contrato que qualquer origem de dados do GMUS precisa cumprir.
// Hoje há duas implementações: DemoConnector (dados fictícios) e RestConnector (esqueleto não homologado).
export class GmusConnector {
  /** @returns {Promise<{ok:boolean, message:string, latencyMs?:number}>} */
  async testConnection() { throw new Error('não implementado'); }
  /** @returns {Promise<Array<{externalId?,unidade,setor,quarto,leito,situacao,atualizadoEm}>>} */
  async fetchBeds() { throw new Error('não implementado'); }
}
