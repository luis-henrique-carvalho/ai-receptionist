# Primeira entrega de agendamento

**Especificação funcional do MVP** · Define o comportamento que os dois tickets devem demonstrar e as evidências para revisão. O [PRD.md](PRD.md) define o escopo do produto. O [ARCHITECTURE.md](ARCHITECTURE.md) define os padrões técnicos. Use os termos do [GLOSSARY.md](../GLOSSARY.md) no código, nos contratos e nos testes.

## Problema

A cliente precisa encontrar um horário adequado ao serviço, período e orçamento que descreveu. A equipe precisa receber uma reserva com os mesmos dados que a cliente aceitou, mesmo se o pedido mudar ou outra pessoa disputar o horário.

## Solução

Uma cliente conversa pelo chat local com um estabelecimento de demonstração. Ela informa o serviço, o orçamento e suas preferências. O atendente consulta o catálogo e a agenda, apresenta opções e, após a confirmação, o backend cria uma reserva persistida. Dados fictícios permitem testar o fluxo inteiro antes de conectar o WhatsApp.

Use Next.js e TypeScript, com shadcn/ui e Tailwind CSS para as telas. Better Auth autentica a conta da equipe que consulta a agenda. A cliente conversa como visitante. Vercel AI SDK e Zod integram o modelo e as ferramentas. PostgreSQL e Drizzle persistem o catálogo, os horários e os dados de autenticação. O primeiro fluxo usa um estabelecimento de demonstração, com isolamento entre estabelecimentos verificado em testes. Avalie Inngest quando entrar o processamento assíncrono de mensagens ou lembretes, e RAG quando entrarem políticas ou FAQs em documentos.

## Histórias de usuário

1. Como cliente, quero descrever o atendimento em texto livre para receber opções sem conhecer os nomes do catálogo.
2. Como cliente, quero ver serviço, profissional, data, horário, duração e preço para escolher uma oferta adequada.
3. Como cliente, quero mudar minhas preferências durante a conversa para continuar o pedido com opções atualizadas.
4. Como cliente, quero saber quando nenhuma opção cabe no meu horário ou orçamento para decidir se posso flexibilizar a busca.
5. Como cliente, quero confirmar uma oferta específica e receber o resumo da reserva para saber o que ficou agendado.
6. Como cliente, quero receber alternativas se o horário for ocupado antes da confirmação para conseguir continuar o atendimento.
7. Como responsável pelo estabelecimento, quero entrar com a minha conta e consultar a agenda autorizada para acompanhar as reservas confirmadas.

## Decisão aprovada sobre a oferta de horário

A oferta apresentada é registrada no servidor e vinculada à conversa e ao estabelecimento. O registro preserva o serviço, a profissional, o intervalo e o preço apresentados. O horário continua disponível para outras clientes até a reserva ser registrada.

Ao receber uma confirmação explícita de uma oferta atual, o backend verifica o vínculo, valida os dados do catálogo e revalida a disponibilidade na operação que grava a reserva. O banco deve garantir que duas reservas ativas da mesma profissional no mesmo estabelecimento jamais se sobreponham. Se o horário foi ocupado, a cliente recebe uma explicação e novas opções, quando houver. Uma nova tentativa da mesma confirmação devolve a reserva já criada. Se dados relevantes da oferta mudarem, a cliente precisa aceitar uma oferta atualizada.

Persistir a oferta permite recuperar os dados exatos apresentados e vincular a confirmação a eles. Isso exige gravar também as ofertas que a cliente abandona ou substitui. Como o horário segue disponível, o fluxo precisa lidar com conflitos na confirmação.

## Contratos e regras obrigatórias

