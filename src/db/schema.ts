import {
  boolean,
  check,
  foreignKey,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export type PreferenciasConversa = {
  servicoId?: string;
  servicoNome?: string;
  profissionalId?: string;
  profissionalNome?: string;
  orcamentoMaxCentavos?: number;
  data?: string; // YYYY-MM-DD in estabelecimento timezone
  periodo?: "manha" | "tarde" | "noite" | "qualquer";
};

export type RastroTurno = {
  turnoId: string;
  modelo: string;
  provedor: string;
  latenciaMs: number;
  tokensEntrada?: number;
  tokensSaida?: number;
  custoEstimadoUsd?: number;
  ferramentas: Array<{
    nome: string;
    argumentos: unknown;
    resumoRetorno: unknown;
  }>;
  efeitoReserva?: "gravou" | "reutilizou" | "rejeitou" | "nenhum";
};

// Better Auth identity tables
export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  token: text("token").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
});

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// Domain tables
export const estabelecimentos = pgTable("estabelecimentos", {
  id: uuid("id").defaultRandom().primaryKey(),
  slug: text("slug").notNull().unique(),
  nome: text("nome").notNull(),
  fusoHorario: text("fuso_horario").notNull().default("America/Sao_Paulo"),
  criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
});

export const vinculosEstabelecimento = pgTable(
  "vinculos_estabelecimento",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    estabelecimentoId: uuid("estabelecimento_id")
      .notNull()
      .references(() => estabelecimentos.id, { onDelete: "cascade" }),
    papel: text("papel").notNull().default("responsavel"),
    criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("vinculos_user_estabelecimento_unique").on(t.userId, t.estabelecimentoId)],
);

export const servicos = pgTable(
  "servicos",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    estabelecimentoId: uuid("estabelecimento_id")
      .notNull()
      .references(() => estabelecimentos.id, { onDelete: "cascade" }),
    nome: text("nome").notNull(),
    descricao: text("descricao").notNull().default(""),
    precoCentavos: integer("preco_centavos").notNull(),
    duracaoMinutos: integer("duracao_minutos").notNull(),
    ativo: boolean("ativo").notNull().default(true),
    atualizadoEm: timestamp("atualizado_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("servicos_estabelecimento_id_unique").on(t.estabelecimentoId, t.id),
    check("servicos_preco_non_negative", sql`${t.precoCentavos} >= 0`),
    check("servicos_duracao_positive", sql`${t.duracaoMinutos} > 0`),
  ],
);

export const profissionais = pgTable(
  "profissionais",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    estabelecimentoId: uuid("estabelecimento_id")
      .notNull()
      .references(() => estabelecimentos.id, { onDelete: "cascade" }),
    nome: text("nome").notNull(),
    ativa: boolean("ativa").notNull().default(true),
    criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("profissionais_estabelecimento_id_unique").on(t.estabelecimentoId, t.id)],
);

export const profissionaisServicos = pgTable(
  "profissionais_servicos",
  {
    estabelecimentoId: uuid("estabelecimento_id").notNull(),
    profissionalId: uuid("profissional_id").notNull(),
    servicoId: uuid("servico_id").notNull(),
  },
  (t) => [
    primaryKey({
      name: "profissionais_servicos_pk",
      columns: [t.estabelecimentoId, t.profissionalId, t.servicoId],
    }),
    foreignKey({
      name: "profissionais_servicos_profissional_fk",
      columns: [t.estabelecimentoId, t.profissionalId],
      foreignColumns: [profissionais.estabelecimentoId, profissionais.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "profissionais_servicos_servico_fk",
      columns: [t.estabelecimentoId, t.servicoId],
      foreignColumns: [servicos.estabelecimentoId, servicos.id],
    }).onDelete("cascade"),
  ],
);

export const disponibilidadesProfissional = pgTable(
  "disponibilidades_profissional",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    estabelecimentoId: uuid("estabelecimento_id").notNull(),
    profissionalId: uuid("profissional_id").notNull(),
    diaSemana: integer("dia_semana").notNull(), // 0 (Dom) .. 6 (Sab)
    horaInicio: text("hora_inicio").notNull(), // HH:MM
    horaFim: text("hora_fim").notNull(), // HH:MM
  },
  (t) => [
    foreignKey({
      name: "disponibilidades_profissional_fk",
      columns: [t.estabelecimentoId, t.profissionalId],
      foreignColumns: [profissionais.estabelecimentoId, profissionais.id],
    }).onDelete("cascade"),
    check("disponibilidades_dia_semana_range", sql`${t.diaSemana} BETWEEN 0 AND 6`),
  ],
);

