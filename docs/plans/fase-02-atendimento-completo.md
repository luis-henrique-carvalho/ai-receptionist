# Plano — Fase 2: Ciclo Completo de Atendimento, CRM 360°, RAG, Inngest e Canal WhatsApp

> **Escopo:** Evolução completa do **AI Receptionist** após a Fase 1 (MVP), estruturada em **3 fatias verticais entregáveis de ponta a ponta**, incorporando padrões de CRM 360°, normalização telefônica brasileira, burst aggregation, system-guard pré-LLM, pausa automática no transbordo e blindagem de webhook WhatsApp inspirados nos projetos `zapflow` e `pega-oferta`:
>
> - **Fatia 1:** Cancelamento e reagendamento transacionais (com política estruturada), módulo `customers` com **CRM 360°** e normalização de variantes de telefone BR, base de conhecimento RAG com `pgvector` (embeddings locais SHA-256 n-gram 768-D no modo `mock` + `text_hash` anti-reindexação desnecessária), gestão completa pela equipe na `/agenda` (CRUD catálogo/grade/políticas/`AI_CONFIGURATION` + Ficha 360° de Clientes), streaming (`streamText`) e expansão dos `evals` (OpenAI vs. Gemini).
> - **Fatia 2:** Execução assíncrona durável com **Inngest** + **Transactional Outbox**, debouncing com agregação de rajadas (`pendingClientText`), ingestão assíncrona de conhecimento, lembretes agendados de reserva, protocolo de confirmação textual em 2 etapas (com guarda determinística pré-LLM) e transbordo multi-atendimento (`transferToHuman`, `atendente_user_id`, pausa automática com `ia_pausada_ate`, rastreio de entrega por mensagem e console na `/agenda`).
> - **Fatia 3:** Canal WhatsApp em arquitetura hexagonal (`MessagingChannelPort`), adaptador oficial Meta Cloud API + adaptador simulado local (sandbox sem dependência de credenciais Meta), webhook autenticado (`X-Hub-Signature-256` + token por canal + bloqueio de `fromMe`/grupos/broadcast + deduplicação por `external_message_id` + resolução de tenant no servidor via `canais_whatsapp`) e E2E completo.
>
> **Convenção de idioma:** Identificadores de código, tipos, DTOs, schemas Zod, erros, nomes de ferramentas e testes em **inglês**; schema SQL (`snake_case`) alinhado ao núcleo existente em **português**; prompts, cópias de UI e mensagens ao cliente em **português (PT-BR)**.

---

## 1. Objetivo, Contexto e Decisões Aprovadas

### Estado atual herdado da Fase 1 (verificado no repositório)

A Fase 1 já entrega e valida:

