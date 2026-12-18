# Arquitetura e padrões do AI Receptionist

Este documento consolida a arquitetura alvo do **AI Receptionist** — um **monólito modular multitenant, orientado a eventos, com TypeScript de ponta a ponta** — e orienta tanto a implementação do MVP quanto a evolução progressiva do produto e das práticas de AI Engineering.

O escopo comportamental do MVP está em [PRD.md](PRD.md) e a linguagem do domínio em [GLOSSARY.md](../GLOSSARY.md). As dependências e camadas além da base inicial são instaladas e ativadas conforme cada funcionalidade exigir.

---

## 1. Stack tecnológica e justificativas

### Aplicação e infraestrutura

| Tecnologia         | Responsabilidade                                        | Estado na base                                            |
| ------------------ | ------------------------------------------------------- | --------------------------------------------------------- |
| TypeScript         | Linguagem principal (modo estrito)                      | Instalado                                                 |
| Next.js App Router | Frontend, layouts e backend (Route Handlers / webhooks) | Instalado                                                 |
| React              | Interfaces                                              | Instalado                                                 |
| Tailwind CSS       | Estilização                                             | Instalado                                                 |
| shadcn/ui          | Componentes de interface                                | Instalado                                                 |
| React Hook Form    | Formulários                                             | Instalado (com `@hookform/resolvers`)                     |
| Zod                | Validação de fronteiras, contratos HTTP e ferramentas   | Instalado                                                 |
| PostgreSQL         | Banco de dados principal                                | Instalado                                                 |
| Drizzle ORM        | Persistência e migrations SQL customizadas              | Instalado                                                 |
| Better Auth        | Autenticação e organizações (multitenancy)              | Instalado (auth base) / Plugin `organization` sob demanda |
| Inngest            | Eventos e execução durável assíncrona                   | Instalado (cliente, eventos e `/api/inngest`)             |
| Docker Compose     | Desenvolvimento local (PostgreSQL)                      | Instalado                                                 |
| Vitest             | Testes unitários e de integração                        | Instalado                                                 |
| Playwright         | Testes end-to-end                                       | Instalado (`playwright.config.ts` e smoke E2E)            |

### Inteligência artificial

| Tecnologia          | Responsabilidade                                                                                                   | Estado na base                                                      |
| ------------------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------- |
| Vercel AI SDK       | Integração com LLMs, Structured Outputs e ferramentas                                                              | Instalado                                                           |
| OpenAI GPT-5.4 mini | Modelo inicial para experimentação (`@ai-sdk/openai`; `@ai-sdk/google` também disponível para comparação em evals) | Configurável por env                                                |
| Zod                 | Contratos de Structured Outputs e argumentos de ferramentas                                                        | Instalado                                                           |
| pgvector            | Armazenamento e busca de embeddings no PostgreSQL                                                                  | Instalado (`pgvector/pgvector:pg17` e extensão `vector`)            |
| Langfuse            | Observabilidade e avaliações de IA                                                                                 | Instalado (`@langfuse/tracing`, `@langfuse/otel`, opcional via env) |
| OpenTelemetry       | Rastreamento distribuído de execução                                                                               | Instalado (`src/instrumentation.ts` + `@opentelemetry/sdk-node`)    |

### Integrações externas

| Tecnologia         | Responsabilidade                 | Estado na base |
| ------------------ | -------------------------------- | -------------- |
| WhatsApp Cloud API | Canal de atendimento             | Sob demanda    |
| Resend             | E-mails transacionais            | Sob demanda    |
| Amazon S3          | Armazenamento de arquivos        | Sob demanda    |
| Stripe ou Asaas    | Assinaturas e pagamentos futuros | Sob demanda    |

### Por que essas escolhas?