export const conversas = pgTable(
  "conversas",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    estabelecimentoId: uuid("estabelecimento_id")
      .notNull()
      .references(() => estabelecimentos.id, { onDelete: "cascade" }),
    preferencias: jsonb("preferencias").$type<PreferenciasConversa>().notNull().default({}),
    versao: integer("versao").notNull().default(1),
    criadaEm: timestamp("criada_em", { withTimezone: true }).notNull().defaultNow(),
    atualizadaEm: timestamp("atualizada_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("conversas_estabelecimento_id_unique").on(t.estabelecimentoId, t.id)],
);

export const mensagens = pgTable(
  "mensagens",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    conversaId: uuid("conversa_id").notNull(),
    estabelecimentoId: uuid("estabelecimento_id").notNull(),
    papel: text("papel").$type<"cliente" | "atendente">().notNull(),
    conteudo: text("conteudo").notNull(),
    ofertasIds: jsonb("ofertas_ids").$type<string[] | null>().default(null),
    rastro: jsonb("rastro").$type<RastroTurno | null>().default(null),
    criadaEm: timestamp("criada_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: "mensagens_conversa_fk",
      columns: [t.estabelecimentoId, t.conversaId],
      foreignColumns: [conversas.estabelecimentoId, conversas.id],
    }).onDelete("cascade"),
  ],
);

export const ofertasHorario = pgTable(
  "ofertas_horario",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    conversaId: uuid("conversa_id").notNull(),
    estabelecimentoId: uuid("estabelecimento_id").notNull(),
    servicoId: uuid("servico_id").notNull(),
    profissionalId: uuid("profissional_id").notNull(),
    inicio: timestamp("inicio", { withTimezone: true }).notNull(),
    fim: timestamp("fim", { withTimezone: true }).notNull(),
    precoCentavosApresentado: integer("preco_centavos_apresentado").notNull(),
    duracaoMinutosApresentada: integer("duracao_minutos_apresentada").notNull(),
    versaoConversa: integer("versao_conversa").notNull(),
    status: text("status")
      .$type<"ativa" | "invalidada" | "confirmada" | "expirada">()
      .notNull()
      .default("ativa"),
    motivoInvalidacao: text("motivo_invalidacao"),
    criadaEm: timestamp("criada_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("ofertas_estabelecimento_id_unique").on(t.estabelecimentoId, t.id),
    foreignKey({
      name: "ofertas_conversa_fk",
      columns: [t.estabelecimentoId, t.conversaId],
      foreignColumns: [conversas.estabelecimentoId, conversas.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "ofertas_servico_fk",
      columns: [t.estabelecimentoId, t.servicoId],
      foreignColumns: [servicos.estabelecimentoId, servicos.id],
    }),
    foreignKey({
      name: "ofertas_profissional_fk",
      columns: [t.estabelecimentoId, t.profissionalId],
      foreignColumns: [profissionais.estabelecimentoId, profissionais.id],
    }),
    check("ofertas_intervalo_valido", sql`${t.fim} > ${t.inicio}`),
  ],
);

export const reservas = pgTable(
  "reservas",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    estabelecimentoId: uuid("estabelecimento_id").notNull(),
    ofertaId: uuid("oferta_id").notNull(),
    conversaId: uuid("conversa_id").notNull(),
    servicoId: uuid("servico_id").notNull(),
    profissionalId: uuid("profissional_id").notNull(),
    clienteNome: text("cliente_nome").notNull().default("Cliente do chat"),
    inicio: timestamp("inicio", { withTimezone: true }).notNull(),
    fim: timestamp("fim", { withTimezone: true }).notNull(),
    precoCentavosConfirmado: integer("preco_centavos_confirmado").notNull(),
    duracaoMinutosConfirmada: integer("duracao_minutos_confirmada").notNull(),
    status: text("status").$type<"confirmada" | "cancelada">().notNull().default("confirmada"),
    criadaEm: timestamp("criada_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("reservas_oferta_unique").on(t.ofertaId),
    foreignKey({
      name: "reservas_oferta_fk",
      columns: [t.estabelecimentoId, t.ofertaId],
      foreignColumns: [ofertasHorario.estabelecimentoId, ofertasHorario.id],
    }),
    foreignKey({
      name: "reservas_conversa_fk",
      columns: [t.estabelecimentoId, t.conversaId],
      foreignColumns: [conversas.estabelecimentoId, conversas.id],
    }),
    foreignKey({
      name: "reservas_servico_fk",
      columns: [t.estabelecimentoId, t.servicoId],
      foreignColumns: [servicos.estabelecimentoId, servicos.id],
    }),
    foreignKey({
      name: "reservas_profissional_fk",
      columns: [t.estabelecimentoId, t.profissionalId],
      foreignColumns: [profissionais.estabelecimentoId, profissionais.id],
    }),
    check("reservas_intervalo_valido", sql`${t.fim} > ${t.inicio}`),
  ],
);