- **Núcleo transacional multitenant** em [schema.ts](file:///home/luis/repositories/new-repositóries/ai-engineering-in-practice/ai-receptionist/src/db/schema.ts) e [0000_init.sql](file:///home/luis/repositories/new-repositóries/ai-engineering-in-practice/ai-receptionist/src/db/migrations/0000_init.sql) com `estabelecimentos`, `vinculos_estabelecimento`, `servicos`, `profissionais`, `profissionais_servicos`, `disponibilidades_profissional`, `conversas`, `mensagens`, `ofertas_horario` e `reservas` (com `EXCLUDE USING gist` `reservas_sem_sobreposicao` filtrada por `WHERE ("status" = 'confirmada')` e `reservas_oferta_unique`).
- **Módulos server-only isolados** em `src/modules/{organizations,services,professionals,conversations,scheduling,ai,auth}/`.
- **Chat local com IA** em [service.ts](file:///home/luis/repositories/new-repositóries/ai-engineering-in-practice/ai-receptionist/src/modules/ai/service.ts) e [tools.ts](file:///home/luis/repositories/new-repositóries/ai-engineering-in-practice/ai-receptionist/src/modules/ai/tools.ts) com 4 ferramentas escopadas (`listServices`, `listProfessionals`, `updatePreferences`, `checkAvailability`), confirmação explícita em [confirm/route.ts](file:///home/luis/repositories/new-repositóries/ai-engineering-in-practice/ai-receptionist/src/app/api/chat/confirm/route.ts) e inspeção de `RastroTurno`.
- **Agenda protegida** em `/login`, `/agenda` e `/api/agenda`, além de suíte `evals/` (`5 / 5` cenários em [evals-baseline.md](file:///home/luis/repositories/new-repositóries/ai-engineering-in-practice/ai-receptionist/docs/evals-baseline.md)).
- **Infraestrutura preparada sob demanda:** extensão `vector` instalada em [0001_pgvector.sql](file:///home/luis/repositories/new-repositóries/ai-engineering-in-practice/ai-receptionist/src/db/migrations/0001_pgvector.sql), cliente/eventos Inngest definidos em [events.ts](file:///home/luis/repositories/new-repositóries/ai-engineering-in-practice/ai-receptionist/src/inngest/events.ts) (com `inngestFunctions = []`), `drizzle-orm` `vector()` disponível, `streamText`/`embed`/`embedMany` disponíveis no AI SDK v7 e pastas reservadas `src/modules/customers/`, `src/modules/knowledge/` e `src/infrastructure/adapters/`.

### Padrões incorporados de `zapflow` e `pega-oferta` (adaptados ao monólito PostgreSQL)

1. **Normalização telefônica brasileira com variantes com/sem 9º dígito e DDI (`zapflow/server/telefone.mjs`):**
   - Busca cliente por variantes equivalentes (`5531966662222`, `553166662222`, `31966662222`, `3166662222`) antes de criar um novo cadastro, evitando duplicidade entre cadastro manual da equipe e primeira mensagem do WhatsApp.
2. **CRM 360° da Cliente (`zapflow/CustomerSheet360` + `pega-oferta/crm`):**
   - Ficha da cliente com `estagio` (`novo | em_atendimento | agendada | recorrente | inativa`), `origem` (`chat_web | whatsapp | manual`), `tags`, `notas` internas da equipe, resumo financeiro (total gasto e reservas realizadas) e linha do tempo unificada de conversas e reservas na `/agenda`.
3. **Burst Aggregation + System Response Guard pré-LLM (`zapflow/server/inbound.mjs`):**
   - Durante a janela de debounce do Inngest, múltiplas mensagens consecutivas da cliente são agrupadas em um único turno coerente (`aggregatePendingCustomerBurst`).
   - Se a conversa possui `acao_pendente` ou seleção numérica inequívoca aguardando aceite, um guarda determinístico (`TextualConfirmationGuard`) resolve **antes** da LLM — eliminando latência e custo de tokens na confirmação final e impedindo desvios do modelo.
4. **Pausa Automática ao Responder + Rastreio de Entrega (`zapflow/server/inbound.mjs` & `atendimento.mjs`):**
   - Resposta humana da equipe pausa automaticamente a IA (`ia_pausada_ate` configurável + `atendente_user_id`), com botão explícito para assumir, liberar ou reativar a IA.
   - Mensagens outbound registram `status_envio` (`enviada | falha | sandbox`), `canal_mensagem_id` e `erro_envio`.
5. **Blindagem de Webhook WhatsApp (`zapflow/server/whatsapp-dispatcher.mjs` + `pega-oferta/api/whatsapp/baileys`):**
   - Validação obrigatória de `X-Hub-Signature-256` (`timingSafeEqual` no `rawBody`) ou token secreto do canal; filtro estrito ignorando `fromMe`, grupos (`@g.us`), listas (`@broadcast`) e newsletters (`@newsletter`) para impedir loops ou vazamento em grupos; modo sandbox seguro (`emModoTeste`) para dev/E2E.
6. **Embeddings locais SHA-256 por n-gramas (`zapflow/server/intel/embeddings-local.mjs`):**
   - Vetor L2-normalizado de 768 dimensões combinando unigramas, bigramas e 3-gramas de caracteres para o modo `AI_PROVIDER=mock` + `text_hash` por documento para pular reindexações idênticas.

### Diretrizes e decisões de arquitetura aprovadas para a Fase 2

1. **Entrega incremental em 3 fatias verticais:** Fatia 1 (Domínio estendido + CRM 360° + RAG + Gestão Web + Streaming/Evals) → Fatia 2 (Inngest + Outbox + Confirmação Textual + Lembretes + Transbordo) → Fatia 3 (Canal WhatsApp Hexagonal + Sandbox Local + E2E).
2. **Autonomia controlada com confirmação em 2 etapas validada no backend:**
   - No **chat web (`canal = 'web'`)**, confirmação, cancelamento e reagendamento mantêm ação explícita por botão na interface.
   - Em **canais textuais (`canal = 'whatsapp'` ou sandbox)**, nenhuma gravação ou cancelamento ocorre em um único passo implícito: o backend mantém `acao_pendente` vinculada à `versao` da conversa ou opções numeradas (`1..N`) da versão atual, exigindo aceite textual inequívoco validado deterministicamente antes de confirmar, cancelar ou remarcar.
3. **Arquitetura Hexagonal para WhatsApp + Simulador Local:**
   - `MessagingChannelPort` desacopla o domínio do provedor externo, com `MetaWhatsAppCloudAdapter` (pronto para Meta Cloud API) e `SimulatedWhatsAppAdapter` (sandbox local e E2E sem dependência de conta Meta Business aprovada).
4. **Fonte oficial vs. RAG (`pgvector`):**
   - Preços, durações, profissionais, disponibilidade e janelas mínimas de cancelamento/reagendamento vêm exclusivamente de tabelas relacionais do PostgreSQL (`servicos`, `profissionais`, `reservas`, `configuracoes_ia`).
   - Textos de política, orientações pré/pós-procedimento e FAQs ficam em `documentos_conhecimento` / `chunks_conhecimento` com busca vetorial `pgvector` escopada ao `estabelecimento_id`.

---

## 2. Diagramas de Arquitetura

### 2.1 Evolução do Monólito Modular e Fronteiras (`flowchart TD`)

```mermaid
flowchart TD
    subgraph Channels["Canais de Entrada"]
        WebChat["Chat Web (/ + Streaming SSE)"]
        StaffUI["Dashboard Equipe (/agenda + CRM 360)"]
        WAWebhook["Webhook WhatsApp (/api/webhooks/whatsapp)"]
        SandboxUI["Sandbox Local (/whatsapp-sandbox)"]
    end

    subgraph AppCore["Nucleo Modular (src/modules/)"]
        Auth["auth/ (Sessao Staff + Vinculos)"]
        Org["organizations/ (Tenant + Configuracao IA)"]
        Cust["customers/ (CRM 360 + Variantes Tel BR)"]
        Cat["services/ e professionals/ (Catalogo + Grade)"]
        Sched["scheduling/ (Ofertas, Confirmar, Cancelar, Remarcar)"]
        Conv["conversations/ (Estado, Versao, Handoff, PendingAction)"]
        Know["knowledge/ (Chunking, Embeddings, Busca pgvector)"]
        AI["ai/ (Context Builder, Stream/Text, Tools Escopadas)"]
    end

    subgraph AsyncLayer["Execucao Duravel e Outbox"]
        Outbox["eventos_outbox (Mesma Transacao PG)"]
        Inngest["Inngest Functions (Debounce, Lembretes, RAG, Relay)"]
    end

    subgraph Storage["Persistencia e Provedores"]
        PG[("PostgreSQL + GIST + pgvector")]
        LLM["LLM / Embeddings (Mock | OpenAI | Google)"]
        WAPort["MessagingChannelPort (Meta Cloud | Simulator)"]
    end

    WebChat --> Conv
    WebChat --> AI
    StaffUI --> Auth
    Auth --> Cat
    Auth --> Org
    Auth --> Cust
    Auth --> Know
    Auth --> Sched
    Auth --> Conv

    WAWebhook --> WAPort
    SandboxUI --> WAPort
    WAPort --> Cust
    WAPort --> Conv
    Conv --> Outbox
    Sched --> Outbox
    Know --> Outbox
    Outbox --> Inngest
    Inngest --> AI
    Inngest --> Sched
    Inngest --> Know
    Inngest --> WAPort

    AI --> Cat
    AI --> Sched
    AI --> Conv
    AI --> Know
    AI --> LLM
    Cust --> PG
    Cat --> PG
    Sched --> PG
    Conv --> PG
    Know --> PG
    Org --> PG
```

### 2.2 Arquitetura Hexagonal de Canais e Provedores (`flowchart LR`)

```mermaid
flowchart LR
    subgraph Inbound["Adaptadores Primarios (Driving)"]
        MetaHook["Meta Webhook POST /api/webhooks/whatsapp"]
        SandboxHook["Sandbox Local POST /api/sandbox/whatsapp/inbound"]
        CronInngest["Inngest Worker (processInboundConversationTurn)"]
    end

    subgraph Hexagon["Nucleo de Atendimento (Dominio Puro + Services)"]
        InboundPort["ReceiveInboundChannelMessage Use Case"]
        TextGuard["TextualConfirmationGuard (Pre-LLM 2-Step)"]
        DomainCore["conversations + customers + scheduling + ai"]
        OutboundPort["MessagingChannelPort (Outbound SPI)"]

        InboundPort --> TextGuard
        TextGuard --> DomainCore
        DomainCore --> OutboundPort
    end

    subgraph Driven["Adaptadores Secundarios (Driven)"]
        MetaAdapter["MetaWhatsAppCloudAdapter (HMAC + Graph API)"]
        SimAdapter["SimulatedWhatsAppAdapter (DB Sandbox Feed)"]
    end

    MetaHook -->|"Verifica X-Hub-Signature-256 + Anti-Grupo"| MetaAdapter
    MetaAdapter -->|"NormalizedInboundMessage"| InboundPort
    SandboxHook --> SimAdapter
    SimAdapter -->|"NormalizedInboundMessage"| InboundPort
    CronInngest --> TextGuard

    OutboundPort -.->|"Producao"| MetaAdapter
    OutboundPort -.->|"Local / E2E"| SimAdapter
```

### 2.3 Máquinas de Estado: Reserva, Atendimento Humano e Estágio CRM (`stateDiagram-v2`)

```mermaid
stateDiagram-v2
    state "Ciclo da Reserva (reservas.status)" as ApptState {
        [*] --> confirmada: "confirmOffer() ou rescheduleAppointment() [GIST OK]"
        confirmada --> cancelada: "cancelAppointment() ou substituida por remarcar"
        cancelada --> [*]: "Slot liberado na GIST constraint"
    }

    state "Estado de Atendimento da Conversa (status_atendimento)" as HandoffState {
        [*] --> ia_ativa: "Nova conversa"
        ia_ativa --> aguardando_humano: "transferToHuman() ou falha repetida"
        aguardando_humano --> humano_ativo: "Staff assume ou responde na /agenda"
        humano_ativo --> ia_ativa: "Staff reativa IA ou expira pausa"
        aguardando_humano --> ia_ativa: "Staff devolve para IA"
        ia_ativa --> encerrada: "Encerramento explicito"
        humano_ativo --> encerrada: "Encerramento explicito"
    }

    state "Estagio CRM da Cliente (clientes.estagio)" as CrmState {
        [*] --> novo: "Cadastro inicial"
        novo --> em_atendimento: "Primeira interacao"
        em_atendimento --> agendada: "1a reserva confirmada"
        agendada --> recorrente: "2+ reservas confirmadas"
    }
```

### 2.4 Fluxo 1 — Reagendamento Atômico em Transação Única (`sequenceDiagram`)

```mermaid
sequenceDiagram
    autonumber
    actor Client as "Cliente / Staff"
    participant Svc as "scheduling/service.ts"
    participant Rules as "scheduling/rules.ts"
    participant DB as "PostgreSQL (Transacao + GIST)"

    Client->>Svc: "rescheduleAppointment(orgId, appointmentId, targetOfferId, actor)"
    Svc->>DB: "BEGIN + Lock conversa, reserva original e oferta destino (FOR UPDATE)"
    Svc->>DB: "Ler configuracoes_ia (antecedencia_minima_reagendamento_horas)"
    Svc->>Rules: "Validar janela de antecedencia + elegibilidade da oferta destino"

    alt "Fora da janela minima (para cliente) ou oferta invalida"
        Svc-->>DB: "ROLLBACK"
        Svc-->>Client: "Erro tipado: RESCHEDULE_WINDOW_CLOSED / OFFER_INVALID"
    else "Regras validas"
        Svc->>DB: "UPDATE reservas SET status = 'cancelada', cancelada_por = actor WHERE id = originalId"
        Svc->>DB: "INSERT INTO reservas (..., remarcada_de_reserva_id = originalId, status = 'confirmada')"
        alt "Conflito com outra reserva confirmada (SQL 23P01)"
            Svc-->>DB: "ROLLBACK (reserva original permanece confirmada!)"
            Svc-->>Client: "Erro tipado: SLOT_OCCUPIED"
        else "GIST OK + UPDATE ofertas_horario + atualiza CRM estagio + INSERT eventos_outbox"
            Svc-->>DB: "COMMIT"
            Svc-->>Client: "{ previousAppointment, newAppointment }"
        end
    end
```

### 2.5 Fluxo 2 — WhatsApp Inbound, Debouncing Inngest, System Guard Pré-LLM e Outbox (`sequenceDiagram`)

```mermaid
sequenceDiagram
    autonumber
    actor Customer as "Cliente (WhatsApp)"
    participant Webhook as "POST /api/webhooks/whatsapp"
    participant Repo as "DB + eventos_outbox"
    participant Inngest as "Inngest (Debounce 4s)"
    participant Guard as "TextualConfirmationGuard + AI"
    participant Out as "MessagingChannelPort"

    Customer->>Webhook: "Envia rajada de mensagens (ou aceite textual)"
    Webhook->>Repo: "BEGIN: Verifica HMAC/canal, filtra grupo/fromMe, deduplica external_message_id, resolve Customer por variantes BR, salva msg + outbox"
    Repo-->>Webhook: "COMMIT"
    Webhook-->>Customer: "HTTP 200 OK imediato"
    Webhook->>Inngest: "Dispara outbox relay -> conversation/message.received"

    Note over Inngest: "Agrupa rajada por conversaId (debounce) + pendingClientText"
    Inngest->>Repo: "Carrega conversa + status_atendimento + ia_pausada_ate"
    alt "Pausada ou com atendente humano (status_atendimento != 'ia_ativa')"
        Inngest-->>Inngest: "Nao aciona IA; mensagem visivel para equipe na /agenda"
    else "ia_ativa"
        Inngest->>Guard: "Verifica acao_pendente / selecao numerica inequivoca ANTES da LLM"
        alt "Aceite inequivoco de acao pendente ou opcao unica selecionada"
            Guard->>Repo: "Executa confirmOffer/cancel/reschedule + grava outbox scheduling/*"
            Guard->>Out: "Envia resumo confirmado e grava status_envio"
        else "Mensagem livre, consulta ou confirmacao ambigua"
            Guard->>Repo: "Executa runReceptionistTurn (tools + RAG)"
            Guard->>Out: "Envia resposta com opcoes numeradas [1], [2]... e grava status_envio"
        end
    end
```

---

## 3. Evolução do Modelo de Dados e Glossário

### 3.1 Novos termos para [GLOSSARY.md](file:///home/luis/repositories/new-repositóries/ai-engineering-in-practice/ai-receptionist/GLOSSARY.md)

| Termo                     | Contrato (EN)         | Definição                                                                                                                                            |
| ------------------------- | --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cliente                   | `Customer`            | Pessoa identificada por telefone normalizado/WhatsApp ou vínculo opcional no chat, com estágio CRM, tags, notas e histórico em um estabelecimento.   |
| Documento de conhecimento | `KnowledgeDocument`   | Conteúdo textual do estabelecimento (políticas, cuidados, FAQs) fragmentado e indexado em vetores (`pgvector`) para consulta por RAG.                |
| Configuração de IA        | `AIConfiguration`     | Parâmetros estruturados do estabelecimento para tom de voz, instruções extras, pausa humana e políticas numéricas de cancelamento/reagendamento.     |
| Transbordo                | `HumanHandoff`        | Transferência controlada da conversa para a equipe humana (com responsável e prazo de pausa), bloqueando respostas automáticas da IA até reativação. |
| Ação pendente             | `PendingAction`       | Intenção explícita (confirmar, cancelar ou remarcar) vinculada à versão da conversa e aguardando aceite inequívoco no canal textual.                 |
| Evento de saída           | `OutboxEvent`         | Registro persistido na mesma transação do domínio no PostgreSQL para publicação durável e idempotente no Inngest (`Transactional Outbox`).           |
| Lembrete                  | `AppointmentReminder` | Notificação agendada vinculada a uma reserva confirmada e revalidada antes do envio.                                                                 |

### 3.2 Alterações de Schema e Migrations (`src/db/schema.ts` + SQL)

- **Migration `0002_phase2_core_knowledge.sql` (Fatia 1):**
  - **Better Auth Organization Plugin:** tabelas nativas `organization` (`id`, `name`, `slug`, `logo`, `created_at`, `metadata`), `member` (`id`, `organization_id`, `user_id`, `role`, `created_at`), `invitation` (`id`, `organization_id`, `email`, `role`, `status`, `expires_at`, `created_at`, `inviter_id`) e coluna `active_organization_id` em `session`.
  - **Vínculo com o domínio (`estabelecimentos`):** coluna `auth_organization_id` (`text UNIQUE REFERENCES "organization"("id") ON DELETE SET NULL`) em `estabelecimentos`, preservando todas as chaves estrangeiras compostas `uuid` (`estabelecimento_id`) e a constraint `EXCLUDE USING gist` em `reservas`. Hook `afterCreateOrganization` provisiona automaticamente `estabelecimentos` + `configuracoes_ia` ao criar uma nova organização via Better Auth.
  - `clientes`: `id`, `estabelecimento_id`, `nome`, `telefone_e164`, `whatsapp_wa_id`, `email`, `estagio` (`'novo' | 'em_atendimento' | 'agendada' | 'recorrente' | 'inativa'`, default `'novo'`), `origem` (`'chat_web' | 'whatsapp' | 'manual'`, default `'chat_web'`), `tags` (`jsonb string[]`, default `'[]'`), `notas` (`text`, default `''`), `ultima_mensagem_em` (`timestamptz`), `criado_em`, `atualizado_em`; constraints `UNIQUE (estabelecimento_id, id)`, índices parciais únicos por `(estabelecimento_id, telefone_e164)` e `(estabelecimento_id, whatsapp_wa_id)`.
  - `configuracoes_ia`: `estabelecimento_id` (PK + FK), `tom_voz`, `instrucoes_extras`, `antecedencia_minima_cancelamento_horas` (`>= 0`), `antecedencia_minima_reagendamento_horas` (`>= 0`), `pausa_humana_horas` (`integer NOT NULL DEFAULT 12`), `debounce_ia_segundos` (`integer NOT NULL DEFAULT 4`), `permitir_cancelamento_ia`, `permitir_reagendamento_ia`, `modelo_preferido`, `atualizado_em`.
  - `documentos_conhecimento`: `id`, `estabelecimento_id`, `titulo`, `categoria`, `conteudo_original`, `text_hash`, `status_indexacao` (`'pendente' | 'indexado' | 'erro'`), `erro_indexacao`, `modelo_embedding`, `ativo`, `criado_em`, `atualizado_em`; `UNIQUE (estabelecimento_id, id)`.
  - `chunks_conhecimento`: `id`, `estabelecimento_id`, `documento_id` (FK composta com `ON DELETE CASCADE`), `ordem`, `conteudo`, `embedding vector(768)` + índice HNSW `chunks_embedding_hnsw_idx USING hnsw (embedding vector_cosine_ops)`.
  - Alterações em `conversas`: `cliente_id` (FK composta nullable), `canal` (`'web' | 'whatsapp'`, default `'web'`), `status_atendimento` (`'ia_ativa' | 'aguardando_humano' | 'humano_ativo' | 'encerrada'`, default `'ia_ativa'`), `atendente_user_id` (`text` nullable FK -> `user.id`), `ia_pausada_ate` (`timestamptz`), `transbordo_motivo`, `transbordo_em`, `acao_pendente` (`jsonb`).
  - Alterações em `reservas`: `UNIQUE (estabelecimento_id, id)`, `cliente_id` (FK composta nullable), `cancelada_em`, `cancelada_por` (`'cliente' | 'equipe' | 'sistema'`), `motivo_cancelamento`, `remarcada_de_reserva_id` (auto-FK composta nullable).
- **Migration `0003_outbox_reminders.sql` (Fatia 2):**
  - `eventos_outbox`: `id`, `estabelecimento_id`, `event_name`, `payload` (`jsonb`), `idempotency_key` (`unique`), `status` (`'pendente' | 'enviado' | 'falhou'`), `tentativas`, `ultimo_erro`, `proximo_envio_em`, `criado_em`, `enviado_em`.
  - `lembretes_reserva`: `id`, `estabelecimento_id`, `reserva_id` (FK composta -> `reservas`), `tipo` (`'24h_antes' | '2h_antes'`), `agendado_para` (`timestamptz`), `status` (`'agendado' | 'enviado' | 'ignorado_cancelada' | 'falhou'`), `enviado_em`, `erro`; `UNIQUE (reserva_id, tipo)`.
  - Alteração em `mensagens`: `autor_user_id` (`text` nullable), `autor_nome` (`text` nullable), `canal_mensagem_id` (`text` nullable), `status_envio` (`text` nullable -> `'pendente' | 'enviada' | 'falha' | 'sandbox'`), `erro_envio` (`text` nullable); índice para deduplicação em `canal_mensagem_id`.
- **Migration `0004_whatsapp_channel.sql` (Fatia 3):**
  - `canais_whatsapp`: `id`, `estabelecimento_id` (FK), `nome`, `provedor` (`'meta_cloud' | 'sandbox'`), `phone_number_id` (`unique`), `display_phone_number`, `verify_token`, `webhook_secret`, `resposta_automatica` (`boolean NOT NULL DEFAULT true`), `ativo`, `criado_em`.
  - `mensagens_canal_recebidas`: `id`, `estabelecimento_id`, `canal`, `external_message_id`, `remetente_id`, `payload_resumo` (`jsonb`), `recebida_em`; `UNIQUE (estabelecimento_id, canal, external_message_id)`.
  - `mensagens_sandbox_whatsapp`: histórico local do simulador para envio/recebimento sem credenciais Meta.

---

## 4. Revisão e Trade-offs Técnicos (User Review Required)

1. **Dimensão única de embeddings (`vector(768)`) com adaptador `mock` determinístico (SHA-256 n-grams):**
   - Tanto OpenAI (`text-embedding-3-small` com `dimensions: 768`) quanto Google (`gemini-embedding-001` / `text-embedding-004` com `outputDimensionality: 768`) suportam 768 dimensões. No modo `AI_PROVIDER=mock`, a geração local L2-normalizada por tokens/bigramas/3-gramas exercita o índice `pgvector` real em testes e CI sem custo de API, e `text_hash` evita reindexar documentos inalterados.
   - _Risco/trade-off:_ ao trocar de provedor de embeddings após indexar documentos, o `modelo_embedding` diverge; por isso gravaremos `modelo_embedding` em `documentos_conhecimento` e exporemos botão de reindexação na `/agenda`.
2. **Normalização telefônica brasileira com variantes com/sem 9º dígito:**
   - Buscar variantes (`55 + DDD + [8|9] dígitos`) evita clientes duplicados entre cadastro manual da equipe e primeira mensagem do WhatsApp; o trade-off é garantir que as variantes fiquem estritamente isoladas por `estabelecimento_id` (nunca cruzar tenants).
3. **Streaming no `/api/chat` com compatibilidade retroativa:**
   - `/api/chat` manterá resposta JSON (`ChatStateDTO`) por padrão para clientes/testes existentes e ativará streaming (`streamText` via SSE/NDJSON) quando `stream: true` (ou `Accept: text/event-stream`), persistindo a mensagem do atendente e o `RastroTurno` no callback `onFinish` antes do evento final `state`.
4. **Execução das funções Inngest em desenvolvimento e testes:**
   - Os casos de uso assíncronos (`processInboundTurn`, `executeAppointmentReminder`, `ingestKnowledgeDocument`) serão módulos desacoplados em `src/modules/` e `src/inngest/handlers.ts`, permitindo testes de integração determinísticos diretamente contra o PostgreSQL mesmo sem o processo `inngest-cli dev` rodando em paralelo; o `inngest/functions/` envolve esses casos de uso com `step.run`, `debounce` e `step.sleepUntil`.

---

## 5. Mudanças Propostas por Fatia Vertical

### Fatia 1 — Cancelamento/Reagendamento, CRM 360° (`customers`), RAG (`pgvector`), Gestão Web e Streaming/Evals

#### Banco e Infraestrutura

- **[MODIFY] `GLOSSARY.md`**: registrar os 7 novos termos de domínio da Fase 2.
- **[MODIFY] `src/lib/auth.ts`** e **[MODIFY] `src/lib/auth-client.ts`**: ativar plugin `organization()` no servidor (`better-auth/plugins`) com hook `afterCreateOrganization` (provisionando `estabelecimentos` + `configuracoes_ia`) e `organizationClient()` no cliente (`better-auth/client/plugins`).
- **[MODIFY] `src/modules/auth/{repository.ts,service.ts}`**: resolver vínculos pela tabela `member` + `organization` do plugin Better Auth (com suporte a `session.activeOrganizationId` e vínculo para `estabelecimentos.auth_organization_id`), mantendo o isolamento multitenant em `requireStaffOrganizationAccess`.
- **[MODIFY] `src/db/schema.ts`** e **[NEW] `src/db/migrations/0002_phase2_core_knowledge.sql`**: tabelas do plugin `organization` (`organization`, `member`, `invitation`, `session.activeOrganizationId`), `estabelecimentos.auth_organization_id`, `clientes`, `configuracoes_ia`, `documentos_conhecimento`, `chunks_conhecimento` (`vector("embedding", { dimensions: 768 })`) e colunas de cancelamento/reagendamento/CRM/atendimento em `reservas` e `conversas`.
- **[MODIFY] `src/db/seed.ts`**: popular `organization` + `member` do Better Auth (ligados a `estabelecimentos.auth_organization_id`), `configuracoes_ia`, clientes demo com histórico/notas iniciais e documentos de conhecimento fictícios para `salao-ambar` e `barbearia-norte`.
- **[MODIFY] `src/lib/env.ts`** e **[MODIFY] `.env.example`**: adicionar `AI_EMBEDDING_MODEL`.

#### Módulos de Domínio

- **[NEW] `src/modules/customers/{schemas.ts,rules.ts,repository.ts,service.ts}`**:
  - `normalizeBrazilianPhone` e `buildPhoneLookupVariants` em `rules.ts` (tratando DDI `55`, `0` de operadora e 9º dígito).
  - `resolveOrUpsertCustomer`, `getCustomerDossier360` (cliente + reservas + conversas + gasto total calculado no banco), `updateCustomerCrmFields` (`tags`, `notas`, `estagio`), `linkCustomerToConversation`, `listOrganizationCustomers`.
- **[NEW] `src/modules/knowledge/{schemas.ts,rules.ts,embeddings.ts,repository.ts,service.ts}`**:
  - `chunkDocumentText` + `computeDocumentTextHash` em `rules.ts`.
  - `embedTexts` em `embeddings.ts` (`mock` SHA-256 n-gram 768-D, `openai` e `google` via `embed`/`embedMany` do AI SDK v7).
  - `createAndIndexKnowledgeDocument`, `updateKnowledgeDocument` (pula re-embedding se `text_hash` não mudou), `deleteKnowledgeDocument`, `reindexOrganizationKnowledge`, `listKnowledgeDocuments`, `searchKnowledgeChunks` (cosseno `<=>` escopado por `estabelecimento_id` + `ativo = true`).
- **[MODIFY] `src/modules/organizations/{schemas.ts,repository.ts,service.ts}`**:
  - `getAIConfiguration`, `upsertAIConfiguration`.
- **[MODIFY] `src/modules/services/{schemas.ts,repository.ts,service.ts}`**:
  - `createService`, `updateService`, `toggleServiceActive` (escopados a `organizationId`).
- **[MODIFY] `src/modules/professionals/{schemas.ts,repository.ts,service.ts}`**:
  - `createProfessional`, `updateProfessional`, `setProfessionalServices`, `replaceWeeklyAvailability`.
- **[MODIFY] `src/modules/scheduling/{errors.ts,schemas.ts,rules.ts,repository.ts,service.ts}`**:
  - Novos erros tipados: `APPOINTMENT_NOT_FOUND`, `APPOINTMENT_ALREADY_CANCELLED`, `APPOINTMENT_ALREADY_PASSED`, `CANCELLATION_WINDOW_CLOSED`, `RESCHEDULE_WINDOW_CLOSED`.
  - `cancelAppointment(input, { now })` transacional e `rescheduleAppointment(input, { now })` em transação única (cancela original + insere nova com `remarcada_de_reserva_id` + confirma oferta; rollback completo se GIST retornar `23P01`).
  - `listCustomerAppointments(organizationId, { conversationId?, customerId? })`.

#### IA, Streaming e Evals

- **[MODIFY] `src/modules/ai/{schemas.ts,provider.ts,context-builder.ts,tools.ts,mock-provider.ts,service.ts}`**:
  - `context-builder.ts` incorpora `AIConfiguration` e reservas ativas da conversa/cliente.
  - Novas ferramentas em `tools.ts`: `getServiceDetails`, `searchKnowledgeBase`, `transferToHuman`, `listMyAppointments`.
  - `service.ts` adiciona `streamReceptionistTurn` (`streamText` + `stepCountIs(5)` + `onFinish`).
- **[MODIFY] `evals/run-evals.ts`**, **[NEW] `evals/datasets/phase2-scenarios.json`** e **[NEW] `evals/compare-models.ts`**:
  - Novos cenários (RAG de política/cuidados sem alucinar nem vazar outro tenant, detalhes de serviço, cancelamento/reagendamento com janela mínima, transbordo humano) e comparativo lado a lado `openai` vs. `google` com TTFB, latência total, tokens e custo.

#### Rotas HTTP e Interfaces Web

- **[NEW] `src/app/api/chat/cancel/route.ts`** e **[NEW] `src/app/api/chat/reschedule/route.ts`**
- **[MODIFY] `src/app/api/chat/route.ts`**: streaming opcional (`streamText`) mantendo compatibilidade JSON, além de vínculo opcional com `customerPhone` / `customerName`.
- **[NEW] `src/app/api/staff/{services,professionals,knowledge,ai-config,customers,customers/[id],appointments/[id]/cancel,appointments/[id]/reschedule}/route.ts`**
- **[MODIFY] `src/modules/conversations/components/chat-workbench.tsx`**: streaming incremental, botões **"Cancelar"** e **"Remarcar"**, campo opcional de telefone do cliente e banner de transbordo humano.
- **[MODIFY] `src/modules/scheduling/components/agenda-dashboard.tsx`** e **[NEW] `src/modules/{scheduling,customers,knowledge}/components/{catalog-manager.tsx,professionals-manager.tsx,knowledge-manager.tsx,ai-config-panel.tsx,customers-crm-panel.tsx,customer-dossier-sheet.tsx}`**: abas na `/agenda` para Reservas, Clientes (CRM 360°), Serviços, Profissionais, Conhecimento (RAG) e Config. IA.

#### Testes da Fatia 1

- **[NEW] `tests/unit/{customers-rules.test.ts,knowledge-rules.test.ts,scheduling-lifecycle-rules.test.ts}`**
- **[NEW] `tests/integration/{knowledge-rag.test.ts,reschedule-and-cancel.test.ts,customers-crm.test.ts,staff-management-api.test.ts}`**

---

### Fatia 2 — Transactional Outbox, Inngest, Confirmação Textual em 2 Etapas, Lembretes e Console de Transbordo

#### Banco e Infraestrutura

- **[MODIFY] `src/db/schema.ts`** e **[NEW] `src/db/migrations/0003_outbox_reminders.sql`**: `eventos_outbox`, `lembretes_reserva` e colunas de autoria/entrega (`autor_user_id`, `autor_nome`, `canal_mensagem_id`, `status_envio`, `erro_envio`) em `mensagens`.
- **[NEW] `src/infrastructure/outbox/{schemas.ts,repository.ts,service.ts}`**: gravação transacional em `eventos_outbox` e `dispatchPendingOutboxEvents`.
- **[MODIFY] `src/inngest/events.ts`**, **[NEW] `src/inngest/handlers.ts`** e **[MODIFY] `src/inngest/functions/index.ts`**:
  - `processInboundConversationTurn` (debounce configurável por `conversaId`, agregação `aggregatePendingCustomerBurst`, verificação de `status_atendimento === 'ia_ativa'` e `ia_pausada_ate`, guarda determinístico pré-LLM + `runReceptionistTurn`, gravação de `status_envio`).
  - `scheduleAppointmentReminder` (`step.sleepUntil` + revalidação de `status === 'confirmada'` antes do envio + idempotência em `lembretes_reserva`).
  - `cancelAppointmentReminders`, `ingestKnowledgeDocumentJob`, `outboxRelayCron`.

#### Confirmação Textual em 2 Etapas e Transbordo na `/agenda`

- **[NEW] `src/modules/conversations/textual-confirmation.ts`** e **[MODIFY] `src/modules/conversations/{rules.ts,repository.ts,service.ts}`**:
  - Gestão transacional de `acao_pendente`, seleção numérica (`1..N`), bloqueio de ambiguidade, pausa automática por `pausa_humana_horas` e casos de uso de transbordo multi-atendimento (`listHandoffConversations`, `assumeConversationHandoff`, `releaseConversationHandoff`, `sendStaffConversationReply`, `reactivateConversationAi`).
- **[MODIFY] `src/modules/ai/{tools.ts,context-builder.ts,service.ts}`**: ferramentas de preparação (`prepareAppointmentConfirmation`, `prepareAppointmentCancellation`, `prepareAppointmentReschedule`).
- **[NEW] `src/app/api/staff/conversations/[id]/{reply,handoff}/route.ts`** e **[NEW] `src/modules/conversations/components/handoff-console.tsx`**: aba **"Atendimentos / Transbordos"** na `/agenda` com status de entrega das mensagens e controle assumir/devolver/reativar IA.

#### Testes da Fatia 2

- **[NEW] `tests/unit/{textual-confirmation.test.ts,outbox-and-reminders.test.ts}`**
- **[NEW] `tests/integration/{inngest-outbox-pipeline.test.ts,textual-confirmation-and-handoff.test.ts}`**

---

### Fatia 3 — Canal WhatsApp Hexagonal (Meta Cloud API + Simulador Local) e E2E Completo

#### Banco e Infraestrutura

- **[MODIFY] `src/db/schema.ts`** e **[NEW] `src/db/migrations/0004_whatsapp_channel.sql`**: `canais_whatsapp`, `mensagens_canal_recebidas` e `mensagens_sandbox_whatsapp`.
- **[MODIFY] `src/db/seed.ts`**: canais sandbox/demo para `salao-ambar` e `barbearia-norte`.
- **[MODIFY] `src/lib/env.ts`** e **[MODIFY] `.env.example`**: variáveis `WHATSAPP_*`.

#### Port & Adaptadores Hexagonais

- **[NEW] `src/infrastructure/adapters/whatsapp/{port.ts,meta-cloud-adapter.ts,simulated-adapter.ts,factory.ts}`**:
  - `MetaWhatsAppCloudAdapter`: validação `X-Hub-Signature-256`, parser Meta Webhook e filtro contra `fromMe`/grupos/broadcast/newsletters.
  - `SimulatedWhatsAppAdapter`: modo sandbox seguro para testes locais e E2E sem envio externo real.
- **[NEW] `src/modules/conversations/inbound-channel.ts`**: `receiveInboundChannelMessage` (resolução de tenant exclusivamente por `canais_whatsapp.phone_number_id`, deduplicação por `external_message_id`, `resolveOrUpsertCustomer` por variantes de telefone BR, gravação + outbox transacional).

#### Rotas, Sandbox UI e E2E

- **[NEW] `src/app/api/webhooks/whatsapp/route.ts`** (`GET` verify challenge + `POST` HMAC-SHA256 / token do canal + deduplicação + HTTP 200 rápido).
- **[NEW] `src/app/api/sandbox/whatsapp/route.ts`**, **[NEW] `src/app/whatsapp-sandbox/page.tsx`** e **[NEW] `src/modules/conversations/components/{whatsapp-sandbox.tsx,whatsapp-message-text.tsx}`** (suporte a formatação WhatsApp, rajada de mensagens, opções numeradas e inspeção de status).
- **[MODIFY] `tests/e2e/mvp-flow.spec.ts`** e **[NEW] `tests/e2e/phase2-flow.spec.ts`**.

#### Testes da Fatia 3

- **[NEW] `tests/unit/whatsapp-meta-adapter.test.ts`**
- **[NEW] `tests/integration/whatsapp-inbound-e2e.test.ts`**

---

## 6. Plano de Verificação e Critérios de Aceite

Cada fatia só avança para a revisão independente (`reviewer`) e depois para a fatia seguinte após passar integralmente por:

1. **Verificações estáticas e de build:** `pnpm db:migrate`, `pnpm db:seed`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`.
2. **Testes determinísticos (`pnpm test`):** regras puras (incluindo variantes de telefone BR, chunking, guarda pré-LLM, verificação HMAC Meta e filtro anti-grupo) + integração real com PostgreSQL (`pgvector`, atomicidade de reagendamento `23P01`, isolamento de CRM/RAG entre estabelecimentos, deduplicação de outbox/webhook, idempotência de lembretes, confirmação textual em 2 etapas e pausa da IA no transbordo).
3. **Evals de IA (`pnpm evals` + comparativo OpenAI vs. Gemini):** taxa de acerto, aderência RAG sem alucinação de preços, TTFB/latência e custo por conversa.
4. **End-to-End (`pnpm test:e2e`):** Chromium via Playwright validando chat web + cancelamento/reagendamento + RAG + CRUD e CRM 360° na `/agenda` + `/whatsapp-sandbox` + transbordo humano.
