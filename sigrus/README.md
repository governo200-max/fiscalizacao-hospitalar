# SIGRUS — Sistema Integrado de Gestão de Relatórios e Unidades de Saúde

Plataforma **complementar ao GMUS** para a Prefeitura de Rondonópolis–MT: fiscalização hospitalar em campo,
mapa de leitos, relatórios (PDF/Excel), indicadores, assistente analítico e módulo de integração.
Não substitui o GMUS e **não grava nada nele**.

> **Estado atual: demonstração funcional com dados 100% fictícios.** Não há conexão real com o GMUS
> (faltam credenciais, documentação e autorização do fornecedor). Veja `docs/INTEGRACAO_GMUS.md`.

## Rodar

```bash
cd backend  && npm install && cd ../frontend && npm install && npm run build   # uma vez
cd ../backend && npm start            # http://localhost:4000  (serve API + frontend)
# desenvolvimento com hot reload: backend `npm run dev` (porta 4000) e frontend `npm run dev` (porta 5173)
cd backend && npm test                # 11 testes de API (RBAC, fiscalização, PDF, importação, IA…)
```

Contas de demonstração (senha `Sigrus@Demo2026`): `admin@`, `gestor@`, `fiscal@`, `fiscal2@`, `consulta@` + `sigrus.demo`.

## Arquitetura

| Camada | Pasta | Tecnologia |
|---|---|---|
| Frontend | `frontend/` | React + Vite (SPA responsiva; gráficos SVG próprios) |
| Backend / API REST | `backend/src` | Node.js + Express, JWT, RBAC, PDFKit, ExcelJS |
| Integração GMUS | `backend/src/integration/gmus` | conectores (`demo`, `rest`), importação CSV/XLSX, sincronização |
| Banco | `database/schema.sql` | PostgreSQL 14+ (validado no PG 16) |

**Limitação importante:** o demonstrativo guarda os dados **em memória** (reiniciar zera). O esquema PostgreSQL
já está pronto e validado, mas a camada `backend/src/store.js` ainda precisa ser trocada por repositórios SQL
(`DATABASE_URL`) antes de uso real.

## Módulos
Painel · Leitos · Fiscalização (mobile) · Relatórios · Assistente IA · Integração GMUS · Usuários · Segurança/auditoria.

## Segurança/LGPD
Veja `docs/SEGURANCA_LGPD.md` (o que está implementado no código × o que depende da infraestrutura da Prefeitura).

## Identidade visual
Paleta: verde `#183630`, bege `#E3DAC9`, dourado `#E5C690`. A logo (`frontend/public/logo.png`) foi extraída
da imagem de referência; substitua pelo arquivo oficial se houver.
