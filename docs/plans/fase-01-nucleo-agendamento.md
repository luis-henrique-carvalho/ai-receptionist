# Plano — Fase 1 / Fatia 1: Núcleo de Catálogo, Disponibilidade e Confirmação Transacional

> **Escopo:** Fatia 1 da Fase 1 (MVP) — implementação do núcleo determinístico de domínio e persistência no PostgreSQL para catálogo de serviços, profissionais, conversas versionadas, geração de ofertas de horário e confirmação transacional idempotente com proteção contra concorrência.
> **Fora de escopo nesta fatia:** Orquestração de IA / Vercel AI SDK (`src/modules/ai/`), interface de chat local e rotas HTTP do visitante (Fatia 2), autenticação da equipe/agenda protegida, Playwright E2E e evals ao vivo (Fatia 3).

---

## 1. Objetivo e Contexto

O repositório já possui a fundação de infraestrutura configurada:

- Schema completo no Drizzle e migrations SQL em [schema.ts](file:///home/luis/repositories/new-repositóries/ai-engineering-in-practice/ai-receptionist/src/db/schema.ts) e [0000_init.sql](file:///home/luis/repositories/new-repositóries/ai-engineering-in-practice/ai-receptionist/src/db/migrations/0000_init.sql), incluindo chaves estrangeiras compostas por `estabelecimento_id`, unicidade `reservas_oferta_unique` e a _Exclusion Constraint_ `reservas_sem_sobreposicao` (`EXCLUDE USING gist`).
- Seed reproduzível em [seed.ts](file:///home/luis/repositories/new-repositóries/ai-engineering-in-practice/ai-receptionist/src/db/seed.ts) com dois tenants fictícios (`salao-ambar` e `barbearia-norte`) para validar isolamento multitenant.
- Esqueleto dos módulos em `src/modules/` ainda vazio (apenas `.gitkeep`).

O objetivo desta fatia é construir a camada de domínio e persistência com fronteiras limpas (`schemas.ts`, `rules.ts`, `repository.ts`, `service.ts`), seguindo os termos do [GLOSSARY.md](file:///home/luis/repositories/new-repositóries/ai-engineering-in-practice/ai-receptionist/GLOSSARY.md) e as regras da [ARCHITECTURE.md](file:///home/luis/repositories/new-repositóries/ai-engineering-in-practice/ai-receptionist/docs/ARCHITECTURE.md), validada por testes unitários e testes de integração reais contra o PostgreSQL (incluindo confirmações concorrentes).

Ao final desta fatia, as ferramentas de IA (`listServices`, `checkAvailability`) e o fluxo de confirmação explícita por oferta da Fatia 2 poderão chamar diretamente os `service.ts` e reutilizar os contratos `schemas.ts` sem duplicar regras de negócio.

---

## 2. Diagramas de Arquitetura

### 2.1 Fronteiras de Módulos e Camadas (`flowchart TD`)

```mermaid
flowchart TD
    subgraph Callers["Consumidores Futuros (Fatias 2 e 3)"]
        ChatAPI["Route Handlers (Chat e Confirmacao)"]
        AITools["Ferramentas de IA (AI SDK + Zod)"]
        AgendaAPI["Dashboard da Equipe"]
    end

    ChatAPI -->|"Contratos Zod (schemas.ts)"| SchedulingSvc
    AITools -->|"Contratos Zod (schemas.ts)"| ServicesSvc
    AITools -->|"Contratos Zod (schemas.ts)"| SchedulingSvc
    AgendaAPI -->|"Contratos Zod (schemas.ts)"| SchedulingSvc

    subgraph Modules["Nucleo Modular (src/modules/)"]
        OrgSvc["organizations/service.ts"]
        ServicesSvc["services/service.ts"]
        ProfSvc["professionals/service.ts"]
        ConvSvc["conversations/service.ts"]
        SchedulingSvc["scheduling/service.ts"]
        PureRules["rules.ts (Regras Puras sem DB)"]

        SchedulingSvc --> PureRules
        SchedulingSvc --> ServicesSvc
        SchedulingSvc --> ProfSvc
        SchedulingSvc --> ConvSvc
        ConvSvc --> PureRules
    end

    subgraph Persistence["Persistencia Server-Only (repository.ts + src/db/)"]
        Repo["Repositories Drizzle Escopados por Tenant"]
        PG[("PostgreSQL (EXCLUDE USING gist)")]
        Repo --> PG
    end

    OrgSvc --> Repo
    ServicesSvc --> Repo
    ProfSvc --> Repo
    ConvSvc --> Repo
    SchedulingSvc --> Repo
```

### 2.2 Máquina de Estados de Oferta de Horário (`stateDiagram-v2`)

```mermaid
stateDiagram-v2
    [*] --> ativa: "gerarOfertas (vinculada a versao_conversa)"
    ativa --> confirmada: "confirmarOferta (transacao + GIST OK)"
    ativa --> invalidada: "atualizarPreferencias (mudanca incompativel)"
    ativa --> invalidada: "confirmarOferta (preco/duracao mudou ou versao superada)"
    ativa --> expirada: "confirmarOferta (inicio <= agora)"
    confirmada --> [*]: "Reserva criada (idempotente por oferta_id)"
    invalidada --> [*]: "Rejeitada (exige nova busca de ofertas)"
    expirada --> [*]: "Rejeitada (exige nova busca de ofertas)"
```

### 2.3 Protocolo de Confirmação Transacional (`sequenceDiagram`)

```mermaid
sequenceDiagram
    autonumber
    actor Caller as "Consumidor (Chat / Teste)"
    participant Svc as "scheduling/service.ts"
    participant Rules as "scheduling/rules.ts"
    participant DB as "PostgreSQL (Transacao)"

    Caller->>Svc: "confirmarOferta(estabelecimentoId, conversaId, ofertaId, agora)"
    Svc->>DB: "BEGIN + SELECT conversas ... FOR UPDATE"
    DB-->>Svc: "conversa (versao atual, preferencias)"
    Svc->>DB: "SELECT ofertas_horario WHERE id AND conversa_id AND estabelecimento_id"
    DB-->>Svc: "oferta (status, versao_conversa, preco/duracao apresentados)"

    alt "Reserva ja existe para oferta_id (idempotencia)"
        Svc->>DB: "SELECT reservas WHERE oferta_id"
        DB-->>Svc: "reserva existente"
        Svc-->>Caller: "{ resultado: 'reutilizou', reserva }"
    else "Oferta inexistente ou de outro tenant/conversa"
        Svc-->>Caller: "Erro tipado: OFERTA_NAO_ENCONTRADA"
    else "Oferta expirada, invalidada ou versao superada"
        Svc-->>Caller: "Erro tipado: OFERTA_INVALIDA / OFERTA_EXPIRADA"
    else "Preco ou duracao do servico atualizados desde a oferta"
        Svc->>DB: "UPDATE ofertas_horario SET status = 'invalidada'"
        Svc-->>Caller: "Erro tipado: OFERTA_DESATUALIZADA (com novos valores)"
    else "Oferta valida — tentar gravar reserva"
        Svc->>Rules: "validarElegibilidadeConfirmacao(...)"
        Svc->>DB: "INSERT INTO reservas (...) ON CONFLICT DO NOTHING / GIST check"
        alt "Sucesso"
            Svc->>DB: "UPDATE ofertas_horario SET status = 'confirmada' + COMMIT"
            Svc-->>Caller: "{ resultado: 'gravou', reserva }"
        else "Conflito GIST (codigo SQL 23P01)"
            Svc->>DB: "ROLLBACK"
            Svc-->>Caller: "Erro tipado: HORARIO_OCUPADO"
        end
    end
```

---

## 3. Decisões de Design e Pontos de Atenção

1. **Manipulação de fuso horário sem dependências externas:**
   - Os cálculos de dia da semana, conversão de `YYYY-MM-DD` + `HH:MM` no fuso do estabelecimento (padrão `America/Sao_Paulo`) e classificação de períodos (`manha`: 06:00–12:00, `tarde`: 12:00–18:00, `noite`: 18:00–22:00) serão feitos com `Intl.DateTimeFormat` nativo em `src/modules/scheduling/rules.ts`, evitando bibliotecas adicionais (ponytail / zero bloat) e mantendo `rules.ts` 100% puro e determinístico com um parâmetro `agora: Date` injetável (preparado para `DEMO_REFERENCE_NOW`).
2. **Granularidade de slots na geração de disponibilidade:**
   - Slots candidatos gerados a partir do início da janela da profissional em incrementos de **30 minutos** (configurável por constante/parâmetro, ex.: 09:00, 09:30, 10:00...), exigindo que `[inicio, inicio + duracaoMinutos)` caiba integralmente na janela de disponibilidade, seja posterior a `agora`, e não colida com nenhuma reserva com `status = 'confirmada'` (horários adjacentes como 14:00–14:45 e 14:45–15:30 são permitidos).
3. **Política de invalidação de ofertas por versionamento da conversa:**
   - Ao atualizar preferências em `conversations/service.ts` dentro de uma transação com `SELECT ... FOR UPDATE` na linha de `conversas`, o campo `versao` é incrementado em +1 sempre que houver mudança relevante (serviço, profissional, orçamento máximo, data ou período).
   - Todas as `ofertas_horario` com `status = 'ativa'` daquela conversa que deixarem de atender às novas preferências (ou quando `versao` avançar) são marcadas como `status = 'invalidada'` com `motivoInvalidacao` explícito na mesma transação. Na confirmação, se `oferta.versaoConversa !== conversa.versao`, a confirmação é bloqueada.
4. **Detecção segura de conflito de agenda no PostgreSQL:**
   - O `INSERT INTO reservas` pode falhar por violação da constraint `reservas_sem_sobreposicao` (PostgreSQL SQLSTATE `23P01` — `exclusion_violation`) ou corrida de `reservas_oferta_unique` (SQLSTATE `23505`).
   - O repositório encapsula o tratamento de erro do driver `postgres` (`postgres.PostgresError`), convertendo `23P01` em erro de domínio tipado (`HorarioOcupadoError`) e tratando `23505` em `oferta_id` com retorno idempotente da reserva já criada.
5. **Isolamento `server-only` vs. Vitest:**
   - Conforme a `ARCHITECTURE.md`, arquivos `repository.ts` e `service.ts` importam `"server-only"`. Como o ambiente `node` do Vitest não resolve o export `react-server` do pacote `server-only`, será adicionado um alias condicional em `vitest.config.ts` apontando `server-only` para um shim vazio de teste, preservando a proteção em tempo de build do Next.js.

---

## 4. Mudanças Propostas (Arquivo por Arquivo)

### 4.1 Módulo `organizations` (`src/modules/organizations/`)

- **[NEW] `src/modules/organizations/schemas.ts`**: Contratos Zod para `EstabelecimentoDTO` (`id`, `slug`, `nome`, `fusoHorario`).
- **[NEW] `src/modules/organizations/repository.ts`**: `import "server-only"`; queries Drizzle para buscar estabelecimento por `id` ou `slug`.
- **[NEW] `src/modules/organizations/service.ts`**: `import "server-only"`; `obterEstabelecimentoPorSlug`, `obterEstabelecimentoPorId` com erro tipado `EstabelecimentoNaoEncontradoError`.

### 4.2 Módulo `services` (`src/modules/services/`)

- **[NEW] `src/modules/services/schemas.ts`**: Schemas Zod para `ListarServicosInput` (`estabelecimentoId`, `orcamentoMaxCentavos?`, `termoBusca?`, `apenasAtivos?`) e `ServicoDTO` (`id`, `estabelecimentoId`, `nome`, `descricao`, `precoCentavos`, `duracaoMinutos`, `ativo`).
- **[NEW] `src/modules/services/rules.ts`**: Funções puras para normalização de busca textual (sem acentos/case-insensitive), filtragem por orçamento máximo em centavos e formatação de preço/duração para apresentação.
- **[NEW] `src/modules/services/repository.ts`**: `import "server-only"`; consultas em `servicos` sempre filtradas por `estabelecimentoId`.
- **[NEW] `src/modules/services/service.ts`**: `import "server-only"`; `listarServicos(input)` e `obterServicoPorId(estabelecimentoId, servicoId)`.

### 4.3 Módulo `professionals` (`src/modules/professionals/`)

- **[NEW] `src/modules/professionals/schemas.ts`**: Schemas Zod para `ProfissionalDTO`, `DisponibilidadeSemanalDTO` (`diaSemana`, `horaInicio`, `horaFim`) e `ListarProfissionaisInput` (`estabelecimentoId`, `servicoId?`, `apenasAtivas?`).
- **[NEW] `src/modules/professionals/repository.ts`**: `import "server-only"`; consultas em `profissionais`, `profissionais_servicos` e `disponibilidades_profissional` escopadas ao `estabelecimentoId`.
- **[NEW] `src/modules/professionals/service.ts`**: `import "server-only"`; `listarProfissionais(input)` e `listarDisponibilidadesPorProfissionais(estabelecimentoId, profissionaisIds)`.

### 4.4 Módulo `conversations` (`src/modules/conversations/`)

- **[NEW] `src/modules/conversations/schemas.ts`**: Schemas Zod para `PreferenciasConversaSchema`, `MensagemDTO`, `AtualizarPreferenciasInput` e `CriarConversaInput`.
- **[NEW] `src/modules/conversations/rules.ts`**: Função pura `detectarMudancaPreferencias(atual, proxima)` e `ofertaCompativelComPreferencias(oferta, novasPreferencias, fusoHorario)` para determinar o motivo de invalidação e se `versao` deve avançar.
- **[NEW] `src/modules/conversations/repository.ts`**: `import "server-only"`; criação/leitura de `conversas` e `mensagens` (com escopo `estabelecimentoId` + `conversaId`), além de update transacional com `FOR UPDATE`.
- **[NEW] `src/modules/conversations/service.ts`**: `import "server-only"`; `criarConversa`, `obterConversa`, `registrarMensagem`, `atualizarPreferenciasConversa` (incrementa `versao` e invalida ofertas incompatíveis na mesma transação).

### 4.5 Módulo `scheduling` (`src/modules/scheduling/`)

- **[NEW] `src/modules/scheduling/schemas.ts`**:
  - `BuscarOfertasInputSchema` (`estabelecimentoId`, `conversaId`, `servicoId?`, `profissionalId?`, `orcamentoMaxCentavos?`, `data?`, `periodo?`, `limiteOfertas?`)
  - `OfertaHorarioDTO`
  - `ConfirmarOfertaInputSchema` (`estabelecimentoId`, `conversaId`, `ofertaId`, `clienteNome?`)
  - `ConfirmarOfertaResult` (`resultado: "gravou" | "reutilizou"`, `reserva: ReservaDTO`)
  - `ListarReservasInputSchema` e `ReservaDTO`
- **[NEW] `src/modules/scheduling/errors.ts`**: Erros tipados de domínio (`SchedulingDomainError` com códigos `SERVICO_NAO_ENCONTRADO`, `PROFISSIONAL_NAO_HABILITADA`, `OFERTA_NAO_ENCONTRADA`, `OFERTA_INVALIDA`, `OFERTA_EXPIRADA`, `OFERTA_DESATUALIZADA`, `HORARIO_OCUPADO`, `CONVERSA_NAO_ENCONTRADA`).
- **[NEW] `src/modules/scheduling/rules.ts`**:
  - Conversão de data/hora local no `fusoHorario` do estabelecimento para `Date` UTC (e formatação inversa para período `manha`/`tarde`/`noite`).
  - `calcularSlotsDisponiveis(...)`: cruza grade semanal (`disponibilidades_profissional`), janela de busca, `agora`, `duracaoMinutos` e `reservas` confirmadas existentes, garantindo ausência de sobreposição e permitindo horários adjacentes (`fimA === inicioB`).
  - `validarOfertaParaConfirmacao(...)`: valida status, `versaoConversa`, expiração (`inicio > agora`), e snapshot de `precoCentavos`/`duracaoMinutos`.
- **[NEW] `src/modules/scheduling/repository.ts`**: `import "server-only"`; queries de `reservas` confirmadas no intervalo, persistência em lote de `ofertas_horario`, lock da conversa + inserção transacional de `reservas` com captura de PostgreSQL `23P01` e `23505`.
- **[NEW] `src/modules/scheduling/service.ts`**: `import "server-only"`;
  - `buscarEGerarOfertas(input, opcoes?: { agora?: Date })`
  - `confirmarOferta(input, opcoes?: { agora?: Date })`
  - `listarReservasPorEstabelecimento(input)`
  - `obterOfertasDaConversa(estabelecimentoId, conversaId)`

### 4.6 Configuração de Testes e Suites (`vitest.config.ts`, `tests/`)

- **[MODIFY] `vitest.config.ts`**: Adicionar alias de teste para `server-only` (apontando para `tests/helpers/server-only-mock.ts`) para permitir testes de integração importando `service.ts` e `repository.ts`.
- **[NEW] `tests/helpers/server-only-mock.ts`**: Módulo vazio para o ambiente Vitest.
- **[NEW] `tests/helpers/db-test-utils.ts`**: Utilitários para garantir seed base carregado, criar conversas/ofertas isoladas por teste e limpar dados criados em `afterEach`/`afterAll` sem corromper o seed de demonstração.
- **[NEW] `tests/unit/services-rules.test.ts`**: Testes de filtragem por orçamento, busca textual normalizada e formatação.
- **[NEW] `tests/unit/conversations-rules.test.ts`**: Testes de detecção de mudança de preferências e compatibilidade de ofertas.
- **[NEW] `tests/unit/scheduling-rules.test.ts`**: Testes puros de cálculo de slots no fuso `America/Sao_Paulo`, bloqueio de sobreposição parcial, permissão de horários adjacentes, filtro por período (`manha`/`tarde`/`noite`) e validação de oferta expirada/desatualizada.
- **[NEW] `tests/integration/scheduling-concurrency.test.ts`**: Testes reais no PostgreSQL cobrindo:
  1. Confirmações concorrentes (`Promise.all`) de duas conversas tentando intervalos parcialmente sobrepostos (ex.: 14:00–15:00 e 14:30–15:30 na mesma profissional) → exatamente 1 `gravou` e 1 `HORARIO_OCUPADO`.
  2. Horários adjacentes (14:00–14:45 e 14:45–15:30) → ambas gravam com sucesso.
  3. Idempotência: repetir `confirmarOferta` com a mesma `ofertaId` devolve `{ resultado: "reutilizou", reserva }` sem criar nova linha.
  4. Isolamento multitenant e escopo de conversa: tentar confirmar oferta pertencente a outro `estabelecimentoId` (`barbearia-norte` vs `salao-ambar`) ou outra `conversaId` falha com `OFERTA_NAO_ENCONTRADA` e grava zero reservas.
  5. Invalidação por mudança de preferência e por mudança de preço/duração do serviço entre a oferta e a confirmação.

---

## 5. Plano de Verificação

### 5.1 Verificações Automatizadas

Após a implementação dos módulos e testes:

1. Garantir banco PostgreSQL ativo via `docker compose up -d` e migrations/seed aplicados (`pnpm db:migrate && pnpm db:seed`).
2. `pnpm typecheck` (`tsc --noEmit`) — zero erros em modo estrito.
3. `pnpm lint` (`eslint .`) — sem erros de lint ou violação de fronteira client/server.
4. `pnpm format:check` — formatação consistente.
5. `pnpm test` (`vitest run`) — execução completa de `tests/base-setup.test.ts`, `tests/unit/*.test.ts` e `tests/integration/*.test.ts` contra o PostgreSQL real.

### 5.2 Critérios de Aceite da Fatia 1

- Todos os testes unitários e de integração no PostgreSQL passam sem mocks do banco na camada de persistência.
- Concorrência real no PostgreSQL (`Promise.all`) garante exatamente 1 reserva gravada em intervalos parcialmente sobrepostos e 2 reservas em horários adjacentes.
- Nenhuma dependência de UI, LLM ou Next.js Route Handler vazada para `src/modules/`.
