# Plano — Fase 1 / Fatia 2: Orquestração de IA, Sessão de Visitante e Chat Local

> **Escopo:** Fatia 2 da Fase 1 (MVP) — implementação da camada de IA (`src/modules/ai/`), sessão assinada de visitante, Route Handlers do chat local (`/api/chat`, `/api/chat/confirm`, `/api/chat/reset`), interface web do chat em português com confirmação explícita por oferta e inspetor de rastro (`R1`–`R6`), além de testes unitários e de integração com `AI_PROVIDER=mock` e PostgreSQL real.
> **Fora de escopo nesta fatia:** Autenticação da equipe e página protegida da agenda (`R7`), suíte completa de `evals/` multi-cenários ao vivo e testes E2E Playwright (Fatia 3).
> **Convenção de idioma:** Todo o código (identificadores, tipos, schemas Zod, ferramentas, erros, comentários e testes) é escrito em **inglês**; prompts de sistema e textos visíveis ao cliente/atendente ficam em **português (PT-BR)**.

---

## 1. Objetivo e Contexto

Com a Fatia 1 concluída e aprovada, o núcleo determinístico em `src/modules/{organizations,services,professionals,conversations,scheduling}/` já expõe serviços `server-only` e contratos Zod para:

- Consultar catálogo e profissionais (`listServices`, `listProfessionals`, `listWeeklyAvailability`);
- Gerenciar conversas com versionamento e invalidação transacional (`createConversation`, `getConversation`, `recordMessage`, `updateConversationPreferences`);
- Gerar ofertas vinculadas à `conversationVersion` (`findAndCreateOffers`) e confirmar reservas com proteção atômica no PostgreSQL (`confirmOffer`).

A Fatia 2 conecta esse núcleo a um fluxo conversacional ponta a ponta para o visitante:

1. O visitante conversa em linguagem natural (PT-BR) no chat local.
2. O módulo `src/modules/ai/` interpreta o pedido, atualiza preferências quando necessário, consulta catálogo/disponibilidade via ferramentas limitadas (com `organizationId` e `conversationId` fechados no servidor) e apresenta ofertas reais.
3. A confirmação nunca acontece por alucinação ou escrita direta do modelo: cada oferta apresentada possui um botão explícito **"Confirmar horário"** acionando `POST /api/chat/confirm`, que valida a sessão assinada do visitante e executa `confirmOffer`.

---

## 2. Diagramas de Arquitetura

### 2.1 Fronteiras de Execução e Autoridade (`flowchart TD`)

```mermaid
flowchart TD
    Visitor["Visitante (Chat Local UI)"] -->|"POST /api/chat (mensagem)"| ChatRoute["Route Handler /api/chat"]
    Visitor -->|"POST /api/chat/confirm (offerId)"| ConfirmRoute["Route Handler /api/chat/confirm"]

    ChatRoute -->|"Valida cookie HMAC (VISITOR_SESSION_SECRET)"| VisitorSession["Visitor Session (HTTP-only Cookie)"]
    ConfirmRoute -->|"Valida cookie HMAC"| VisitorSession

    ChatRoute -->|"Executa turno"| AIRunner["src/modules/ai/service.ts"]
    AIRunner --> Context["Context Builder (agora, fuso, preferencias, ofertas, historico)"]
    AIRunner --> Provider["Provider Adapter (mock | openai | google via AI SDK)"]
    Provider -->|"Tool Calling (maxSteps limitado)"| Tools["src/modules/ai/tools.ts (escopo fechado no servidor)"]

    Tools -->|"listServices"| ServicesSvc["services/service.ts"]
    Tools -->|"listProfessionals"| ProfSvc["professionals/service.ts"]
    Tools -->|"updatePreferences"| ConvSvc["conversations/service.ts"]
    Tools -->|"checkAvailability"| SchedSvc["scheduling/service.ts"]

    ConfirmRoute -->|"Acao explicita (sem LLM)"| SchedSvc
    AIRunner -->|"Registra RastroTurno + OTEL/Langfuse"| ConvSvc
```

