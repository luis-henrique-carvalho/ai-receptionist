# Glossário do Domínio

Linguagem ubíqua do **AI Receptionist**. Os termos em português orientam requisitos, testes de aceitação e interface; os equivalentes em inglês entre parênteses orientam contratos, módulos e APIs.

## Negócio e equipe

| Termo                | Contrato (EN)  | Definição                                                                                   | Evitar           |
| -------------------- | -------------- | ------------------------------------------------------------------------------------------- | ---------------- |
| Estabelecimento      | `Organization` | Negócio independente que detém seu catálogo, profissionais, conversas e agenda.             | Tenant, Loja     |
| Equipe / Responsável | `Staff`        | Pessoa autorizada de um estabelecimento que acessa e acompanha a agenda.                    | Operador, Admin  |
| Vínculo              | `Membership`   | Associação autorizada entre uma conta da equipe e um estabelecimento com um papel definido. | Permissão avulsa |

## Catálogo e agenda

| Termo           | Contrato (EN)        | Definição                                                                                                                               | Evitar                 |
| --------------- | -------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| Serviço         | `Service`            | Atendimento do catálogo com preço e duração definidos pelo estabelecimento.                                                             | Produto                |
| Profissional    | `Professional`       | Pessoa habilitada pelo estabelecimento para realizar serviços do catálogo.                                                              | Atendente, Colaborador |
| Grade semanal   | `WeeklyAvailability` | Horário recorrente de trabalho de uma profissional por dia da semana, antes de considerar reservas.                                     | Disponibilidade        |
| Disponibilidade | `Availability`       | Intervalo livre real em que uma profissional pode realizar um serviço, respeitando a grade semanal e sem sobrepor reservas confirmadas. | Horário teórico        |
| Agenda          | `Agenda`             | Conjunto cronológico de reservas de um estabelecimento, restrito à equipe vinculada.                                                    | Calendário genérico    |

## Atendimento e agendamento

| Termo             | Contrato (EN)                | Definição                                                                                                                                                            | Evitar                                |
| ----------------- | ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| Cliente           | `Customer`                   | Pessoa identificada por telefone normalizado/WhatsApp ou vínculo opcional no chat, com estágio CRM, tags, notas e histórico em um estabelecimento.                   | Usuário logado                        |
| Visitante         | `Guest`                      | Pessoa atendida em uma conversa sem identificação prévia antes de informar nome ou telefone.                                                                         | Usuário logado                        |
| Atendente         | `Receptionist` / `Assistant` | Papel que interpreta o pedido, consulta catálogo e agenda e apresenta ofertas válidas em nome do estabelecimento.                                                    | Bot, Robô                             |
| Conversa          | `Conversation`               | Atendimento individual de uma cliente junto a um estabelecimento, versionado a cada mudança relevante de preferências.                                               | Sessão genérica                       |
| Preferências      | `Preferences`                | Critérios ativos do pedido na conversa (serviço, profissional, orçamento máximo, data ou período).                                                                   | Filtro solto                          |
| Oferta de horário | `TimeSlotOffer`              | Opção apresentada em uma conversa com serviço, profissional, início, fim, preço e duração vinculados à versão da conversa; não bloqueia a agenda até ser confirmada. | Pré-reserva, Bloqueio                 |
| Confirmação       | `Confirmation`               | Aceitação explícita e inequívoca de uma oferta de horário específica pela cliente.                                                                                   | Aceite implícito                      |
| Reserva           | `Appointment`                | Compromisso confirmado na agenda associado a um serviço, uma profissional e um intervalo sem sobreposição.                                                           | Agendamento (usar para o fluxo geral) |
| Rastro de turno   | `TurnTrace`                  | Registro operacional de cada resposta do atendimento com modelo, latência, ferramentas acionadas e efeito sobre a reserva.                                           | Log bruto                             |

## CRM, conhecimento e operação contínua

| Termo                     | Contrato (EN)         | Definição                                                                                                                                            | Evitar              |
| ------------------------- | --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| Documento de conhecimento | `KnowledgeDocument`   | Conteúdo textual do estabelecimento (políticas, cuidados, FAQs) fragmentado e indexado em vetores (`pgvector`) para consulta por RAG.                | Arquivo solto       |
| Configuração de IA        | `AIConfiguration`     | Parâmetros estruturados do estabelecimento para tom de voz, instruções extras, pausa humana e políticas numéricas de cancelamento/reagendamento.     | Prompt hardcoded    |
| Transbordo                | `HumanHandoff`        | Transferência controlada da conversa para a equipe humana (com responsável e prazo de pausa), bloqueando respostas automáticas da IA até reativação. | Desligar bot        |
| Ação pendente             | `PendingAction`       | Intenção explícita (confirmar, cancelar ou remarcar) vinculada à versão da conversa e aguardando aceite inequívoco no canal textual.                 | Estado implícito    |
| Evento de saída           | `OutboxEvent`         | Registro persistido na mesma transação do domínio no PostgreSQL para publicação durável e idempotente no Inngest (`Transactional Outbox`).           | Disparo fire-forget |
| Lembrete                  | `AppointmentReminder` | Notificação agendada vinculada a uma reserva confirmada e revalidada antes do envio.                                                                 | Aviso avulso        |
