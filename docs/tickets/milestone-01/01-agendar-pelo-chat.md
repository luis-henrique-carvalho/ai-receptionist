# 01 · Agendar pelo chat

**Requisitos do produto** · [PRD.md](../../PRD.md), R1, R2 e R4–R7

**Especificação da entrega** · [milestone-01.md](../../milestone-01.md)

**Dependência** · Nenhuma

**Status** · `ready-for-agent`

Uma cliente descreve o pedido no chat como visitante, recebe opções, confirma uma oferta e vê o resumo da reserva registrada. A pessoa responsável acessa a agenda com a conta provisionada do estabelecimento. O login usa Better Auth, e as telas do fluxo usam shadcn/ui.

## Critérios de aceite

- [ ] Dado um pedido com serviço, orçamento e período, o chat consulta o catálogo e a agenda e apresenta opções com dados correspondentes ao retorno das ferramentas.
- [ ] Dada uma oferta apresentada, o servidor consegue recuperar seu vínculo com a conversa e o estabelecimento e os dados exibidos à cliente. O intervalo continua disponível até que uma reserva seja criada.
- [ ] Dada a aceitação explícita de uma oferta atual, a reserva é gravada e pode ser consultada na agenda. O resumo exibido no chat corresponde à reserva.
- [ ] Dadas duas clientes que confirmam simultaneamente ofertas parcialmente sobrepostas para a mesma profissional, um teste de integração com PostgreSQL comprova que somente uma reserva é criada. A outra conversa comunica a indisponibilidade e oferece alternativas quando houver. Ofertas adjacentes podem ser reservadas.
- [ ] Repetir a confirmação que gerou uma reserva devolve a mesma reserva. A tentativa de confirmar uma oferta de outra conversa ou estabelecimento falha sem gravar uma reserva.
- [ ] Quando o preço ou a duração vigente mudar após a emissão da oferta, o chat apresenta os dados atualizados para nova confirmação, sem gravar a reserva anterior.
- [ ] A conta provisionada entra e sai via Better Auth e consulta a reserva na agenda do estabelecimento autorizado. A página e seus endpoints recusam sessão ausente ou encerrada, sessão de visitante e conta de outro estabelecimento. O chat permite concluir a reserva como visitante.
- [ ] O projeto inclui instruções reproduzíveis para iniciar a demonstração e rodar os testes de integração. Uma avaliação do diálogo típico verifica a seleção das ferramentas, os dados apresentados e a confirmação.