### 2.2 Fluxo de Turno e Confirmação Explícita (`sequenceDiagram`)

```mermaid
sequenceDiagram
    autonumber
    actor Client as "Visitante (Browser)"
    participant API as "Next.js Route Handlers"
    participant Cookie as "Signed Visitor Cookie"
    participant AI as "src/modules/ai/"
    participant Domain as "conversations + scheduling"

    Client->>API: "POST /api/chat { message }"
    API->>Cookie: "resolveOrCreateVisitorSession(orgSlug)"
    Cookie-->>API: "{ organizationId, conversationId }"
    API->>Domain: "recordMessage(role: 'customer', content)"
    API->>AI: "runReceptionistTurn({ organizationId, conversationId, message })"
    AI->>Domain: "load conversation + preferences + offers + catalog summary"
    AI->>AI: "generateText (AI SDK ou Mock) com tools escopadas"
    Note over AI,Domain: "Se preferencias mudarem: updateConversationPreferences (versao++)"
    Note over AI,Domain: "checkAvailability -> findAndCreateOffers (gera ofertaIds)"
    AI-->>API: "{ replyText, offerIds, trace: RastroTurno }"
    API->>Domain: "recordMessage(role: 'assistant', offerIds, trace)"
    API-->>Client: "{ conversation, messages, offers, appointments }"

    Client->>API: "POST /api/chat/confirm { offerId, customerName }"
    API->>Cookie: "requireVisitorSession() -> { organizationId, conversationId }"
    API->>Domain: "confirmOffer({ organizationId, conversationId, offerId, customerName })"
    alt "Sucesso (created | reused)"
        API->>Domain: "recordMessage(assistant resumo + trace.efeitoReserva)"
        API-->>Client: "200 OK { outcome, appointment }"
    else "Conflito de agenda (SLOT_OCCUPIED) ou oferta invalida/desatualizada"
        API->>Domain: "recordMessage(assistant explicacao + trace.efeitoReserva: 'rejeitou')"
        API-->>Client: "409 / 400 com codigo de erro e estado atualizado"
    end
```

---

## 3. Decisões de Arquitetura e Trade-offs

1. **Sessão de visitante via cookie HMAC HTTP-only (`VISITOR_SESSION_SECRET`):**
   - `src/lib/env.ts` já define `VISITOR_SESSION_SECRET`. Assinaremos o payload `{ organizationId, conversationId, issuedAt }` com HMAC-SHA256 (`node:crypto`) em cookie HTTP-only (`SameSite=Lax`).
   - Impede que um visitante leia mensagens ou confirme ofertas de outra conversa ou estabelecimento manipulando `conversationId` no corpo da requisição.
2. **Separação estrita entre ferramentas de consulta/estado e confirmação de reserva:**
   - O loop de IA expõe apenas 4 ferramentas (`listServices`, `listProfessionals`, `updatePreferences`, `checkAvailability`). Nenhuma ferramenta cria reservas diretamente.
   - `organizationId` e `conversationId` são injetados por closure no servidor ao instanciar as tools; o schema Zod exposto à LLM não aceita `organizationId` nem `conversationId`.
   - Se a cliente responder apenas com texto ambíguo (ex.: _"quero esse"_), o atendente orienta a clicar no botão **"Confirmar horário"** da opção desejada (alinhado à decisão A2 já aprovada).
3. **Adaptador de provedor (`mock | openai | google`) e `DEMO_REFERENCE_NOW`:**
   - Quando `AI_PROVIDER=mock`, um motor determinístico em `src/modules/ai/mock-provider.ts` interpreta intenções em PT-BR (serviço, orçamento máximo, profissional, data relativa como _"sexta"_, período _"tarde/manhã/noite"_, mudança de pedido e tentativa de confirmação textual), invocando **as mesmas ferramentas reais** (`listServices`, `updateConversationPreferences`, `findAndCreateOffers`) contra o PostgreSQL! Assim, o fluxo de banco, versionamento e invalidação de ofertas é exercitado integralmente mesmo offline.
   - Quando `AI_PROVIDER=openai` ou `google`, usa `generateText` do `ai` (Vercel AI SDK) com `maxSteps: 5`, `experimental_telemetry: { isEnabled: isLangfuseEnabled() }` e mapeamento de uso/custo estimado para `RastroTurno`.
   - A data/hora de referência usa `DEMO_REFERENCE_NOW` (se configurada em env) ou `new Date()`, permitindo demonstrações e testes reproduzíveis (ex.: `2026-12-18T10:00:00-03:00`).