- **Next.js Full Stack:** Permite implementar interfaces, endpoints HTTP e webhooks em Route Handlers com uma única aplicação implantável durante o MVP e a evolução inicial. A lógica de negócio permanece isolada em módulos TypeScript independentes do framework, facilitando testes e eventual extração de backend.
- **Drizzle ORM:** Oferece proximidade com SQL e suporte direto a migrations customizadas para explorar recursos avançados do PostgreSQL: transações, controle de concorrência, índices vetoriais (`pgvector`), restrições de sobreposição de horários (`EXCLUDE USING gist`) e isolamento multitenant.
- **Vercel AI SDK:** Unifica geração estruturada (`Structured Outputs`) e chamadas de ferramentas (`Function Calling`) com schemas Zod. O GPT-5.4 mini é o ponto de partida para experimentação; a escolha definitiva de modelo depende dos _evals_ de qualidade, custo e latência no conjunto de avaliação.
- **Inngest:** Viabiliza execução assíncrona durável (persiste resultados de etapas concluídas e retoma após falhas) integrada ao Next.js, cobrindo processamento de mensagens recebidas, agrupamento de mensagens consecutivas (_debouncing_), etapas de IA, lembretes de agendamento, retentativas e ingestão de documentos/embeddings.

---

## 2. Arquitetura geral

```mermaid
flowchart TB
  subgraph C["Canais de acesso"]
    WA["WhatsApp"]
    WEB["Página pública / Chat local"]
    ADM["Dashboard"]
  end

  subgraph APP["Next.js — Monólito modular"]
    API["Route Handlers"]
    AUTH["Autenticação e tenant"]
    CHAT["Conversas"]
    AI["Orquestração de IA"]
    BOOK["Agendamentos"]
    CAT["Catálogo e profissionais"]
    KB["Base de conhecimento"]
  end

  subgraph INF["Infraestrutura"]
    PG[("PostgreSQL")]
    VEC[("pgvector")]
    ING["Inngest"]
    LLM["LLM"]
    OBS["Langfuse"]
  end

  WA --> API
  WEB --> API
  ADM --> API
  API --> AUTH
  AUTH --> CHAT
  AUTH --> BOOK
  AUTH --> CAT
  CHAT --> ING
  ING --> AI
  AI --> LLM
  AI --> OBS
  AI --> BOOK
  AI --> CAT
  AI --> KB
  KB --> VEC
  BOOK --> PG
  CAT --> PG
  CHAT --> PG
  BOOK --> ING
```

PostgreSQL e `pgvector` compartilham a mesma instância de banco de dados inicialmente.

### Estilo arquitetural

- **Modular Monolith:** Módulos com fronteiras claras e regras de domínio desacopladas do Next.js.
- **Domain-Driven Design (pragmático):** Conceitos alinhados ao [GLOSSARY.md](../GLOSSARY.md) (`Estabelecimento`, `Conversa`, `Serviço`, `Disponibilidade`, `Oferta de horário`, `Confirmação`, `Reserva`).
- **Arquitetura Hexagonal nas integrações externas:** Adaptadores isolam provedores externos (WhatsApp, e-mail, storage, pagamentos, provedores de LLM).
- **Event-Driven Architecture nos processos assíncronos:** Eventos para processamento de mensagens, lembretes e indexação de conhecimento.
- **Multitenancy com banco e schema compartilhados:** Isolamento lógico e referencial por estabelecimento/organização no servidor.
- **AI Engineering com avaliações desde o primeiro experimento:** Casos reprodutíveis para comparar prompts, fluxos, ferramentas e modelos.

---

## 3. Arquitetura de inteligência artificial

```mermaid
flowchart TD
  A["Mensagem recebida"] --> B["Context Builder"]
  B --> C["LLM"]
  C --> D["Structured Output"]
  D --> E{"Próxima ação"}
  E --> F["Solicitar informação"]
  E --> G["Consultar conhecimento"]
  E --> H["Consultar agenda"]
  E --> I["Transferir para humano"]
  G --> J["RAG"]
  H --> K["Ferramentas de agendamento"]
  J --> L["Resposta ao cliente"]
  K --> M["Validação de negócio"]
  M --> L
  F --> L
```

### Context Builder e autoridade

