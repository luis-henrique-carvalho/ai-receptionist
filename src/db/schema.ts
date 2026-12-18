import {
  type AnyPgColumn,
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  vector,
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

export type AcaoPendenteConversa =
  | {
      tipo: "confirmar_oferta";
      versaoConversa: number;
      ofertaId: string;
      resumo: string;
      criadaEm: string;
    }
  | {
      tipo: "cancelar_reserva";
      versaoConversa: number;
      reservaId: string;
      resumo: string;
      criadaEm: string;
    }
  | {
      tipo: "remarcar_reserva";
      versaoConversa: number;
      reservaId: string;
      ofertaDestinoId: string;
      resumo: string;
      criadaEm: string;
    };

export type EstagioCliente = "novo" | "em_atendimento" | "agendada" | "recorrente" | "inativa";
export type OrigemCliente = "chat_web" | "whatsapp" | "manual";
export type StatusAtendimento = "ia_ativa" | "aguardando_humano" | "humano_ativo" | "encerrada";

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
  activeOrganizationId: text("active_organization_id"),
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

// Better Auth Organization plugin tables
export const organization = pgTable("organization", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  logo: text("logo"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  metadata: text("metadata"),
});

export const member = pgTable(
  "member",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: text("role").notNull().default("member"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("member_org_user_unique").on(t.organizationId, t.userId),
    index("member_user_id_idx").on(t.userId),
  ],
);

export const invitation = pgTable(
  "invitation",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    role: text("role"),
    status: text("status").notNull().default("pending"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    inviterId: text("inviter_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [index("invitation_org_id_idx").on(t.organizationId)],
);

// Domain tables
export const estabelecimentos = pgTable("estabelecimentos", {
  id: uuid("id").defaultRandom().primaryKey(),
  slug: text("slug").notNull().unique(),
  nome: text("nome").notNull(),
  fusoHorario: text("fuso_horario").notNull().default("America/Sao_Paulo"),
  authOrganizationId: text("auth_organization_id")
    .unique()
    .references(() => organization.id, { onDelete: "set null" }),
  criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
});

export const clientes = pgTable(
  "clientes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    estabelecimentoId: uuid("estabelecimento_id")
      .notNull()
      .references(() => estabelecimentos.id, { onDelete: "cascade" }),
    nome: text("nome").notNull().default("Cliente"),
    telefoneE164: text("telefone_e164"),
    whatsappWaId: text("whatsapp_wa_id"),
    email: text("email"),
    estagio: text("estagio").$type<EstagioCliente>().notNull().default("novo"),
    origem: text("origem").$type<OrigemCliente>().notNull().default("chat_web"),
    tags: jsonb("tags").$type<string[]>().notNull().default([]),
    notas: text("notas").notNull().default(""),
    ultimaMensagemEm: timestamp("ultima_mensagem_em", { withTimezone: true }),
    criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
    atualizadoEm: timestamp("atualizado_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("clientes_estabelecimento_id_unique").on(t.estabelecimentoId, t.id),
    uniqueIndex("clientes_estab_telefone_unique")
      .on(t.estabelecimentoId, t.telefoneE164)
      .where(sql`${t.telefoneE164} IS NOT NULL`),
    uniqueIndex("clientes_estab_wa_id_unique")
      .on(t.estabelecimentoId, t.whatsappWaId)
      .where(sql`${t.whatsappWaId} IS NOT NULL`),
    index("clientes_estab_estagio_idx").on(t.estabelecimentoId, t.estagio),
    check(
      "clientes_estagio_check",
      sql`${t.estagio} IN ('novo', 'em_atendimento', 'agendada', 'recorrente', 'inativa')`,
    ),
    check("clientes_origem_check", sql`${t.origem} IN ('chat_web', 'whatsapp', 'manual')`),
  ],
);

export const configuracoesIa = pgTable(
  "configuracoes_ia",
  {
    estabelecimentoId: uuid("estabelecimento_id")
      .primaryKey()
      .references(() => estabelecimentos.id, { onDelete: "cascade" }),
    tomVoz: text("tom_voz").notNull().default("cordial e objetivo"),
    instrucoesExtras: text("instrucoes_extras").notNull().default(""),
    antecedenciaMinimaCancelamentoHoras: integer("antecedencia_minima_cancelamento_horas")
      .notNull()
      .default(2),
    antecedenciaMinimaReagendamentoHoras: integer("antecedencia_minima_reagendamento_horas")
      .notNull()
      .default(2),
    pausaHumanaHoras: integer("pausa_humana_horas").notNull().default(12),
    debounceIaSegundos: integer("debounce_ia_segundos").notNull().default(4),
    permitirCancelamentoIa: boolean("permitir_cancelamento_ia").notNull().default(true),
    permitirReagendamentoIa: boolean("permitir_reagendamento_ia").notNull().default(true),
    modeloPreferido: text("modelo_preferido"),
    atualizadoEm: timestamp("atualizado_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("config_ia_cancel_non_negative", sql`${t.antecedenciaMinimaCancelamentoHoras} >= 0`),
    check("config_ia_reschedule_non_negative", sql`${t.antecedenciaMinimaReagendamentoHoras} >= 0`),
    check("config_ia_pausa_positive", sql`${t.pausaHumanaHoras} > 0`),
    check("config_ia_debounce_non_negative", sql`${t.debounceIaSegundos} >= 0`),
  ],
);

export const documentosConhecimento = pgTable(
  "documentos_conhecimento",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    estabelecimentoId: uuid("estabelecimento_id")
      .notNull()
      .references(() => estabelecimentos.id, { onDelete: "cascade" }),
    titulo: text("titulo").notNull(),
    categoria: text("categoria").notNull().default("geral"),
    conteudoOriginal: text("conteudo_original").notNull(),
    textHash: text("text_hash").notNull(),
    statusIndexacao: text("status_indexacao")
      .$type<"pendente" | "indexado" | "erro">()
      .notNull()
      .default("pendente"),
    erroIndexacao: text("erro_indexacao"),
    modeloEmbedding: text("modelo_embedding"),
    ativo: boolean("ativo").notNull().default(true),
    criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
    atualizadoEm: timestamp("atualizado_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("documentos_estabelecimento_id_unique").on(t.estabelecimentoId, t.id),
    check("documentos_status_check", sql`${t.statusIndexacao} IN ('pendente', 'indexado', 'erro')`),
  ],
);

export const chunksConhecimento = pgTable(
  "chunks_conhecimento",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    estabelecimentoId: uuid("estabelecimento_id").notNull(),
    documentoId: uuid("documento_id").notNull(),
    ordem: integer("ordem").notNull(),
    conteudo: text("conteudo").notNull(),
    embedding: vector("embedding", { dimensions: 768 }).notNull(),
  },
  (t) => [
    foreignKey({
      name: "chunks_documento_fk",
      columns: [t.estabelecimentoId, t.documentoId],
      foreignColumns: [documentosConhecimento.estabelecimentoId, documentosConhecimento.id],
    }).onDelete("cascade"),
    index("chunks_estab_doc_idx").on(t.estabelecimentoId, t.documentoId, t.ordem),
    index("chunks_embedding_hnsw_idx").using("hnsw", t.embedding.op("vector_cosine_ops")),
  ],
);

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
    clienteId: uuid("cliente_id"),
    canal: text("canal").$type<"web" | "whatsapp">().notNull().default("web"),
    statusAtendimento: text("status_atendimento")
      .$type<StatusAtendimento>()
      .notNull()
      .default("ia_ativa"),
    atendenteUserId: text("atendente_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    iaPausadaAte: timestamp("ia_pausada_ate", { withTimezone: true }),
    transbordoMotivo: text("transbordo_motivo"),
    transbordoEm: timestamp("transbordo_em", { withTimezone: true }),
    acaoPendente: jsonb("acao_pendente").$type<AcaoPendenteConversa | null>().default(null),
    preferencias: jsonb("preferencias").$type<PreferenciasConversa>().notNull().default({}),
    versao: integer("versao").notNull().default(1),
    criadaEm: timestamp("criada_em", { withTimezone: true }).notNull().defaultNow(),
    atualizadaEm: timestamp("atualizada_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("conversas_estabelecimento_id_unique").on(t.estabelecimentoId, t.id),
    foreignKey({
      name: "conversas_cliente_fk",
      columns: [t.estabelecimentoId, t.clienteId],
      foreignColumns: [clientes.estabelecimentoId, clientes.id],
    }).onDelete("set null"),
  ],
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
    clienteId: uuid("cliente_id"),
    clienteNome: text("cliente_nome").notNull().default("Cliente do chat"),
    inicio: timestamp("inicio", { withTimezone: true }).notNull(),
    fim: timestamp("fim", { withTimezone: true }).notNull(),
    precoCentavosConfirmado: integer("preco_centavos_confirmado").notNull(),
    duracaoMinutosConfirmada: integer("duracao_minutos_confirmada").notNull(),
    status: text("status").$type<"confirmada" | "cancelada">().notNull().default("confirmada"),
    canceladaEm: timestamp("cancelada_em", { withTimezone: true }),
    canceladaPor: text("cancelada_por").$type<"cliente" | "equipe" | "sistema">(),
    motivoCancelamento: text("motivo_cancelamento"),
    remarcadaDeReservaId: uuid("remarcada_de_reserva_id").references(
      (): AnyPgColumn => reservas.id,
      { onDelete: "set null" },
    ),
    criadaEm: timestamp("criada_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("reservas_oferta_unique").on(t.ofertaId),
    unique("reservas_estabelecimento_id_unique").on(t.estabelecimentoId, t.id),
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
    foreignKey({
      name: "reservas_cliente_fk",
      columns: [t.estabelecimentoId, t.clienteId],
      foreignColumns: [clientes.estabelecimentoId, clientes.id],
    }).onDelete("set null"),
    check("reservas_intervalo_valido", sql`${t.fim} > ${t.inicio}`),
  ],
);
