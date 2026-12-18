# PRD do MVP do AI Receptionist

**Estado** · Definido para implementação e demonstração local com dados fictícios.

## Problema e hipótese

Uma cliente que quer agendar um serviço precisa descobrir o preço, a duração e os horários disponíveis. A hipótese é que, em pequenos negócios que atendem por mensagem, a responsável pelo atendimento consulta o catálogo e a agenda, troca várias mensagens para combinar as preferências e registra a reserva manualmente. Isso toma tempo e cria espaço para cotar preços desatualizados ou prometer o mesmo horário a duas pessoas. O volume desse trabalho e a frequência dos erros ainda precisam ser verificados com estabelecimentos reais.

O MVP testa se uma cliente consegue ir do pedido em linguagem natural a uma reserva correta, com opções baseadas no catálogo e na agenda. A demonstração usa um salão fictício com serviços de manicure como recorte inicial. Para medir economia de tempo, será preciso observar o fluxo manual do estabelecimento e compará-lo com o atendimento assistido em um piloto.

## Usuários e necessidades

| Usuário                          | O que precisa conseguir                                                                                                          |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Cliente                          | Encontrar um serviço dentro do orçamento e do horário desejado, ajustar o pedido e confirmar a reserva pelo chat como visitante. |
| Responsável pelo estabelecimento | Entrar com a conta de demonstração, consultar a agenda do seu estabelecimento e conferir as reservas registradas.                |

## Fluxo principal

1. A cliente escreve no chat algo como “Quero fazer as unhas na sexta de tarde, até R$ 80”.
2. O atendente identifica serviço, orçamento e preferências. Se faltar informação para buscar opções aplicáveis, faz uma pergunta objetiva.
3. O atendente consulta catálogo e agenda pelas ferramentas e apresenta opções com serviço, profissional, data, hora, duração e preço. Cada oferta fica vinculada à conversa. A vaga segue disponível enquanto a cliente decide.
4. A cliente escolhe uma opção e confirma. Quando houver dúvida sobre qual opção ela aceitou, o atendente pede esclarecimento. Se a cliente mudar o pedido, as ofertas incompatíveis deixam de valer e o atendente consulta opções atualizadas.
5. O backend valida a oferta e grava a reserva se o horário continuar disponível. A cliente recebe o resumo confirmado, e a reserva aparece na agenda. Se o horário foi ocupado, o atendente explica o conflito e apresenta novas opções quando disponíveis.

## Requisitos do MVP

| ID  | Requisito                               | Resultado verificável                                                                                                                                                                                                                                                      |
| --- | --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1  | Conversar em português pelo chat local  | A cliente descreve o pedido em texto livre e consegue esclarecer preferências na mesma conversa.                                                                                                                                                                           |
| R2  | Consultar catálogo e agenda             | As opções informadas correspondem aos resultados das ferramentas e respeitam o orçamento e o horário indicados. Quando a busca não retorna opções, a cliente recebe essa informação.                                                                                       |
| R3  | Ajustar o pedido                        | Mudanças de serviço, profissional, orçamento ou horário produzem opções coerentes com o pedido atual. Uma oferta incompatível deixa de ser confirmável.                                                                                                                    |
| R4  | Confirmar uma oferta específica         | A oferta existe no servidor e pertence à conversa e ao estabelecimento. A gravação exige aceitação explícita e inequívoca. A cliente vê o resumo confirmado após o sucesso da gravação.                                                                                    |
| R5  | Proteger a agenda                       | Apenas uma reserva ativa pode ocupar qualquer trecho de um intervalo da mesma profissional no mesmo estabelecimento. Repetir a confirmação de uma reserva criada devolve a mesma reserva. Se outra cliente ocupar o horário primeiro, a conversa orienta uma nova escolha. |
| R6  | Demonstrar e verificar a entrega        | Com dados fictícios, é possível executar o chat, observar a reserva na agenda e reproduzir os testes e evals. O rastro mostra as ferramentas chamadas, seus argumentos, retornos e efeito sobre a reserva.                                                                 |
| R7  | Restringir a agenda à equipe autorizada | A pessoa responsável consegue entrar e sair com e-mail e senha. A agenda e seus dados só são acessíveis com sessão ativa e vínculo autorizado com o estabelecimento. A cliente continua a agendar como visitante no chat.                                                  |