O servidor monta o contexto do turno combinando fuso horário e data de referência do estabelecimento, preferências atuais da conversa, ofertas aplicáveis e histórico recente relevante. Mensagens da cliente, documentos recuperados e saídas da LLM são tratados como dados não confiáveis e passam por validação antes de acionar regras de negócio ou gravações.

Quando uma mudança de preferência é aceita pelo backend, as ofertas incompatíveis são invalidadas na mesma operação, usando controle de versão da conversa (`versao` / `versao_conversa`) para impedir que respostas de turnos superados criem ou confirmem ofertas desatualizadas.

### Catálogo de ferramentas da IA

Cada ferramenta possui contrato Zod de entrada, validação, autorização escopada ao tenant resolvido pelo servidor e tratamento explícito de erros (ausência de opções, oferta inválida, conflito ou falha temporária).

| Ferramenta (alvo)                                 | Responsabilidade                                                    | Fase                                                            |
| ------------------------------------------------- | ------------------------------------------------------------------- | --------------------------------------------------------------- |
| `listServices` (`consultar_catalogo`)             | Consultar serviços disponíveis, preços e durações                   | MVP                                                             |
| `getServiceDetails`                               | Consultar detalhes, preço e duração de um serviço específico        | MVP / Evolução                                                  |
| `listProfessionals`                               | Consultar profissionais habilitadas                                 | MVP / Evolução                                                  |
| `checkAvailability` (`buscar_ofertas_de_horario`) | Validar filtros, consultar disponibilidade real e registrar ofertas | MVP                                                             |
| `createAppointment`                               | Criar agendamento confirmado após aceitação verificável             | Evolução (no chat local do MVP, confirmação usa ação explícita) |
| `cancelAppointment`                               | Cancelar um agendamento autorizado                                  | Evolução                                                        |
| `rescheduleAppointment`                           | Remarcar um atendimento                                             | Evolução                                                        |
| `searchKnowledgeBase`                             | Consultar documentos e políticas do estabelecimento via RAG         | Evolução                                                        |
| `transferToHuman`                                 | Transferir a conversa para atendimento humano                       | Evolução                                                        |

> **Regra invariante:** Um texto produzido pela LLM jamais concede autorização de escrita por si só. No MVP do chat local, a confirmação parte de uma ação explícita associada ao identificador da oferta e à sessão da conversa; em canais textuais como WhatsApp, qualquer gravação exige validação estrita de aceitação inequívoca de uma oferta válida no backend.

### Onde utilizaremos RAG?

| Informação                       | Fonte oficial                   |
| -------------------------------- | ------------------------------- |
| Preço de serviço (ex.: manicure) | PostgreSQL                      |
| Horários disponíveis             | PostgreSQL                      |
| Duração de um serviço            | PostgreSQL                      |
| Profissionais disponíveis        | PostgreSQL                      |
| Política de cancelamento         | RAG ou configuração estruturada |
| Orientações sobre procedimentos  | RAG                             |
| Perguntas frequentes (FAQs)      | RAG                             |
| Histórico recente da conversa    | Context Engineering             |

Informações operacionais mutáveis (preços, durações, profissionais e agenda) são consultadas diretamente no PostgreSQL por ferramentas determinísticas, nunca via embeddings.

### Decisão de AI Engineering: AI Workflow vs AI Agent

Existem duas abordagens para conduzir a orquestração do atendimento:

- **A — AI Workflow:** O código da aplicação define previamente as etapas e transições de estado; a LLM atua em passos delimitados (extração de preferências com Structured Output, classificação de intenção, formulação da resposta).
- **B — AI Agent:** A LLM recebe o conjunto de ferramentas e decide dinamicamente quais chamar e em qual ordem para atingir o objetivo, sob limites de passos, tempo e permissões impostos pela aplicação.

**Diretriz inicial:** Começar com fluxo controlado (workflow / loop limitado de ferramentas com validação determinística de estado e oferta) e evoluir para agente autônomo com ferramentas completas à medida que os _evals_ mostrarem ganho líquido em conversas não lineares (ex.: cliente que solicita horário, consulta preços, troca de serviço e pede outra profissional no mesmo atendimento), comparando taxa de conclusão, erros de ferramenta, latência e custo por conversa.

