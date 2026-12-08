# Segurança e LGPD

| Requisito | Situação |
|---|---|
| Controle de acesso por perfil (RBAC) | **Implementado** (administrador, gestor, fiscal, consulta) e testado |
| Autenticação | **Implementado**: bcrypt, política de senha, bloqueio após 5 tentativas (15 min), JWT 20 min |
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

Antes de produção: trocar o armazenamento em memória por PostgreSQL, definir `JWT_SECRET` e `DATA_ENCRYPTION_KEY`
fortes, adotar MFA/SSO institucional se disponível, e passar por revisão de segurança independente.
