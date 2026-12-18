CREATE TABLE "chunks_conhecimento" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"estabelecimento_id" uuid NOT NULL,
	"documento_id" uuid NOT NULL,
	"ordem" integer NOT NULL,
	"conteudo" text NOT NULL,
	"embedding" vector(768) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "clientes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"estabelecimento_id" uuid NOT NULL,
	"nome" text DEFAULT 'Cliente' NOT NULL,
	"telefone_e164" text,
	"whatsapp_wa_id" text,
	"email" text,
	"estagio" text DEFAULT 'novo' NOT NULL,
	"origem" text DEFAULT 'chat_web' NOT NULL,
	"tags" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"notas" text DEFAULT '' NOT NULL,
	"ultima_mensagem_em" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "clientes_estabelecimento_id_unique" UNIQUE("estabelecimento_id","id"),
	CONSTRAINT "clientes_estagio_check" CHECK ("clientes"."estagio" IN ('novo', 'em_atendimento', 'agendada', 'recorrente', 'inativa')),
	CONSTRAINT "clientes_origem_check" CHECK ("clientes"."origem" IN ('chat_web', 'whatsapp', 'manual'))
);
--> statement-breakpoint
CREATE TABLE "configuracoes_ia" (
	"estabelecimento_id" uuid PRIMARY KEY NOT NULL,
	"tom_voz" text DEFAULT 'cordial e objetivo' NOT NULL,
	"instrucoes_extras" text DEFAULT '' NOT NULL,
	"antecedencia_minima_cancelamento_horas" integer DEFAULT 2 NOT NULL,
	"antecedencia_minima_reagendamento_horas" integer DEFAULT 2 NOT NULL,
	"pausa_humana_horas" integer DEFAULT 12 NOT NULL,
	"debounce_ia_segundos" integer DEFAULT 4 NOT NULL,
	"permitir_cancelamento_ia" boolean DEFAULT true NOT NULL,
	"permitir_reagendamento_ia" boolean DEFAULT true NOT NULL,
	"modelo_preferido" text,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "config_ia_cancel_non_negative" CHECK ("configuracoes_ia"."antecedencia_minima_cancelamento_horas" >= 0),
	CONSTRAINT "config_ia_reschedule_non_negative" CHECK ("configuracoes_ia"."antecedencia_minima_reagendamento_horas" >= 0),
	CONSTRAINT "config_ia_pausa_positive" CHECK ("configuracoes_ia"."pausa_humana_horas" > 0),
	CONSTRAINT "config_ia_debounce_non_negative" CHECK ("configuracoes_ia"."debounce_ia_segundos" >= 0)
);
--> statement-breakpoint
CREATE TABLE "documentos_conhecimento" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"estabelecimento_id" uuid NOT NULL,
	"titulo" text NOT NULL,
	"categoria" text DEFAULT 'geral' NOT NULL,
	"conteudo_original" text NOT NULL,
	"text_hash" text NOT NULL,
	"status_indexacao" text DEFAULT 'pendente' NOT NULL,
	"erro_indexacao" text,
	"modelo_embedding" text,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "documentos_estabelecimento_id_unique" UNIQUE("estabelecimento_id","id"),
	CONSTRAINT "documentos_status_check" CHECK ("documentos_conhecimento"."status_indexacao" IN ('pendente', 'indexado', 'erro'))
);
--> statement-breakpoint
CREATE TABLE "invitation" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"email" text NOT NULL,
	"role" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"inviter_id" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "member" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"user_id" text NOT NULL,
	"role" text DEFAULT 'member' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "member_org_user_unique" UNIQUE("organization_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "organization" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"logo" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"metadata" text,
	CONSTRAINT "organization_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
ALTER TABLE "conversas" ADD COLUMN "cliente_id" uuid;--> statement-breakpoint
ALTER TABLE "conversas" ADD COLUMN "canal" text DEFAULT 'web' NOT NULL;--> statement-breakpoint
ALTER TABLE "conversas" ADD COLUMN "status_atendimento" text DEFAULT 'ia_ativa' NOT NULL;--> statement-breakpoint
ALTER TABLE "conversas" ADD COLUMN "atendente_user_id" text;--> statement-breakpoint
ALTER TABLE "conversas" ADD COLUMN "ia_pausada_ate" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "conversas" ADD COLUMN "transbordo_motivo" text;--> statement-breakpoint
ALTER TABLE "conversas" ADD COLUMN "transbordo_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "conversas" ADD COLUMN "acao_pendente" jsonb DEFAULT 'null'::jsonb;--> statement-breakpoint
ALTER TABLE "estabelecimentos" ADD COLUMN "auth_organization_id" text;--> statement-breakpoint
ALTER TABLE "reservas" ADD COLUMN "cliente_id" uuid;--> statement-breakpoint
ALTER TABLE "reservas" ADD COLUMN "cancelada_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "reservas" ADD COLUMN "cancelada_por" text;--> statement-breakpoint
ALTER TABLE "reservas" ADD COLUMN "motivo_cancelamento" text;--> statement-breakpoint
ALTER TABLE "reservas" ADD COLUMN "remarcada_de_reserva_id" uuid;--> statement-breakpoint
ALTER TABLE "session" ADD COLUMN "active_organization_id" text;--> statement-breakpoint
ALTER TABLE "chunks_conhecimento" ADD CONSTRAINT "chunks_documento_fk" FOREIGN KEY ("estabelecimento_id","documento_id") REFERENCES "public"."documentos_conhecimento"("estabelecimento_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clientes" ADD CONSTRAINT "clientes_estabelecimento_id_estabelecimentos_id_fk" FOREIGN KEY ("estabelecimento_id") REFERENCES "public"."estabelecimentos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "configuracoes_ia" ADD CONSTRAINT "configuracoes_ia_estabelecimento_id_estabelecimentos_id_fk" FOREIGN KEY ("estabelecimento_id") REFERENCES "public"."estabelecimentos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documentos_conhecimento" ADD CONSTRAINT "documentos_conhecimento_estabelecimento_id_estabelecimentos_id_fk" FOREIGN KEY ("estabelecimento_id") REFERENCES "public"."estabelecimentos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitation" ADD CONSTRAINT "invitation_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitation" ADD CONSTRAINT "invitation_inviter_id_user_id_fk" FOREIGN KEY ("inviter_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member" ADD CONSTRAINT "member_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member" ADD CONSTRAINT "member_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "chunks_estab_doc_idx" ON "chunks_conhecimento" USING btree ("estabelecimento_id","documento_id","ordem");--> statement-breakpoint
CREATE INDEX "chunks_embedding_hnsw_idx" ON "chunks_conhecimento" USING hnsw ("embedding" vector_cosine_ops);--> statement-breakpoint
CREATE UNIQUE INDEX "clientes_estab_telefone_unique" ON "clientes" USING btree ("estabelecimento_id","telefone_e164") WHERE "clientes"."telefone_e164" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "clientes_estab_wa_id_unique" ON "clientes" USING btree ("estabelecimento_id","whatsapp_wa_id") WHERE "clientes"."whatsapp_wa_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "clientes_estab_estagio_idx" ON "clientes" USING btree ("estabelecimento_id","estagio");--> statement-breakpoint
CREATE INDEX "invitation_org_id_idx" ON "invitation" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "member_user_id_idx" ON "member" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "conversas" ADD CONSTRAINT "conversas_atendente_user_id_user_id_fk" FOREIGN KEY ("atendente_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversas" ADD CONSTRAINT "conversas_cliente_fk" FOREIGN KEY ("estabelecimento_id","cliente_id") REFERENCES "public"."clientes"("estabelecimento_id","id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estabelecimentos" ADD CONSTRAINT "estabelecimentos_auth_organization_id_organization_id_fk" FOREIGN KEY ("auth_organization_id") REFERENCES "public"."organization"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reservas" ADD CONSTRAINT "reservas_cliente_fk" FOREIGN KEY ("estabelecimento_id","cliente_id") REFERENCES "public"."clientes"("estabelecimento_id","id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reservas" ADD CONSTRAINT "reservas_remarcada_de_fk" FOREIGN KEY ("estabelecimento_id","remarcada_de_reserva_id") REFERENCES "public"."reservas"("estabelecimento_id","id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estabelecimentos" ADD CONSTRAINT "estabelecimentos_auth_organization_id_unique" UNIQUE("auth_organization_id");--> statement-breakpoint
ALTER TABLE "reservas" ADD CONSTRAINT "reservas_estabelecimento_id_unique" UNIQUE("estabelecimento_id","id");