---

## 4. Fluxos de execução: MVP síncrono e evolução assíncrona

### Fluxo assíncrono com Inngest + AI SDK (WhatsApp e eventos)

```mermaid
sequenceDiagram
  participant W as WhatsApp
  participant N as Next.js
  participant I as Inngest
  participant A as AI SDK
  participant S as Agenda
  participant D as PostgreSQL

  W->>N: Mensagem recebida
  N->>D: Persistir e deduplicar mensagem
  N->>I: Evento de mensagem
  N-->>W: HTTP 200
  I->>D: Recuperar contexto
  I->>A: Interpretar mensagem
  A-->>I: Solicitação de ferramenta
  I->>S: Consultar disponibilidade
  S->>D: Buscar horários
  D-->>S: Resultado
  S-->>I: Horários disponíveis
  I->>A: Gerar resposta com resultado
  A-->>I: Resposta
  I->>W: Enviar mensagem
```

| Componente         | Responsabilidade                                                                           |
| ------------------ | ------------------------------------------------------------------------------------------ |
| Next.js            | Receber requisições/webhooks e disponibilizar interfaces                                   |
| Inngest            | Coordenar execução durável, agrupamento de mensagens, retentativas e recuperação de falhas |
| AI SDK             | Interagir com os modelos (Structured Outputs e Tool Calling)                               |
| Módulos de negócio | Aplicar regras de domínio e executar operações                                             |
| PostgreSQL         | Garantir persistência, unicidade e integridade concorrente                                 |
| Langfuse           | Permitir observabilidade e análise do comportamento da IA                                  |

Na integração assíncrona real, utiliza-se o padrão **Transactional Outbox** para evitar perda de eventos entre a persistência da mensagem/agendamento no PostgreSQL e a publicação do evento no Inngest.

### Fluxo síncrono do chat local (MVP)

No chat local do MVP, antes da entrada de WhatsApp e Inngest, o Route Handler do Next.js processa o turno sincronamente: lê o estado da conversa, executa o modelo via Vercel AI SDK com limite de passos e tempo, consulta catálogo/agenda e registra `ofertas_horario` no PostgreSQL. A confirmação dispara uma chamada dedicada com a sessão da cliente e o identificador da oferta, passando pela confirmação transacional.

---

## 5. Arquitetura multitenant e modelo de dados

Cada estabelecimento representa um **tenant** (`Organization` no modelo alvo com Better Auth Organizations; `estabelecimentos` e `vinculos_estabelecimento` na base atual).

```mermaid
erDiagram
  ORGANIZATION ||--o{ MEMBER : possui
  USER ||--o{ MEMBER : participa
  ORGANIZATION ||--o{ PROFESSIONAL : possui
  ORGANIZATION ||--o{ SERVICE : oferece
  ORGANIZATION ||--o{ CUSTOMER : atende
  ORGANIZATION ||--o{ AI_CONFIGURATION : configura
  ORGANIZATION ||--o{ DOCUMENT : armazena
  CUSTOMER ||--o{ CONVERSATION : inicia
  CONVERSATION ||--o{ MESSAGE : contem
  CUSTOMER ||--o{ APPOINTMENT : solicita
  PROFESSIONAL ||--o{ APPOINTMENT : realiza
  SERVICE ||--o{ APPOINTMENT : define
```

### Isolamento e modelagem