4. **Rastro operacional persistido por turno (`RastroTurno`):**
   - Cada resposta do atendente salva em `mensagens.rastro`: `turnoId`, `modelo`, `provedor`, `latenciaMs`, `tokensEntrada`, `tokensSaida`, `custoEstimadoUsd`, `ferramentas` (nome, argumentos e resumo do retorno sem dados sensíveis) e `efeitoReserva` (`"gravou" | "reutilizou" | "rejeitou" | "nenhum"`), exibido de forma discreta na UI para cumprir `R6`.

---

## 4. Mudanças Propostas (Arquivo por Arquivo)

### 4.1 Sessão de visitante (`src/modules/conversations/`)

- **[NEW] `src/modules/conversations/visitor-session.ts`**: `import "server-only"`; assinatura e verificação HMAC-SHA256 (`createVisitorSessionToken`, `verifyVisitorSessionToken`) com comparação em tempo constante (`timingSafeEqual`), além de helpers para leitura/gravação de cookie no Next.js.

### 4.2 Módulo de IA (`src/modules/ai/`)

- **[NEW] `src/modules/ai/schemas.ts`**: Schemas Zod das entradas/saídas das ferramentas (`ListServicesToolSchema`, `ListProfessionalsToolSchema`, `UpdatePreferencesToolSchema`, `CheckAvailabilityToolSchema`), `RunTurnInputSchema` e `ReceptionistTurnResult`.
- **[NEW] `src/modules/ai/provider.ts`**: `import "server-only"`; resolução do modelo (`openai` / `google` / `mock`) a partir de `getServerEnv()` e estimativa simples de custo por modelo/tokens.
- **[NEW] `src/modules/ai/context-builder.ts`**: `import "server-only"`; montagem do system prompt em PT-BR e contexto estruturado do turno (data/hora de referência no fuso do estabelecimento, catálogo resumo, preferências atuais, ofertas ativas e histórico recente).
- **[NEW] `src/modules/ai/tools.ts`**: `import "server-only"`; criação das ferramentas Vercel AI SDK com escopo fechado no servidor (`organizationId`, `conversationId`, `now`) + registro estruturado de cada chamada (`ToolCallTrace`) para `RastroTurno`.
- **[NEW] `src/modules/ai/mock-provider.ts`**: `import "server-only"`; orquestrador determinístico para `AI_PROVIDER=mock` que aciona as mesmas `tools` de catálogo/preferências/disponibilidade e gera respostas em PT-BR para os cenários do PRD (pedido típico, ajuste de serviço/profissional, orçamento sem opções, pedido de esclarecimento em confirmação textual).
- **[NEW] `src/modules/ai/service.ts`**: `import "server-only"`; `runReceptionistTurn(input)` orquestrando histórico, chamada ao provedor (`mock` ou AI SDK `generateText` com `maxSteps: 5`), fallback seguro para falhas de LLM, cálculo de latência e retorno de `{ reply, offerIds, trace }`.

### 4.3 API Routes do Chat Local (`src/app/api/chat/`)

- **[NEW] `src/app/api/chat/route.ts`**:
  - `GET`: resolve sessão de visitante (ou retorna estado vazio para o estabelecimento demo `salao-ambar`), retorna conversa, mensagens, ofertas (com status atual) e reservas confirmadas da conversa.
  - `POST`: valida `{ message, organizationSlug? }`, cria/valida sessão assinada, grava mensagem do cliente, executa `runReceptionistTurn`, grava mensagem do atendente com `offerIds` e `trace`, e devolve JSON atualizado + cookie HTTP-only.
