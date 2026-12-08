# Integração com o GMUS

## O que existe hoje
- `DemoConnector`: reemite um censo fictício (e troca 2 leitos a cada execução para mostrar atualização/deduplicação). **Não fala com o GMUS.**
- `RestConnector`: esqueleto de API REST (HTTPS obrigatório, Bearer/X-API-Key, timeout 15 s, credencial cifrada AES-256-GCM).
  **Não homologado** — o formato `{ items: [...] }` é uma suposição; ajuste `mapItem` e os endpoints quando houver documentação.
- Importação CSV/XLSX: pré-visualização antes de gravar, deduplicação por código do leito, bloqueio do mesmo arquivo (SHA-256),
  descarte automático de colunas com dados pessoais (paciente, CPF, prontuário, CID…).
- Registro de cada tentativa (sucesso, aviso, erro), data/hora da última sincronização, entidades configuráveis
  (`pacientes` sempre desativado).
- O agendador automático só liga com modo API + URL + credencial; nunca agenda uma “sincronização de mentira”.

## O que falta (depende de terceiros)
1. Ofício da Secretaria de Saúde ao fornecedor do GMUS solicitando API/exportação oficial.
2. Documentação, ambiente de homologação e credencial **somente leitura**.
3. Parecer jurídico/LGPD sobre os campos autorizados.
4. Ajuste do `restConnector.js` e homologação.