- **Contexto do tenant no servidor:** O identificador do estabelecimento/organização é resolvido exclusivamente no servidor a partir da sessão autenticada (Better Auth + vínculo/organização), da sessão de visitante da conversa ou da integração autenticada do canal (ex.: número de WhatsApp vinculado ao tenant). **A LLM nunca escolhe ou alterna o tenant.**
- **Escopo referencial no banco:** Todas as tabelas de domínio carregam `estabelecimento_id` (ou `organization_id`) e utilizam chaves estrangeiras compostas para impedir que uma reserva, oferta ou vínculo associe registros de estabelecimentos distintos.
- **Convenções de domínio (implementadas em `src/db/schema.ts`):**
  - Valores monetários em centavos inteiros (`preco_centavos`).
  - Instantes em `timestamptz` e intervalos de agenda com início inclusivo e fim exclusivo `[inicio, fim)` (`tstzrange`).
  - Fuso horário do estabelecimento armazenado explicitamente (`fuso_horario`, padrão `America/Sao_Paulo`) para interpretar e exibir horários.
  - Estado inicial já existente no schema (`src/db/migrations/0000_init.sql`): `estabelecimentos`, `vinculos_estabelecimento`, `servicos`, `profissionais`, `profissionais_servicos`, `disponibilidades_profissional`, `conversas`, `mensagens`, `ofertas_horario` e `reservas`, além das tabelas de identidade do Better Auth (`user`, `session`, `account`, `verification`). Na evolução multitenant, `CUSTOMER`, `AI_CONFIGURATION`, `DOCUMENT` e tabelas de organização/membros complementam esse núcleo.

---

## 6. Concorrência e consistência transacional na agenda

### Cenário de corrida real

Considere uma manicure com horário livre às 14h e duas clientes tentando reservar simultaneamente:

| Cliente | Canal          | Horário solicitado |
| ------- | -------------- | ------------------ |
| Maria   | WhatsApp       | 14h às 16h         |
| Ana     | Página pública | 15h às 17h         |

Ambas as consultas de disponibilidade podem ler a agenda livre antes de qualquer gravação. A garantia contra reserva dupla não pode depender apenas de leitura prévia na aplicação.

### Protocolo de confirmação transacional

1. **Serialização da conversa e resolução de contexto:** Resolver sessão e estabelecimento no servidor. Na transação, bloquear a linha da conversa para serializar confirmação e eventuais mudanças de preferência.
2. **Idempotência pela oferta:** Localizar a oferta pelo identificador dentro da conversa e do estabelecimento autorizados. Se a oferta já tiver gerado uma reserva, devolver a reserva existente em vez de criar outra.
3. **Revalidação de negócio:** Conferir se a oferta está ativa, compatível com a versão atual da conversa e se serviço, profissional, preço e duração permanecem válidos. Se preço ou duração mudaram desde a oferta, exigir nova confirmação atualizada.
4. **Arbitragem atômica no PostgreSQL:** Gravar a reserva sob restrição de unicidade para `oferta_id` (`reservas_oferta_unique`) e **Exclusion Constraint** (`EXCLUDE USING gist`) com `btree_gist`, igualdade por estabelecimento e profissional e operador `&&` sobre `tstzrange("inicio", "fim", '[)')` para reservas confirmadas (`reservas_sem_sobreposicao`, já criada em `0000_init.sql`). Horários adjacentes (ex.: 14h–15h e 15h–16h) são permitidos.
5. **Tratamento de conflito:** Se o banco rejeitar a gravação por sobreposição, encerrar a transação, retornar conflito tipado e orientar a busca de novas opções. Uma oferta de horário, por si só, não bloqueia o intervalo até ser confirmada.

---

## 7. Estrutura de diretórios do projeto

Estrutura modular alvo para organizar a evolução do monólito em `ai-receptionist/`:

