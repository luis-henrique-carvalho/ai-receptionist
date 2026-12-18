---
name: factory-blueprint
description: >-
  Orquestra o fluxo de desenvolvimento de 4 estágios (plan, implement, review,
  report) do ai-receptionist com os agentes foreman, implementer e reviewer,
  adaptando o blueprint do factory.yaml para execução nativa no Antigravity.
  Use ao iniciar ou retomar uma entrega do produto (como docs/milestone-01.md).
---

# Factory Blueprint — ai-receptionist

Fluxo de entrega ponta a ponta adaptado de [factory.yaml](../../factory.yaml) para o Antigravity, coordenado pelo agente `foreman` com delegação para `implementer` e `reviewer`.

## Documentos de referência obrigatórios

Antes de planejar ou delegar, consulte na raiz do projeto:

1. [README.md](../../README.md) e [AGENTS.md](../../AGENTS.md)
2. [GLOSSARY.md](../../GLOSSARY.md) — use estes termos em contratos, testes e evals
3. [docs/PRD.md](../../docs/PRD.md) e [docs/ARCHITECTURE.md](../../docs/ARCHITECTURE.md)
4. Demanda atual (para iniciar o produto, use [docs/milestone-01.md](../../docs/milestone-01.md))

## Estágios e transições

### 1. `plan` (Worker: `foreman`)

- **Entradas**: Demanda do Luís, `README.md`, `AGENTS.md` e estado atual do produto.
- **Ação**: Formule uma entrega de ponta a ponta e confira o que já funciona. Se uma decisão importante estiver em aberto, apresente recomendação, alternativas viáveis, trade-offs e uma forma de testar a hipótese. Para iniciar o produto, use `docs/milestone-01.md`.
- **Saídas**: Escopo, critérios de aceite, plano de verificação e decisão técnica pendente, se houver.
- **Gate `architecture_decision`**:
  - _Quando acionar_: Há uma decisão relevante em aberto sobre autonomia, regras de agendamento, persistência ou contratos entre módulos.
  - _Como executar no Antigravity_: Use `ask_question` apresentando a decisão junto dos trade-offs e critérios de aceite, oferecendo as direções `'aprovar'` (com a direção escolhida) ou `'revisar'` (com os ajustes desejados).
- **Transições**:
  - Se Luís responder `'revisar'` → volte para `plan`.
  - Se o escopo for executável e as decisões relevantes estiverem registradas/aprovadas → avance para `implement`.
  - Se a demanda for apenas consultiva ou houver bloqueio concreto → vá para `report`.

### 2. `implement` (Worker: `implementer`)

- **Como executar**: Invoque o subagente `implementer` (`TypeName: "implementer"`, `Role: "Product Implementer"`) via `invoke_subagent`, passando escopo, decisões aprovadas, critérios de aceite e plano de verificação.
- **Saídas esperadas**: Referência exata da mudança (diff local verificado ou URL/commit/base de PR), instruções de demonstração, comandos de verificação, resultados e eventuais bloqueios.
- **Transições**:
  - Existe mudança revisável com resultados de verificação (ou limites explícitos) → avance para `review`.
  - Um bloqueio impediu produzir mudança revisável → vá para `report`.

### 3. `review` (Worker: `reviewer`)

- **Como executar**: Invoque o subagente `reviewer` (`TypeName: "reviewer"`, `Role: "Independent Reviewer"`) via `invoke_subagent` (ou peça ao Luís para abrir uma sessão independente selecionando o agente `reviewer`). Passe os critérios de aceite, a referência exata da mudança e os resultados das verificações.
- **Restrição**: O `reviewer` não altera código; verifica separadamente comportamento determinístico vs. IA, integridade da agenda e isolamento entre estabelecimentos.
- **Saídas esperadas**: Parecer, falhas reproduzíveis e critérios atendidos ou pendentes.
- **Transição**: Avance para `report`.

### 4. `report` (Worker: `foreman`)

- **Entradas**: Demanda, decisões tomadas, resultados da implementação e parecer da revisão (quando disponíveis).
- **Ação**: Apresente como demonstrar o fluxo, o que foi comprovado e quais decisões o Luís pode defender em uma entrevista. Diferencie claramente resultado demonstrado, hipóteses e bloqueios. Se a revisão apontou bloqueios, liste as correções pendentes antes de considerar a entrega concluída.
- **Transição**: Fim do ciclo.