O modelo interpreta mensagens, esclarece preferências, escolhe ferramentas e apresenta alternativas. Catálogo e agenda são as fontes oficiais. O backend valida o vínculo da oferta, a aceitação, o preço, a duração e a disponibilidade. Se preço ou duração mudarem entre a oferta e a confirmação, a cliente recebe os dados atualizados para confirmar novamente. Cada reserva pertence a um estabelecimento, mesmo com um único estabelecimento na demonstração.

## Limites desta versão

O MVP usa um chat local, um estabelecimento de demonstração e uma agenda consultável. O atendente pode explicar serviços cadastrados e sugerir alternativas dentro do orçamento. Descontos negociados, WhatsApp, lembretes, pagamentos, cancelamento, reagendamento, cadastro autônomo de estabelecimentos e busca em documentos ficam para entregas futuras.

## Critérios de sucesso e validação

| Evidência                    | Como verificar                                                                                                                                                                                                                                                                                            |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Agendamento de ponta a ponta | A cliente consegue escolher e confirmar uma oferta. Os dados mostrados na confirmação correspondem à reserva visível na agenda.                                                                                                                                                                           |
| Integridade da agenda        | Testes com PostgreSQL demonstram uma única gravação sob confirmações concorrentes de intervalos parcialmente sobrepostos. Também verificam horários adjacentes e a repetição da mesma confirmação.                                                                                                        |
| Autorização da reserva       | Nos cenários de teste, ofertas de outra conversa ou estabelecimento, ofertas substituídas e confirmações ambíguas geram zero reservas indevidas.                                                                                                                                                          |
| Acesso à agenda              | A conta provisionada consulta a própria agenda. A página e os endpoints recusam pedidos de visitante, de conta de outro estabelecimento e de sessão encerrada.                                                                                                                                            |
| Qualidade do atendimento     | Rodar o mesmo conjunto de conversas fictícias para pedido típico, ajuste de serviço ou profissional, orçamento sem opções, confirmação ambígua e perda da vaga. Registrar os casos que atingiram o resultado esperado sobre o total, e inspecionar chamadas de ferramenta e aderência de preço e horário. |
| Latência e custo             | Registrar latência por resposta e custo do modelo por conversa executada, com quantidade de casos e identificação do modelo. Esses números formam a linha de base da demonstração.                                                                                                                        |

Em um piloto posterior, comparar tempo humano por solicitação, proporção de pedidos agendáveis concluídos sem intervenção e correções de agenda com o atendimento manual observado. A demonstração mede a viabilidade do fluxo e a integridade das reservas. Os dois conjuntos de resultados orientam a evolução para o WhatsApp.

## Entrega e dependências

| Ordem | Entrega                                                                                                 | Dependência                                                                                                        |
| ----- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| 01    | [01-agendar-pelo-chat.md](tickets/milestone-01/01-agendar-pelo-chat.md)                                 | Nenhuma. Inclui o chat, a confirmação, a proteção contra concorrência e a consulta da agenda pela conta da equipe. |
| 02    | [02-ajustar-pedido-durante-a-conversa.md](tickets/milestone-01/02-ajustar-pedido-durante-a-conversa.md) | Ticket 01. Completa os cenários em que a cliente muda o pedido ou precisa esclarecer a confirmação.                |

A stack e as instruções de execução da Factory estão em [milestone-01.md](milestone-01.md). A linguagem do produto está em [GLOSSARY.md](../GLOSSARY.md).