| Diretório                    | Responsabilidade                                                                             |
| ---------------------------- | -------------------------------------------------------------------------------------------- |
| `src/app/`                   | Páginas, layouts, Route Handlers e webhooks                                                  |
| `src/components/ui/`         | Componentes de interface compartilhados (shadcn/ui)                                          |
| `src/modules/auth/`          | Autenticação e resolução de sessão                                                           |
| `src/modules/organizations/` | Multitenancy e configurações do estabelecimento                                              |
| `src/modules/customers/`     | Clientes                                                                                     |
| `src/modules/professionals/` | Profissionais e disponibilidades                                                             |
| `src/modules/services/`      | Catálogo de serviços e preços                                                                |
| `src/modules/scheduling/`    | Motor de agendamento, ofertas, confirmação transacional e conflitos                          |
| `src/modules/conversations/` | Conversas, mensagens, preferências e versionamento                                           |
| `src/modules/ai/`            | Context Builder, prompts, Structured Outputs e ferramentas                                   |
| `src/modules/knowledge/`     | Ingestão de documentos, chunking, embeddings e RAG                                           |
| `src/infrastructure/`        | Banco (`src/db/`), adaptadores externos (WhatsApp, Resend, S3, pagamentos) e observabilidade |
| `src/inngest/`               | Cliente Inngest, definições de eventos e funções duráveis                                    |
| `evals/`                     | Datasets fictícios e avaliações repetíveis de IA                                             |
| `tests/`                     | Testes unitários, de integração com PostgreSQL e E2E                                         |
| `docs/`                      | Arquitetura, PRD, decisões e aprendizados                                                    |

> Na base configurada, `src/db/`, `src/lib/` e `src/app/` convivem com os diretórios estruturais em `src/modules/`, `src/infrastructure/` (incluindo ponte para `@/db` e observabilidade), `src/inngest/`, `evals/` e `tests/{unit,integration,e2e}/`, prontos para receber as entregas incrementais.

### Organização interna de cada módulo (`vertical slice`)

Cada módulo em `src/modules/<domínio>/` agrupa o que pertence ao seu domínio — interface específica, contratos, regras e persistência — mantendo fronteiras explícitas entre código de cliente e código de servidor:

```text
src/modules/professionals/
├── components/        # Componentes React específicos do domínio
├── hooks/             # Hooks React (criados sob demanda quando houver lógica reutilizável)
├── schemas.ts         # Contratos Zod e DTOs (puro, compartilhado entre UI, APIs e ferramentas de IA)
├── rules.ts           # Regras puras de domínio (testáveis no Vitest sem banco ou React)
├── repository.ts      # Consultas e gravações Drizzle escopadas ao tenant (server-only)
└── service.ts         # Casos de uso / operações de servidor (server-only)
```

Regras de isolamento dentro de `src/modules/`:

- **Sem `index.ts` misturando client e server:** Não reexporte `components/` ou `hooks/` junto com `service.ts` ou `repository.ts` em um mesmo barrel file. Importe pelos caminhos diretos (`@/modules/<domínio>/components/...`, `@/modules/<domínio>/hooks/...`, `@/modules/<domínio>/schemas`, `@/modules/<domínio>/service`).
- **Proteção `server-only`:** `repository.ts` e `service.ts` usam `import "server-only"` para impedir em tempo de build que componentes ou hooks importem acesso a banco por engano.
- **Evolução sob demanda:** Comece apenas com os arquivos necessários; módulos maiores (como `scheduling/` e `ai/`) podem evoluir `service.ts` para uma subpasta `use-cases/` conforme acumularem operações.

---

## 8. O que fica para depois

Complexidade operacional só entra quando houver limitação mensurada ou necessidade concreta de produto:

| Tecnologia              | Quando considerar                                                                                  |
| ----------------------- | -------------------------------------------------------------------------------------------------- |
| Redis                   | Necessidade comprovada de cache, rate limiting ou coordenação distribuída                          |
| LangGraph               | Fluxos de agentes com estados cíclicos e ramificações complexas que ultrapassem o controle simples |
| MCP                     | Necessidade de expor ferramentas do sistema para clientes externos de IA                           |
| Microsserviços          | Necessidade de implantação, escala ou times independentes por domínio                              |
| Kubernetes              | Escala operacional que justifique a complexidade de orquestração                                   |
| Banco vetorial dedicado | Limitações mensuradas de latência, recall ou volume no `pgvector`                                  |
| Multiagentes            | Tarefas distintas que comprovadamente se beneficiem de agentes especializados                      |

---

## 9. Padrões de implementação, verificação e referências

### Padrões de código e revisão