- **[NEW] `src/app/api/chat/confirm/route.ts`**:
  - `POST`: exige cookie de sessão de visitante válido, valida `{ offerId, customerName? }`, chama `confirmOffer`, grava mensagem de confirmação (ou conflito/desatualização com `efeitoReserva`) e devolve status HTTP apropriado (`200`, `409` para `SLOT_OCCUPIED`, `400`/`404` para oferta inválida/não encontrada).
- **[NEW] `src/app/api/chat/reset/route.ts`**:
  - `POST`: limpa o cookie de visitante (ou cria nova conversa) para reiniciar a demonstração local.

### 4.4 Interface Web do Chat Local (`src/app/` + `src/modules/ai/components/` ou `src/modules/conversations/components/`)

- **[NEW] `src/modules/conversations/components/chat-workbench.tsx`**: Client Component (`"use client"`) composto com `Card`, `Button`, `Input`, `Badge`, `Alert`, `Separator`:
  - Histórico de mensagens com formatação clara e estado de carregamento acessível (`aria-busy`, labels vinculadas);
  - Cards de `TimeSlotOfferDTO` exibidos junto aos turnos do atendente com serviço, profissional, data/hora local, duração, preço formatado (`R$`), badge de status e botão explícito **"Confirmar horário"** (desabilitado se invalidada/expirada/confirmada);
  - Card de resumo da reserva confirmada + campo opcional de nome da cliente + botão "Nova conversa";
  - Painel expansível **"Rastro do turno"** exibindo modelo, provedor, latência, ferramentas invocadas (argumentos e resumo) e `efeitoReserva`.
- **[MODIFY] `src/app/page.tsx`**: Substituir a página placeholder atual pela entrada direta do chat de atendimento do estabelecimento de demonstração (`Salão Âmbar (Demo)`) carregando estado inicial no Server Component (ou linkando claramente para o fluxo principal), mantendo a estética limpa com tokens semânticos do Tailwind/shadcn.

### 4.5 Testes da Fatia 2 (`tests/`)

- **[NEW] `tests/unit/visitor-session.test.ts`**: Testes de assinatura HMAC, expiração/tampering de token e rejeição de assinatura adulterada.
- **[NEW] `tests/unit/ai-context-and-tools.test.ts`**: Testes do `context-builder`, normalização de intenções do `mock-provider` e garantia de que as tools ignoram qualquer tentativa de sobrescrever tenant/conversa.
- **[NEW] `tests/integration/chat-flow.test.ts`**: Testes contra o PostgreSQL real exercitando `runReceptionistTurn` (`AI_PROVIDER=mock`) + `confirmOffer`:
  1. Pedido típico em PT-BR → gera ofertas válidas vinculadas à conversa e persiste `RastroTurno`.
  2. Mudança de preferência (ex.: troca de serviço ou profissional) → incrementa `versao` e invalida ofertas anteriores.
  3. Orçamento sem opções → resposta clara sem ofertas inventadas.
  4. Confirmação explícita → grava reserva; tentativa concorrente/posterior de outra conversa recebe `SLOT_OCCUPIED` e orienta nova escolha.
  5. Segurança da sessão de visitante → token de outra conversa/estabelecimento não acessa nem confirma oferta alheia.

---

## 5. Plano de Verificação

1. `pnpm typecheck` (`tsc --noEmit`)
2. `pnpm lint` (`eslint .`)
3. `pnpm exec prettier --check src/modules src/app tests`
4. `pnpm test` (suítes da Fatia 1 + novos testes unitários e de integração da Fatia 2 no PostgreSQL real)
5. `pnpm build` (garantir que o build Next.js App Router compila sem vazamento de `server-only` para Client Components)
6. Subir `pnpm dev` localmente e verificar manualmente no browser (`http://localhost:3005`) ou via curl/Playwright smoke o carregamento do chat, criação de oferta e confirmação explícita.
