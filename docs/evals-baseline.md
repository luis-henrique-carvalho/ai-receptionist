# Linha de Base de Avaliações (Evals) — MVP

Registro das execuções ao vivo do conjunto fixo de 5 cenários em [mvp-scenarios.json](file:///home/luis/repositories/new-repositóries/ai-engineering-in-practice/ai-receptionist/evals/datasets/mvp-scenarios.json), executado via `pnpm evals` ([run-evals.ts](file:///home/luis/repositories/new-repositóries/ai-engineering-in-practice/ai-receptionist/evals/run-evals.ts)) contra PostgreSQL real e `referenceNow = 2030-05-15T12:00:00.000Z`.

> **Nota sobre custo estimado:** `custoEstimadoUsd` utiliza a tabela de tarifas em [provider.ts](file:///home/luis/repositories/new-repositóries/ai-engineering-in-practice/ai-receptionist/src/modules/ai/provider.ts). Como `gemini-3.8-flash` não possui entrada específica na tabela inicial, o cálculo aplicou `DEFAULT_MODEL_PRICING` (US$ 0,15 / 1M tokens de entrada e US$ 0,60 / 1M tokens de saída).

---

## Resumo Comparativo (Antes vs. Depois)

| Execução             | Provedor / Modelo             | Configuração                                                                      | Taxa de acerto   | Latência média / caso  | Tokens totais      | Custo est. total          | Custo est. médio / caso |
| -------------------- | ----------------------------- | --------------------------------------------------------------------------------- | ---------------- | ---------------------- | ------------------ | ------------------------- | ----------------------- |
| **Baseline inicial** | `google` / `gemini-3.8-flash` | AI SDK v7 padrão (`thinking` default), regra 4 original                           | `4 / 5` (`80%`)  | `16.379 ms`            | `57.553`           | `US$ 0,012368`            | `US$ 0,002474`          |
| **Após ajuste**      | `google` / `gemini-3.8-flash` | `thinkingLevel: "low"`, regra 4 refinada (`listServices`), fallback `targetOffer` | `5 / 5` (`100%`) | `13.583 ms` (`-17,1%`) | `56.826` (`-1,3%`) | `US$ 0,010472` (`-15,3%`) | `US$ 0,002094`          |

_(Para referência offline determinística: `AI_PROVIDER=mock` / `mock-deterministic-v1` executa os mesmos `5 / 5` cenários em ~`34–40 ms` médios por caso e `0` tokens.)_

---

## 1. Baseline Inicial (`4 / 5` — 18/12/2026)

- **Alteração prévia necessária:** upgrade de `ai@4.3.19` + `@ai-sdk/google@1.2.22` para `ai@7.1.9` + `@ai-sdk/google@4.0.143`, pois o adaptador v1 não preservava `thoughtSignature` exigido em chamadas de ferramenta do Gemini 3.
- **Resultado por cenário:**

| Cenário                   | Resultado  | Latência    | Tokens   | Custo est.     | Ferramentas chamadas                     | Observação                                                                                    |
| ------------------------- | ---------- | ----------- | -------- | -------------- | ---------------------------------------- | --------------------------------------------------------------------------------------------- |
| `typical_booking_request` | Passou     | `13.234 ms` | `8.869`  | `US$ 0,002023` | `updatePreferences`, `checkAvailability` | —                                                                                             |
| `preference_adjustment`   | Passou     | `18.991 ms` | `14.436` | `US$ 0,003193` | `updatePreferences`, `checkAvailability` | —                                                                                             |
| `budget_no_options`       | **Falhou** | `9.636 ms`  | `4.469`  | `US$ 0,001110` | `checkAvailability`, `updatePreferences` | Respondeu corretamente sem fabricar vagas (`R$ 30` / `R$ 60`), mas não acionou `listServices` |
| `ambiguous_confirmation`  | Passou     | `16.669 ms` | `11.283` | `US$ 0,002415` | `updatePreferences`, `checkAvailability` | —                                                                                             |
| `slot_conflict_recovery`  | Passou     | `23.363 ms` | `18.496` | `US$ 0,003627` | `updatePreferences`, `checkAvailability` | —                                                                                             |

---

## 2. Rodada Após Ajustes (`5 / 5` — 18/12/2026)

### Mudanças aplicadas após a análise da baseline inicial

1. **Prompt (`src/modules/ai/context-builder.ts`):** regra 4 refinada para instruir explicitamente o uso de `listServices` sempre que precisar verificar preços ou conferir alternativas dentro de um orçamento (inclusive quando `checkAvailability` retornar zero ofertas).
2. **Latência (`src/modules/ai/service.ts`):** configuração `providerOptions.google.thinkingConfig.thinkingLevel = "low"` para modelos `gemini-3*`, reduzindo tokens de raciocínio oculto por passo do loop.
3. **Robustez do avaliador (`evals/run-evals.ts`):** fallback em `simulateCompetingBooking` para contestar a primeira oferta ativa gerada no Turno 1 caso o modelo retorne `maxOffers` menor que o necessário para atingir `14:00` (mantendo a verificação de `SLOT_OCCUPIED` e a checagem de não-sobreposição na recuperação).

### Resultado por cenário

| Cenário                   | Resultado | Latência    | Tokens   | Custo est.     | Ferramentas chamadas                     |
| ------------------------- | --------- | ----------- | -------- | -------------- | ---------------------------------------- |
| `typical_booking_request` | Passou    | `9.741 ms`  | `6.076`  | `US$ 0,001359` | `updatePreferences`, `checkAvailability` |
| `preference_adjustment`   | Passou    | `17.068 ms` | `16.943` | `US$ 0,003037` | `updatePreferences`, `checkAvailability` |
| `budget_no_options`       | Passou    | `7.753 ms`  | `6.782`  | `US$ 0,001119` | `updatePreferences`, `listServices`      |
| `ambiguous_confirmation`  | Passou    | `10.916 ms` | `9.988`  | `US$ 0,001837` | `updatePreferences`, `checkAvailability` |
| `slot_conflict_recovery`  | Passou    | `22.439 ms` | `17.037` | `US$ 0,003120` | `updatePreferences`, `checkAvailability` |

---

## 3. Aprendizados para Evolução

- A principal fonte de latência no atendimento em tempo real está no número de turnos de raciocínio + passos multi-step de ferramentas; limitar `thinkingLevel: "low"` reduziu a latência média em ~17% (chegando a `7,7–9,7 s` em turnos simples) sem degradar aderência ao catálogo ou guarda de confirmação.
- Quando houver necessidade de respostas ainda mais rápidas no chat ao vivo ou WhatsApp, comparar modelos OpenAI (`gpt-4o-mini` / `gpt-5.4-mini`) e `streaming` (`streamText`) usando exatamente o mesmo dataset.
