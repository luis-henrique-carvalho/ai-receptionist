CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- Tabelas de identidade do Better Auth
CREATE TABLE IF NOT EXISTS "user" (
  "id" text PRIMARY KEY NOT NULL,
  "name" text NOT NULL,
  "email" text NOT NULL UNIQUE,
  "email_verified" boolean NOT NULL DEFAULT false,
  "image" text,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "session" (
  "id" text PRIMARY KEY NOT NULL,
  "expires_at" timestamptz NOT NULL,
  "token" text NOT NULL UNIQUE,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  "ip_address" text,
  "user_agent" text,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS "session_user_id_idx" ON "session" ("user_id");

CREATE TABLE IF NOT EXISTS "account" (
  "id" text PRIMARY KEY NOT NULL,
  "account_id" text NOT NULL,
  "provider_id" text NOT NULL,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "access_token" text,
  "refresh_token" text,
  "id_token" text,
  "access_token_expires_at" timestamptz,
  "refresh_token_expires_at" timestamptz,
  "scope" text,
  "password" text,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "account_user_id_idx" ON "account" ("user_id");

CREATE TABLE IF NOT EXISTS "verification" (
  "id" text PRIMARY KEY NOT NULL,
  "identifier" text NOT NULL,
  "value" text NOT NULL,
  "expires_at" timestamptz NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "verification_identifier_idx" ON "verification" ("identifier");

-- Tabelas de dominio
CREATE TABLE IF NOT EXISTS "estabelecimentos" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "slug" text NOT NULL UNIQUE,
  "nome" text NOT NULL,
  "fuso_horario" text NOT NULL DEFAULT 'America/Sao_Paulo',
  "criado_em" timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "vinculos_estabelecimento" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "estabelecimento_id" uuid NOT NULL REFERENCES "estabelecimentos"("id") ON DELETE CASCADE,
  "papel" text NOT NULL DEFAULT 'responsavel',
  "criado_em" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "vinculos_user_estabelecimento_unique" UNIQUE ("user_id", "estabelecimento_id")
);

CREATE TABLE IF NOT EXISTS "servicos" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "estabelecimento_id" uuid NOT NULL REFERENCES "estabelecimentos"("id") ON DELETE CASCADE,
  "nome" text NOT NULL,
  "descricao" text NOT NULL DEFAULT '',
  "preco_centavos" integer NOT NULL,
  "duracao_minutos" integer NOT NULL,
  "ativo" boolean NOT NULL DEFAULT true,
  "atualizado_em" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "servicos_estabelecimento_id_unique" UNIQUE ("estabelecimento_id", "id"),
  CONSTRAINT "servicos_preco_non_negative" CHECK ("preco_centavos" >= 0),
  CONSTRAINT "servicos_duracao_positive" CHECK ("duracao_minutos" > 0)
);

CREATE TABLE IF NOT EXISTS "profissionais" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "estabelecimento_id" uuid NOT NULL REFERENCES "estabelecimentos"("id") ON DELETE CASCADE,
  "nome" text NOT NULL,
  "ativa" boolean NOT NULL DEFAULT true,
  "criado_em" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "profissionais_estabelecimento_id_unique" UNIQUE ("estabelecimento_id", "id")
);

CREATE TABLE IF NOT EXISTS "profissionais_servicos" (
  "estabelecimento_id" uuid NOT NULL,
  "profissional_id" uuid NOT NULL,
  "servico_id" uuid NOT NULL,
  CONSTRAINT "profissionais_servicos_pk" PRIMARY KEY ("estabelecimento_id", "profissional_id", "servico_id"),
  CONSTRAINT "profissionais_servicos_profissional_fk" FOREIGN KEY ("estabelecimento_id", "profissional_id")
    REFERENCES "profissionais"("estabelecimento_id", "id") ON DELETE CASCADE,
  CONSTRAINT "profissionais_servicos_servico_fk" FOREIGN KEY ("estabelecimento_id", "servico_id")
    REFERENCES "servicos"("estabelecimento_id", "id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "disponibilidades_profissional" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "estabelecimento_id" uuid NOT NULL,
  "profissional_id" uuid NOT NULL,
  "dia_semana" integer NOT NULL,
  "hora_inicio" text NOT NULL,
  "hora_fim" text NOT NULL,
  CONSTRAINT "disponibilidades_profissional_fk" FOREIGN KEY ("estabelecimento_id", "profissional_id")
    REFERENCES "profissionais"("estabelecimento_id", "id") ON DELETE CASCADE,
  CONSTRAINT "disponibilidades_dia_semana_range" CHECK ("dia_semana" BETWEEN 0 AND 6)
);

CREATE TABLE IF NOT EXISTS "conversas" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "estabelecimento_id" uuid NOT NULL REFERENCES "estabelecimentos"("id") ON DELETE CASCADE,
  "preferencias" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "versao" integer NOT NULL DEFAULT 1,
  "criada_em" timestamptz NOT NULL DEFAULT now(),
  "atualizada_em" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "conversas_estabelecimento_id_unique" UNIQUE ("estabelecimento_id", "id")
);

CREATE TABLE IF NOT EXISTS "mensagens" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "conversa_id" uuid NOT NULL,
  "estabelecimento_id" uuid NOT NULL,
  "papel" text NOT NULL,
  "conteudo" text NOT NULL,
  "ofertas_ids" jsonb DEFAULT NULL,
  "rastro" jsonb DEFAULT NULL,
  "criada_em" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "mensagens_conversa_fk" FOREIGN KEY ("estabelecimento_id", "conversa_id")
    REFERENCES "conversas"("estabelecimento_id", "id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "ofertas_horario" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "conversa_id" uuid NOT NULL,
  "estabelecimento_id" uuid NOT NULL,
  "servico_id" uuid NOT NULL,
  "profissional_id" uuid NOT NULL,
  "inicio" timestamptz NOT NULL,
  "fim" timestamptz NOT NULL,
  "preco_centavos_apresentado" integer NOT NULL,
  "duracao_minutos_apresentada" integer NOT NULL,
  "versao_conversa" integer NOT NULL,
  "status" text NOT NULL DEFAULT 'ativa',
  "motivo_invalidacao" text,
  "criada_em" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "ofertas_estabelecimento_id_unique" UNIQUE ("estabelecimento_id", "id"),
  CONSTRAINT "ofertas_conversa_fk" FOREIGN KEY ("estabelecimento_id", "conversa_id")
    REFERENCES "conversas"("estabelecimento_id", "id") ON DELETE CASCADE,
  CONSTRAINT "ofertas_servico_fk" FOREIGN KEY ("estabelecimento_id", "servico_id")
    REFERENCES "servicos"("estabelecimento_id", "id"),
  CONSTRAINT "ofertas_profissional_fk" FOREIGN KEY ("estabelecimento_id", "profissional_id")
    REFERENCES "profissionais"("estabelecimento_id", "id"),
  CONSTRAINT "ofertas_intervalo_valido" CHECK ("fim" > "inicio")
);

CREATE TABLE IF NOT EXISTS "reservas" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "estabelecimento_id" uuid NOT NULL,
  "oferta_id" uuid NOT NULL,
  "conversa_id" uuid NOT NULL,
  "servico_id" uuid NOT NULL,
  "profissional_id" uuid NOT NULL,
  "cliente_nome" text NOT NULL DEFAULT 'Cliente do chat',
  "inicio" timestamptz NOT NULL,
  "fim" timestamptz NOT NULL,
  "intervalo" tstzrange GENERATED ALWAYS AS (tstzrange("inicio", "fim", '[)')) STORED NOT NULL,
  "preco_centavos_confirmado" integer NOT NULL,
  "duracao_minutos_confirmada" integer NOT NULL,
  "status" text NOT NULL DEFAULT 'confirmada',
  "criada_em" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "reservas_oferta_unique" UNIQUE ("oferta_id"),
  CONSTRAINT "reservas_oferta_fk" FOREIGN KEY ("estabelecimento_id", "oferta_id")
    REFERENCES "ofertas_horario"("estabelecimento_id", "id"),
  CONSTRAINT "reservas_conversa_fk" FOREIGN KEY ("estabelecimento_id", "conversa_id")
    REFERENCES "conversas"("estabelecimento_id", "id"),
  CONSTRAINT "reservas_servico_fk" FOREIGN KEY ("estabelecimento_id", "servico_id")
    REFERENCES "servicos"("estabelecimento_id", "id"),
  CONSTRAINT "reservas_profissional_fk" FOREIGN KEY ("estabelecimento_id", "profissional_id")
    REFERENCES "profissionais"("estabelecimento_id", "id"),
  CONSTRAINT "reservas_intervalo_valido" CHECK ("fim" > "inicio"),
  CONSTRAINT "reservas_sem_sobreposicao" EXCLUDE USING gist (
    "estabelecimento_id" WITH =,
    "profissional_id" WITH =,
    "intervalo" WITH &&
  ) WHERE ("status" = 'confirmada')
);

CREATE INDEX IF NOT EXISTS "ofertas_conversa_status_idx" ON "ofertas_horario" ("conversa_id", "status");
CREATE INDEX IF NOT EXISTS "reservas_estabelecimento_inicio_idx" ON "reservas" ("estabelecimento_id", "inicio");
