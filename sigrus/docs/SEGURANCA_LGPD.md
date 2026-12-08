# Segurança e LGPD

| Requisito | Situação |
|---|---|
| Controle de acesso por perfil (RBAC) | **Implementado** (administrador, gestor, fiscal, consulta) e testado |
| Autenticação | **Implementado**: bcrypt (custo 12), política de senha, bloqueio por e-mail+IP após 5 tentativas (15 min) e bloqueio global contra ataque distribuído, troca obrigatória da senha provisória |
| Sessão com expiração automática | **Implementado**: inatividade no servidor e no navegador |
| Auditoria e histórico de acessos | **Implementado** (memória no demo; tabelas append-only em `schema.sql`) |
| Controle de exportação | **Implementado**: perfil “consulta” só com autorização; limite 40/hora; tudo auditado |
| Cabeçalhos de segurança | **Implementado**: Helmet/CSP, rate-limit, `no-store` nos arquivos gerados |
| Criptografia de segredos em repouso | **Implementado** (AES-256-GCM) |
| Criptografia em trânsito (TLS) | **Infraestrutura**: terminar TLS 1.2+ no proxy reverso da Prefeitura |
| Criptografia do banco | **Infraestrutura**: volume/disco cifrado e backups cifrados no PostgreSQL |
| Retenção | Política e rotina manual no demo; em produção, job com o papel `sigrus_retencao` |
| Dados de pacientes | **Não existem** no sistema (nem tabela); importação descarta colunas pessoais; fotos exigem autorização e alerta de não fotografar pacientes |
| Dados reais em demonstração | Nenhum |

Antes de produção: definir `JWT_SECRET` e `DATA_ENCRYPTION_KEY`
fortes, adotar MFA/SSO institucional se disponível, e passar por revisão de segurança independente.


## Teste de invasão interno (`backend/test/security.test.js`)

25 ataques automatizados, rodados a cada `npm test`. Na primeira rodada **12 falharam**; todos foram corrigidos:

| # | Falha encontrada | Correção |
|---|---|---|
| 1 | JWT vencia em 20 min mesmo com uso contínuo | JWT de 12 h + expiração por inatividade no servidor |
| 2 | Token não amarrava usuário à sessão | `sub` e `sid` precisam combinar; algoritmo fixo HS256 |
| 3 | Corpo de 12 MB aceito antes do login | 10 KB antes do login; 12 MB só para fotos/arquivos de quem autenticou; 200 KB nas demais rotas |
| 4 | JSON malformado → erro 500 | 400 |
| 5 | Perfil “consulta” via todos os relatórios | só com autorização expressa do administrador |
| 6 | Respostas da API sem `Cache-Control: no-store` | adicionado |
| 7 | Injeção de fórmula no Excel (`=HYPERLINK…`) | texto de usuário neutralizado nas planilhas e limpo na importação |
| 8 | Foto aceita só pelo cabeçalho `data:` | confere bytes reais JPEG/PNG |
| 9 | SSRF na URL do GMUS (localhost, 169.254.169.254, IP decimal, IPv6, DNS para loopback) | bloqueio na gravação e na chamada; sem redirecionamento; resposta limitada |
| 10 | Zip bomb em `.xlsx` | leitura do diretório do ZIP antes de abrir; limites de tamanho/razão/linhas |
| 11 | CSV importado gravava `=cmd…` | limpeza do texto |
| 12 | Trocar a senha não derrubava outras sessões | derruba; também ao redefinir senha, mudar perfil ou desativar |

Também mantidos e testados: JWT `alg=none`/forjado/expirado, token só no cabeçalho, força bruta com `X-Forwarded-For` falso,
enumeração de usuários, injeção SQL/NoSQL/protótipo, escalonamento de privilégio, mass assignment, IDOR entre fiscais, XSS armazenado,
CORS, path traversal, cabeçalhos de segurança.

**Dependências:** 0 vulnerabilidades no frontend; no backend restam 6 avisos *moderados* em `glob`/`minimatch` (dentro do `exceljs`),
usados só para montar pastas em ZIP — caminho que o SIGRUS não usa. Rode `npm audit` periodicamente.

### O que este teste NÃO cobre (faça antes de dados reais em larga escala)
- Segurança do Windows, do PostgreSQL e do Tailscale (patches, BitLocker, ACLs, senha do banco, acesso físico).
- Quem tiver o `.env` ou acesso administrativo ao PC controla o sistema: proteja-o.
- Sem MFA: se a Prefeitura tiver SSO/2º fator, vale integrar. O Tailscale já exige login do usuário no aparelho.
- O token fica em `sessionStorage`; a CSP bloqueia scripts externos, mas qualquer falha de XSS futura exporia o token.
- Revisão por um profissional de segurança independente é recomendada antes de abrir a todos os servidores.
