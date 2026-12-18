# Plano — Fase 1 / Fatia 3: Autenticação da Equipe, Agenda Restrita, Evals e E2E

> **Escopo:** Fatia 3 (final) da Fase 1 (MVP) — implementação da autenticação e isolamento multitenant para a equipe (`src/modules/auth/`, `/login`, `/agenda`, `/api/agenda`), suíte de avaliações reproduzíveis (`evals/datasets/mvp-scenarios.json` + `evals/run-evals.ts`) e verificação end-to-end com Playwright (`tests/e2e/`), cobrindo o requisito `R7` e fechando todos os critérios de validação do [PRD.md](file:///home/luis/repositories/new-repositóries/ai-engineering-in-practice/ai-receptionist/docs/PRD.md).
> **Convenção de idioma:** Todo o código (identificadores, tipos, schemas Zod, erros, comentários e testes) é escrito em **inglês**; rótulos e textos de interface para a equipe/visitante ficam em **português (PT-BR)**.

---

## 1. Objetivo e Contexto

Com as Fatias 1 (`fc99fce`) e 2 (`21d1fc7`) concluídas, o visitante já conversa no chat local, recebe ofertas reais vinculadas à versão da conversa e confirma horários com garantia transacional no PostgreSQL (`EXCLUDE USING gist`).

Para concluir o MVP definido no [PRD.md](file:///home/luis/repositories/new-repositóries/ai-engineering-in-practice/ai-receptionist/docs/PRD.md), faltam três pilares:

1. **Acesso restrito da equipe à agenda (`R7`):** Login/logout com Better Auth e verificação estrita de vínculo em `vinculos_estabelecimento`, garantindo que visitantes, sessões encerradas e gestores de outro estabelecimento não acessem dados alheios.
2. **Avaliações de IA reproduzíveis (`R6` e métricas de qualidade/latência/custo):** Conjunto fixo cobrindo os 5 cenários do PRD, executável em modo `mock` (offline) ou contra provedores reais (`openai` / `google`).
3. **Verificação E2E no navegador (Playwright):** Fluxo completo do chat visitante → confirmação → login da responsável → conferência da reserva na agenda → bloqueio após logout.

---

## 2. Diagramas de Arquitetura

### 2.1 Autenticação e Isolamento Multitenant da Agenda (`flowchart TD`)

```mermaid
flowchart TD
    Browser["Browser (Visitante / Equipe)"] -->|"GET /agenda ou /api/agenda"| AuthGuard["src/modules/auth/service.ts"]
    Browser -->|"POST /api/auth/sign-in/email"| BetterAuth["Better Auth (/api/auth/[...all])"]

    AuthGuard -->|"1. Valida sessao"| BetterAuth
    BetterAuth -->|"userId"| AuthGuard
    AuthGuard -->|"2. Consulta vinculos_estabelecimento"| AuthRepo["src/modules/auth/repository.ts"]
    AuthRepo --> PG[("PostgreSQL")]

    AuthGuard -->|"Sem sessao"| Deny401["401 Unauthorized / Redirect /login"]
    AuthGuard -->|"Sem vinculo com o tenant"| Deny403["403 Forbidden"]
    AuthGuard -->|"Sessao + vinculo validos (organizationId)"| SchedSvc["scheduling/service.ts (listAppointments)"]
    SchedSvc --> PG
```

### 2.2 Fluxo Ponta a Ponta (Visitante → Equipe) (`sequenceDiagram`)

```mermaid
sequenceDiagram
    autonumber
    actor Visitor as "Visitante"
    actor Staff as "Responsavel (Salao Ambar)"
    participant Chat as "Chat Local (/)"
    participant Login as "Login (/login + Better Auth)"
    participant Agenda as "Agenda (/agenda + /api/agenda)"
    participant DB as "PostgreSQL"

    Visitor->>Chat: "Envia pedido e confirma oferta"
    Chat->>DB: "Grava reserva em Salao Ambar"
    Staff->>Agenda: "Acessa /agenda sem sessao"
    Agenda-->>Staff: "Redirect /login (API retorna 401)"
    Staff->>Login: "Entra com responsavel@salao-ambar.demo"
    Login->>DB: "Valida credenciais e cria sessao"
    Staff->>Agenda: "Consulta agenda do Salao Ambar"
    Agenda->>DB: "Valida vinculo e lista reservas do tenant"
    Agenda-->>Staff: "Exibe reserva criada pelo visitante"
    Staff->>Agenda: "Tenta acessar ?organizationSlug=barbearia-norte"
    Agenda-->>Staff: "403 Forbidden (isolamento multitenant)"
    Staff->>Login: "Logout (signOut)"
    Staff->>Agenda: "Requisita /api/agenda com cookie encerrado"
    Agenda-->>Staff: "401 Unauthorized"
```

---

## 3. Decisões de Arquitetura e Trade-offs

1. **Autorização por vínculo em `vinculos_estabelecimento` antes de adotar plugin `organization`:**
   - O schema já migrado possui `vinculos_estabelecimento` (`user_id`, `estabelecimento_id`, `papel`) populado no [seed.ts](file:///home/luis/repositories/new-repositóries/ai-engineering-in-practice/ai-receptionist/src/db/seed.ts) para dois tenants (`salao-ambar` e `barbearia-norte`), enquanto `ARCHITECTURE.md` marca o plugin `organization` do Better Auth como "sob demanda".
   - Construir `src/modules/auth/` sobre a sessão Better Auth + tabela `vinculos_estabelecimento` evita migrations extras no MVP, respeita o isolamento multitenant e mantém um ponto único de troca (`getStaffSessionContext` / `requireStaffOrganizationAccess`) caso o plugin `organization` entre depois.
2. **Evals executáveis offline (`mock`) e online (`openai` / `google`) com limpeza isolada:**
   - `evals/run-evals.ts` cria conversas temporárias para cada cenário do dataset e remove esses registros ao final (`finally`), preservando o estado limpo do banco demo.
   - Em cada caso, valida chamadas de ferramenta, aderência de preço/duração ao catálogo real, invalidação de oferta após mudança de preferência, bloqueio de confirmação ambígua e recuperação de conflito, emitindo resumo com taxa de sucesso, latência por turno/caso, tokens e custo estimado.
3. **E2E Playwright desacoplado de chaves externas de LLM:**
   - `tests/e2e/mvp-flow.spec.ts` roda com o app configurado em `AI_PROVIDER=mock` e PostgreSQL real, garantindo execução determinística, rápida e gratuita em CI e localmente, além de atualizar [health.spec.ts](file:///home/luis/repositories/new-repositóries/ai-engineering-in-practice/ai-receptionist/tests/e2e/health.spec.ts) para refletir a página inicial real do chat.

---

## 4. Mudanças Propostas (Arquivo por Arquivo)

### 4.1 Módulo `auth` (`src/modules/auth/`)

- **[NEW] `src/modules/auth/schemas.ts`**: Schemas Zod para `LoginInputSchema` (`email`, `password`), `StaffMembershipDTO` (`organizationId`, `organizationSlug`, `organizationName`, `timezone`, `role`) e `StaffSessionContextDTO`.
- **[NEW] `src/modules/auth/repository.ts`**: `import "server-only"`; `findStaffMembershipsByUserId(userId)` consultando `vinculos_estabelecimento` + `estabelecimentos`.
- **[NEW] `src/modules/auth/service.ts`**: `import "server-only"`; `StaffUnauthorizedError` (`401`), `StaffForbiddenError` (`403`), `getStaffSessionContext(requestHeaders)` e `requireStaffOrganizationAccess(requestHeaders, requestedOrganizationSlug?)`.
- **[NEW] `src/modules/auth/components/login-form.tsx`**: Client Component (`"use client"`) usando `react-hook-form` + `zodResolver` + `authClient.signIn.email`, acessível por teclado (`Label`, `Input`, `Field`, `Alert`, `Button`), com atalho visual discreto exibindo a conta fictícia de demonstração (`responsavel@salao-ambar.demo`).

### 4.2 Rotas e Páginas da Agenda (`src/app/` + `src/modules/scheduling/components/`)

- **[NEW] `src/app/api/agenda/route.ts`**: `GET` protegida por `requireStaffOrganizationAccess(request.headers, organizationSlug)`, validando filtros opcionais (`date`, `professionalId`) via Zod e retornando estabelecimento autorizado, profissionais, serviços e reservas (`listAppointments`). Mapeia `StaffUnauthorizedError` → `401` e `StaffForbiddenError` → `403`.
- **[NEW] `src/modules/scheduling/components/agenda-dashboard.tsx`**: Client Component (`"use client"`) exibindo cabeçalho com estabelecimento e responsável logado, botão **"Sair"** (`authClient.signOut` + redirecionamento para `/login`), filtros por profissional/status, lista/cards de reservas confirmadas (horário local, cliente, serviço, profissional, valor) e link de volta para o chat.
- **[NEW] `src/app/login/page.tsx`**: Server Component que redireciona para `/agenda` se já houver sessão válida ou renderiza `LoginForm`.
- **[NEW] `src/app/agenda/page.tsx`**: Server Component protegido (`getStaffSessionContext` → `redirect("/login")` se nulo; exibe estado de acesso negado se sem vínculo), carregando dados iniciais da agenda do tenant autorizado.
- **[MODIFY] `src/modules/conversations/components/chat-workbench.tsx`**: Adicionar botão/link `"Área da equipe"` para `/agenda` no cabeçalho do chat.

### 4.3 Suíte de Avaliações (`evals/`)

- **[NEW] `evals/datasets/mvp-scenarios.json`**: Conjunto fixo de 5 cenários fictícios cobrindo todos os requisitos de avaliação do PRD:
  1. `typical_booking_request`: pedido típico dentro do orçamento e período;
  2. `preference_adjustment`: troca de serviço/profissional invalidando ofertas antigas;
  3. `budget_no_options`: orçamento abaixo do catálogo sem inventar opções;
  4. `ambiguous_confirmation`: texto tentando confirmar sem clicar no botão (zero reservas gravadas);
  5. `slot_conflict_recovery`: ocupação concorrente prévia gerando `SLOT_OCCUPIED` e oferta alternativa.
- **[MODIFY] `evals/run-evals.ts`**: Executor estruturado que carrega o dataset, executa cada cenário usando `DEMO_REFERENCE_NOW` (e cleanup garantido ao final), valida asserções determinísticas por caso (ferramentas esperadas, aderência de preço/duração, efeito na reserva) e imprime relatório consolidado com taxa de acerto, latência média, tokens e custo estimado por conversa.

### 4.4 Testes de Integração e E2E (`tests/`)

- **[NEW] `tests/integration/auth-and-agenda.test.ts`**: Testes reais contra PostgreSQL + `auth.api.signInEmail` / `auth.api.signOut` + `GET /api/agenda` provando:
  1. Visitante sem sessão recebe `401`;
  2. Conta `responsavel@salao-ambar.demo` consulta a agenda do `salao-ambar` e enxerga reservas gravadas;
  3. Após logout (`signOut`), o cookie encerrado recebe `401`;
  4. Conta `gestor@barbearia-norte.demo` recebe `403` ao pedir `organizationSlug=salao-ambar` e vê apenas reservas da `barbearia-norte`.
- **[MODIFY] `tests/e2e/health.spec.ts`**: Atualizar asserção de heading para refletir o chat local em `/` (`Salão Âmbar (Demo)`) + healthcheck.
- **[NEW] `tests/e2e/mvp-flow.spec.ts`**: Fluxo E2E completo em Chromium via Playwright:
  - Visitante envia pedido no chat, recebe ofertas reais, clica em **"Confirmar horário"** e confirma a reserva;
  - Tenta acessar `/agenda` sem login e é redirecionado para `/login`;
  - Faz login com `responsavel@salao-ambar.demo` / `SenhaDemo!2026`, visualiza na `/agenda` a reserva recém-criada pelo visitante e testa logout bloqueando novo acesso.

---

## 5. Plano de Verificação

1. `pnpm typecheck`
2. `pnpm lint`
3. `pnpm exec prettier --check src/modules src/app evals tests`
4. `pnpm test` (unitários + integração no PostgreSQL incluindo `auth-and-agenda.test.ts`)
5. `pnpm evals` (executando os 5 cenários do `mvp-scenarios.json` e registrando taxa de acerto, latência e custo)
6. `pnpm build`
7. `pnpm test:e2e` (Playwright executando `health.spec.ts` e `mvp-flow.spec.ts` contra o servidor Next.js e PostgreSQL reais)
