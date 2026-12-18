# 02 · Ajustar o pedido durante a conversa

**Requisitos do produto** · [PRD.md](../../PRD.md), R1–R4 e R6, preservando a integridade definida em R5

**Especificação da entrega** · [milestone-01.md](../../milestone-01.md)

**Dependência** · [01-agendar-pelo-chat.md](01-agendar-pelo-chat.md)

**Status** · `ready-for-agent`

Uma cliente pode refinar o pedido no chat e continuar até a reserva. As mudanças de preferência têm efeito nas ofertas que a aplicação aceita e nas opções que o atendente apresenta.

## Critérios de aceite

- [ ] Se a cliente trocar o serviço, a profissional ou o horário desejado após receber opções, o atendente atualiza a busca e apresenta resultados coerentes com o pedido atual.
- [ ] Se a cliente reduzir o orçamento, somente novas opções dentro do limite são apresentadas. Quando a combinação de orçamento e horário estiver sem resultados, o atendente comunica a ausência de opções e pode perguntar qual preferência a cliente aceita flexibilizar.
- [ ] Um teste de integração comprova que tentar confirmar uma oferta incompatível com o pedido atualizado resulta em zero reservas criadas. O atendente retoma a escolha pelas opções aplicáveis.
- [ ] Com duas ou mais ofertas plausíveis, uma mensagem ambígua como “pode marcar” gera uma pergunta de esclarecimento. Após uma escolha explícita de uma opção atual, o fluxo conclui o agendamento.
- [ ] Evals repetíveis cobrem troca de serviço ou profissional, orçamento sem opções, confirmação ambígua, confirmação de oferta substituída e horário tomado após a oferta. Os casos observam a resposta, os argumentos e retornos das ferramentas e o efeito na agenda.