- **Linguagem e nomes:** TypeScript em modo estrito; operações nomeadas com verbos alinhados ao [GLOSSARY.md](../GLOSSARY.md); `snake_case` para esquema SQL e contratos de ferramentas quando aplicável.
- **Limites entre módulos:** Route Handlers e ferramentas de IA delegam para as mesmas operações de aplicação em `src/modules/`, evitando lógica de negócio duplicada nas rotas ou nos prompts.
- **Interface e acessibilidade:** Composição com shadcn/ui, tokens semânticos, formulários acessíveis por teclado com rótulos e erros vinculados aos campos.
- **Configuração e segredos:** Chaves e conexões apenas no servidor; variáveis documentadas com valores fictícios em `.env.example`; migrations versionadas e seed reproduzível para demonstração.

### Camadas de verificação e observabilidade

1. **Regras determinísticas e concorrência:** Testes unitários (cálculo de duração, orçamento, invalidação de ofertas, erros tipados) e testes de integração no PostgreSQL cobrindo confirmações concorrentes parcialmente sobrepostas, horários adjacentes e idempotência.
2. **Autenticação e isolamento multitenant:** Testes provando acesso autorizado à agenda, bloqueio sem sessão, bloqueio após logout, restrição de visitante ao escopo da própria conversa e isolamento entre estabelecimentos distintos.
3. **Evals de IA:** Conjunto fixo de diálogos fictícios (pedido típico, mudança de serviço/profissional, orçamento sem opções, confirmação ambígua e horário ocupado) medindo escolha de ferramentas, argumentos, aderência aos dados reais, taxa de conclusão, latência e custo por conversa.
4. **Rastreamento operacional:** Correlação de turno, modelo, provedor, latência, tokens, custo estimado, ferramentas acionadas (com dados sensíveis removidos) e efeito sobre a reserva (`gravou`, `reutilizou`, `rejeitou`, `nenhum`).

### Decisões a validar com evidências

| Decisão                                                         | Trade-off                                                                                       | Evidência que muda a escolha                                                                                 |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| AI Workflow / loop controlado antes de AI Agent autônomo        | Maior previsibilidade e testabilidade inicial vs. menor flexibilidade em conversas não lineares | Comparação em _evals_ de taxa de conclusão, erros de ferramenta, latência e custo em mudanças de preferência |
| Confirmação explícita no chat local vs. confirmação textual     | Seleção inequívoca e segura vs. um clique adicional                                             | Taxa de abandono no chat e confiabilidade de confirmação textual verificável em canais como WhatsApp         |
| Exclusão de sobreposição via `EXCLUDE USING gist` no PostgreSQL | Garantia atômica independente do caminho de escrita vs. dependência de `btree_gist`             | Compatibilidade do Postgres de produção e resultados dos testes de concorrência                              |
| Modelo inicial (GPT-5.4 mini)                                   | Equilíbrio inicial para Structured Outputs e Tool Calling                                       | Comparação no mesmo conjunto de _evals_ contra alternativas (ex.: modelos Gemini / OpenAI)                   |

### Referências técnicas

- Route Handlers e BFF no App Router: [Next.js](https://nextjs.org/docs/app/guides/backend-for-frontend)
- Migrations SQL customizadas: [Drizzle ORM](https://orm.drizzle.team/docs/kit-custom-migrations)
- Structured Outputs e Tool Calling: [Vercel AI SDK](https://ai-sdk.dev/docs/ai-sdk-core/generating-structured-data) · [Tools](https://ai-sdk.dev/docs/ai-sdk-core/tools-and-tool-calling)
- Execução durável e integração Next.js: [Inngest](https://www.inngest.com/docs/durable-execution/primitives)
- Organizações e adaptador Drizzle: [Better Auth Organization](https://better-auth.com/docs/plugins/organization) · [Drizzle Adapter](https://better-auth.com/docs/adapters/drizzle)
- Range types e Exclusion Constraints: [PostgreSQL](https://www.postgresql.org/docs/current/rangetypes.html#RANGETYPES-CONSTRAINT)
- Componentes UI: [shadcn/ui](https://ui.shadcn.com/docs/installation/next)
