-- SIGRUS — Esquema RELACIONAL de referência (PostgreSQL 14+), para relatórios/BI e evolução futura.
-- ATENÇÃO: hoje o app grava na tabela `sigrus_entidades` (criada automaticamente, ver backend/src/persistence.js).
-- Este arquivo NÃO é aplicado pelo app.
-- O demonstrativo roda em memória com dados fictícios; este esquema é o alvo da persistência real.
-- Premissas LGPD: NÃO há tabelas de pacientes. Leitos guardam apenas situação operacional.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TYPE perfil_usuario   AS ENUM ('administrador', 'gestor', 'fiscal', 'consulta');
CREATE TYPE tipo_unidade     AS ENUM ('hospital', 'upa', 'ubs');
CREATE TYPE situacao_leito   AS ENUM ('disponivel', 'ocupado', 'bloqueado', 'manutencao');
CREATE TYPE status_fiscalizacao AS ENUM ('em_andamento', 'finalizada');

CREATE TABLE usuarios (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome          TEXT NOT NULL,
  email         TEXT NOT NULL,
  matricula     TEXT,
  perfil        perfil_usuario NOT NULL,
  senha_hash    TEXT NOT NULL,                 -- bcrypt/argon2, nunca senha em claro
  ativo         BOOLEAN NOT NULL DEFAULT TRUE,
  pode_exportar BOOLEAN NOT NULL DEFAULT FALSE, -- autorização expressa p/ perfil "consulta"
  ultimo_acesso TIMESTAMPTZ,
  criado_em     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX usuarios_email_uq ON usuarios (lower(email));

CREATE TABLE unidades (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo      TEXT NOT NULL UNIQUE,
  nome        TEXT NOT NULL,
  tipo        tipo_unidade NOT NULL,
  cnes        TEXT,
  bairro      TEXT,
  id_externo  TEXT,                              -- identificador no GMUS
  ativo       BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE setores (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  unidade_id UUID NOT NULL REFERENCES unidades(id) ON DELETE CASCADE,
  nome       TEXT NOT NULL,
  UNIQUE (unidade_id, nome)
);

CREATE TABLE leitos (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  unidade_id     UUID NOT NULL REFERENCES unidades(id) ON DELETE CASCADE,
  setor_id       UUID NOT NULL REFERENCES setores(id) ON DELETE CASCADE,
  quarto         TEXT NOT NULL,
  rotulo         TEXT NOT NULL,                  -- "Leito 01"
  codigo         TEXT NOT NULL,                  -- UNIDADE-QUARTO-LEITO
  situacao       situacao_leito NOT NULL,
  situacao_desde TIMESTAMPTZ NOT NULL DEFAULT now(),
  origem         TEXT NOT NULL,                  -- 'GMUS (API)', 'Arquivo (x.csv)', ...
  atualizado_em  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (codigo)                                -- evita duplicidade na sincronização/importação
);
CREATE INDEX leitos_unidade_situacao_ix ON leitos (unidade_id, situacao);

CREATE TABLE ocupacao_diaria (
  data       DATE NOT NULL,
  unidade_id UUID NOT NULL REFERENCES unidades(id) ON DELETE CASCADE,
  ocupados   INT NOT NULL, disponiveis INT NOT NULL, bloqueados INT NOT NULL, manutencao INT NOT NULL,
  PRIMARY KEY (data, unidade_id)
);

CREATE TABLE fiscalizacoes (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo        TEXT NOT NULL UNIQUE,            -- FIS-2026-0001
  unidade_id    UUID NOT NULL REFERENCES unidades(id),
  tipo          TEXT NOT NULL,
  fiscal_id     UUID NOT NULL REFERENCES usuarios(id),
  status        status_fiscalizacao NOT NULL DEFAULT 'em_andamento',
  iniciada_em   TIMESTAMPTZ NOT NULL DEFAULT now(),
  finalizada_em TIMESTAMPTZ,
  observacoes   TEXT,
  assinatura_nome TEXT, assinatura_em TIMESTAMPTZ
);
CREATE INDEX fiscalizacoes_unidade_ix ON fiscalizacoes (unidade_id, iniciada_em DESC);

CREATE TABLE fiscalizacao_registros (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  fiscalizacao_id   UUID NOT NULL REFERENCES fiscalizacoes(id) ON DELETE CASCADE,
  leito_id          UUID NOT NULL REFERENCES leitos(id),
  situacao_sistema  situacao_leito NOT NULL,     -- foto do que o sistema dizia no momento
  situacao_encontrada situacao_leito NOT NULL,
  divergente        BOOLEAN GENERATED ALWAYS AS (situacao_sistema <> situacao_encontrada) STORED,
  identificacao_ok  BOOLEAN NOT NULL DEFAULT TRUE,
  observacao        TEXT,
  registrado_em     TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (fiscalizacao_id, leito_id)
);

CREATE TABLE fiscalizacao_fotos (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  registro_id UUID NOT NULL REFERENCES fiscalizacao_registros(id) ON DELETE CASCADE,
  arquivo     BYTEA NOT NULL,                    -- ou referência a armazenamento de objetos
  mime        TEXT NOT NULL CHECK (mime IN ('image/jpeg','image/png')),
  autorizada  BOOLEAN NOT NULL CHECK (autorizada),  -- só se grava foto com autorização
  criada_em   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE fiscalizacao_historico (
  id              BIGSERIAL PRIMARY KEY,
  fiscalizacao_id UUID NOT NULL REFERENCES fiscalizacoes(id) ON DELETE CASCADE,
  em              TIMESTAMPTZ NOT NULL DEFAULT now(),
  usuario_id      UUID REFERENCES usuarios(id),
  acao            TEXT NOT NULL
);

CREATE TABLE agenda_fiscalizacao (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  unidade_id UUID NOT NULL REFERENCES unidades(id),
  fiscal_id  UUID REFERENCES usuarios(id),
  tipo       TEXT NOT NULL,
  prazo      DATE NOT NULL,
  concluida  BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE relatorios_emitidos (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo       TEXT NOT NULL, formato TEXT NOT NULL CHECK (formato IN ('pdf','xlsx')),
  titulo     TEXT NOT NULL, filtros JSONB NOT NULL DEFAULT '{}',
  usuario_id UUID NOT NULL REFERENCES usuarios(id), emitido_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

/* ---- Integração GMUS ---- */
CREATE TABLE integracao_config (
  id            SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  modo          TEXT NOT NULL DEFAULT 'demo' CHECK (modo IN ('demo','rest')),
  base_url      TEXT, tipo_auth TEXT NOT NULL DEFAULT 'bearer',
  segredo_cifrado TEXT,                          -- AES-256-GCM (chave fora do banco)
  sync_automatica BOOLEAN NOT NULL DEFAULT FALSE, intervalo_min INT NOT NULL DEFAULT 60,
  entidades     JSONB NOT NULL DEFAULT '{"unidades":true,"setores":true,"leitos":true,"ocupacao":true,"pacientes":false}',
  ultima_sync   TIMESTAMPTZ, ultima_sync_status TEXT,
  CHECK ((entidades->>'pacientes')::boolean IS NOT TRUE)   -- pacientes nunca sincronizam por padrão
);

CREATE TABLE integracao_log (
  id        BIGSERIAL PRIMARY KEY,
  em        TIMESTAMPTZ NOT NULL DEFAULT now(),
  gatilho   TEXT NOT NULL,                       -- manual | automatica | importacao | teste
  modo      TEXT NOT NULL, ok BOOLEAN NOT NULL, nivel TEXT NOT NULL,
  inseridos INT DEFAULT 0, atualizados INT DEFAULT 0, duplicados INT DEFAULT 0, rejeitados INT DEFAULT 0,
  arquivo   TEXT, arquivo_sha256 TEXT, mensagem TEXT, erros JSONB
);
CREATE UNIQUE INDEX integracao_arquivo_uq ON integracao_log (arquivo_sha256) WHERE gatilho = 'importacao' AND ok AND arquivo_sha256 IS NOT NULL;

/* ---- Segurança / LGPD ---- */
CREATE TABLE auditoria (
  id         BIGSERIAL PRIMARY KEY,
  em         TIMESTAMPTZ NOT NULL DEFAULT now(),
  usuario_id UUID REFERENCES usuarios(id), usuario_nome TEXT, perfil perfil_usuario, ip INET,
  acao       TEXT NOT NULL, detalhe TEXT, nivel TEXT NOT NULL DEFAULT 'info'
);
CREATE INDEX auditoria_em_ix ON auditoria (em DESC);

CREATE TABLE historico_acessos (
  id BIGSERIAL PRIMARY KEY, em TIMESTAMPTZ NOT NULL DEFAULT now(),
  tipo TEXT NOT NULL, usuario_id UUID REFERENCES usuarios(id), email TEXT, sucesso BOOLEAN NOT NULL, ip INET, user_agent TEXT
);

-- Trilha de auditoria append-only: ninguém (nem o app) altera ou apaga linhas, exceto o job de retenção.
CREATE OR REPLACE FUNCTION bloqueia_alteracao() RETURNS trigger AS $$
BEGIN
  IF current_user <> 'sigrus_retencao' THEN RAISE EXCEPTION 'Tabela % é append-only', TG_TABLE_NAME; END IF;
  RETURN OLD;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER auditoria_imutavel BEFORE UPDATE OR DELETE ON auditoria FOR EACH ROW EXECUTE FUNCTION bloqueia_alteracao();
CREATE TRIGGER acessos_imutavel   BEFORE UPDATE OR DELETE ON historico_acessos FOR EACH ROW EXECUTE FUNCTION bloqueia_alteracao();

/* ---- Política de retenção (executada por job periódico com o papel sigrus_retencao) ----
   DELETE FROM auditoria WHERE em < now() - interval '5 years';
   DELETE FROM historico_acessos WHERE em < now() - interval '1 year';        */