| Operação | Entrada, autoridade e resultado |
| --- | --- |
| Consultar catálogo | A ferramenta usa o estabelecimento resolvido no servidor e os filtros validados para devolver serviços, preços e durações vigentes. |
| Buscar ofertas | A ferramenta recebe o serviço e as preferências conhecidas. O backend consulta a disponibilidade, respeita os filtros e registra cada opção apresentada. Retorna ofertas estruturadas ou informa que a busca ficou sem opções. |
| Ajustar preferências | O backend aplica a mudança à conversa e invalida as ofertas incompatíveis. Um turno anterior que termine depois da atualização fica impedido de oferecer opções para o pedido superado. |
| Confirmar oferta | O ponto de entrada recebe uma ação explícita da cliente vinculada a uma oferta. O servidor resolve a conversa e o estabelecimento a partir da sessão. Retorna a reserva já gravada, cria uma reserva válida ou informa o motivo da recusa. Uma mensagem ambígua pede esclarecimento e resulta em zero novas reservas. |
| Consultar agenda | O servidor valida a sessão do Better Auth e o vínculo da conta com o estabelecimento solicitado antes de devolver as reservas da agenda. A mesma regra vale para a página e para os endpoints. |

A interface confirma a reserva após a gravação e usa os valores retornados pelo backend. A perda da vaga gera uma nova busca quando há critérios suficientes. Uma oferta com preço ou duração desatualizados exige nova confirmação. O botão por oferta e a constraint de exclusão no PostgreSQL são as soluções propostas na arquitetura. Os critérios desta especificação valem também para alternativas que preservem as mesmas garantias.

## Critérios de aceite

- O catálogo e os horários são consultados por ferramentas. Preço, duração e disponibilidade exibidos correspondem ao retorno do sistema.
- Uma cliente consegue mudar de serviço, profissional ou orçamento durante a conversa. As ofertas incompatíveis deixam de valer e as opções são atualizadas. Se nenhuma couber no orçamento ou no horário, o agente comunica isso.
- A reserva aparece na agenda após a confirmação da opção atual. Se duas clientes confirmam horários sobrepostos para a mesma profissional, apenas uma reserva é persistida.
- A equipe entra e sai com a conta de demonstração. A agenda e seus endpoints só retornam dados após o servidor validar a sessão do Better Auth e o vínculo com o estabelecimento.
- O projeto inclui instruções para executar a demonstração com dados fictícios, verificações das regras da agenda e casos de avaliação do agente. A revisão pode inspecionar os argumentos e os retornos das ferramentas.

## Pontos de teste e evidências

| Ponto de teste | O que deve ser demonstrado |
| --- | --- |
| Chat, confirmação e agenda | Uma visitante faz um pedido, confirma uma opção e recebe o mesmo serviço, profissional, intervalo e preço que a agenda autorizada exibe. O acesso à agenda é recusado para visitantes, sessões encerradas e contas de outro estabelecimento. |
| Operação de confirmação com PostgreSQL | Duas transações independentes tentam confirmar intervalos parcialmente sobrepostos da mesma profissional. Uma cria a reserva, a outra recebe conflito. Horários adjacentes continuam válidos. Repetir a mesma confirmação retorna a mesma reserva. Oferta de outra conversa ou estabelecimento, oferta substituída e oferta com dados desatualizados geram zero novas reservas. |
| Evals pela entrada do atendente | Com conversas fictícias, verificar seleção de ferramentas, filtros, aderência aos resultados oficiais e efeito na agenda. Cobrir pedido típico, troca de serviço ou profissional, orçamento sem opção, dúvida sobre a oferta aceita e horário ocupado após a apresentação. |

Execute as verificações pelas fronteiras públicas do fluxo. Registre comandos, resultados dos testes, versão do modelo e os rastros relevantes dos evals. Fixe um relógio e dados de catálogo e agenda reproduzíveis nos cenários de avaliação.

## Fora do escopo deste marco

O escopo segue o [PRD.md](PRD.md). WhatsApp, lembretes, pagamentos, descontos negociados, cancelamento, reagendamento, cadastro autônomo de estabelecimentos e busca em documentos entram em entregas futuras.

## Demanda para a Factory

> Implemente a primeira entrega de agendamento conforme este marco, o PRD e a decisão aprovada sobre a oferta. Demonstre o fluxo completo com dados fictícios. Envie ao Revisor o diff exato, os testes de integração executados e os resultados dos evals do agente.

1. [01-agendar-pelo-chat.md](tickets/milestone-01/01-agendar-pelo-chat.md)
2. [02-ajustar-pedido-durante-a-conversa.md](tickets/milestone-01/02-ajustar-pedido-durante-a-conversa.md)
