# Arquitetura e padrões do AI Receptionist

Este documento orienta a implementação e a revisão do MVP. O [PRD.md](PRD.md) define o comportamento, o [milestone-01.md](milestone-01.md) registra a decisão aprovada sobre ofertas e o [GLOSSARY.md](../GLOSSARY.md) define a linguagem do domínio. As escolhas marcadas como propostas devem ser validadas pelos experimentos indicados ao final.

## Arquitetura do MVP

A proposta é um **monólito modular** com Next.js App Router e TypeScript. O chat, o login e a agenda usam shadcn/ui com Tailwind CSS. Better Auth autentica a equipe do estabelecimento. O servidor executa o atendente com Vercel AI SDK, valida entradas com Zod e acessa PostgreSQL via Drizzle. Um deploy e um banco simplificam a demonstração. Os módulos mantêm o agendamento reutilizável quando o WhatsApp entrar. A necessidade de escalar algum módulo de forma independente ou de dar sua operação a outro time justificaria rever essa topologia.

| Responsabilidade | Onde fica | O que pertence ali |
| --- | --- | --- |
| Chat e agenda da demonstração | Interface e handlers em `src/app/` | Ler mensagens, renderizar ofertas e reservas, encaminhar ações, resolver a sessão no servidor e traduzir resultados para a interface. |
| Interface compartilhada | `src/components/ui/` | Manter os componentes do shadcn/ui e compô-los nas telas de login, chat e agenda. |
| Autenticação | Instância do Better Auth no servidor e handler em `src/app/api/auth/[...all]/route.ts` | Gerenciar login, saída e sessão da equipe. Expor a identidade autenticada às operações de autorização da aplicação. |
| Atendimento | `src/modules/atendimento/` | Preparar o contexto do turno, chamar o modelo, expor ferramentas e converter seus retornos em dados para o chat. |
| Agendamento | `src/modules/agendamento/` | Manter as regras de oferta e reserva e coordenar consulta, emissão, invalidação e confirmação. Expõe operações chamadas pelas ferramentas e pelos handlers. |
| Catálogo | `src/modules/catalogo/` | Consultar serviços, preços, durações e profissionais habilitadas para um estabelecimento. |
| Persistência | `src/db/` e adaptadores dos módulos | Configurar Drizzle, manter esquema e migrações e implementar consultas e gravações escopadas ao estabelecimento. |

Esses caminhos são propostos para a primeira implementação. Comece com o contexto de **Agendamento** do glossário. Catálogo e Atendimento são módulos da aplicação. O núcleo que decide sobre uma reserva usa tipos e regras do domínio. Next.js, Vercel AI SDK e Drizzle entram nas fronteiras do fluxo. Adote uma interface própria quando precisar isolar um efeito externo ou quando mais de um chamador depender do mesmo contrato.

## Fluxo de dados e autoridade

```mermaid
sequenceDiagram
    actor C as Cliente
    participant A as Aplicação Next.js
    participant M as Modelo
    participant P as PostgreSQL
    C->>A: Envia pedido em texto livre
    A->>M: Envia contexto e ferramentas
    M->>A: Solicita catálogo ou opções de horário
    A->>P: Consulta dados e registra as ofertas geradas
    P-->>A: Retorna ofertas com identificadores
    A-->>M: Retorna resultados das ferramentas
    A-->>C: Apresenta as ofertas disponíveis
    C->>A: Confirma uma oferta específica
    A->>P: Valida e tenta registrar a reserva
    alt Reserva gravada ou já existente
        P-->>A: Retorna a reserva
        A-->>C: Exibe confirmação com os dados gravados
    else Horário ocupado
        P-->>A: Retorna conflito
        A-->>C: Solicita nova escolha e apresenta opções quando houver
    end
```

- **Contexto do turno.** Combine fuso e data de referência do estabelecimento, preferências atuais, ofertas aplicáveis e as mensagens relevantes da conversa. O servidor lê o estado atual da conversa. Texto do chat e resultados do modelo entram como dados que precisam de validação. Quando uma atualização de preferência for aceita pelo backend, invalide as ofertas incompatíveis na mesma operação. Respostas de turnos antigos usam um controle de versão ou outra proteção equivalente para evitar publicar novas ofertas para um pedido superado.
- **Ferramentas.** Comece com contratos pequenos, como `consultar_catalogo` e `buscar_ofertas_de_horario`. A primeira consulta serviços. A segunda valida os filtros, consulta a agenda e registra as ofertas que retorna. Cada contrato usa Zod para entradas e um resultado tipado para sucesso, ausência de opções ou falha. O servidor fornece o contexto da conversa e do estabelecimento. O modelo propõe os filtros a partir da conversa. A aplicação limita passos e tempo por turno e encerra com resposta útil se uma consulta falhar.
- **Apresentação.** Horários, preços e durações das opções vêm dos dados estruturados fornecidos pelo backend. O modelo pode explicar as opções. A interface usa o identificador e os dados do servidor para renderizar uma oferta específica. O resumo de sucesso usa o resultado da gravação.
- **Confirmação.** A proposta para o chat local é uma ação explícita por oferta, como o botão **Confirmar este horário**. A cliente também pode indicar uma preferência pelo texto. Se a mensagem for ambígua, o atendente pede esclarecimento. A ação de confirmação usa a sessão da cliente e o identificador da oferta. O backend deriva estabelecimento e conversa da sessão e decide se pode gravar. Um texto produzido pelo modelo jamais concede autorização de escrita.

## Autenticação e acesso

| Ator | Identidade no MVP | Permissão |
| --- | --- | --- |
| Responsável pelo estabelecimento | Conta de demonstração provisionada pela aplicação, com login por e-mail e senha e sessão do Better Auth. | Consultar a agenda do estabelecimento ao qual a conta está vinculada. |
| Cliente do chat | Sessão de visitante criada pelo servidor ao abrir o chat do estabelecimento de demonstração. | Consultar opções, acessar a própria conversa e confirmar as próprias ofertas. |

Use o adaptador Drizzle do Better Auth com o mesmo PostgreSQL da aplicação e versione as migrações das tabelas de identidade. A demonstração oferece login e saída com a conta provisionada no ambiente local. O provisionamento usa o mecanismo de credenciais do Better Auth e recebe a senha pela configuração local. O cadastro público de contas fica fora deste fluxo.

No servidor, a leitura da agenda valida a sessão do Better Auth e consulta o vínculo entre o usuário e o estabelecimento. A mesma verificação vale para a página e seus endpoints, inclusive após logout ou revogação de acesso. O identificador de estabelecimento recebido em uma rota serve como seletor e precisa corresponder ao vínculo autorizado. O chat usa a sessão de visitante para resolver a conversa e o estabelecimento, inclusive na confirmação. A sessão do chat concede apenas as ações previstas para a própria conversa.

## Dados e consistência da agenda

| Registro | Dados essenciais |
| --- | --- |
| Estabelecimento | Identidade e fuso usado para interpretar e exibir horários. |
| Identidade da equipe | Usuário e sessão gerenciados pelo Better Auth. O vínculo de acesso relaciona o usuário ao estabelecimento e é mantido pela aplicação. |
| Serviço e profissional | Serviço com preço e duração. Profissional vinculada ao estabelecimento e aos serviços que pode atender, com os intervalos em que atende. |
| Conversa | Vínculo com a sessão do chat e o estabelecimento, preferências atuais e estado necessário para recuperar ofertas aplicáveis. |
| Oferta de horário | Conversa, estabelecimento, serviço, profissional, início, fim, preço e duração apresentados, além da informação necessária para verificar sua validade. |
| Reserva | Oferta de origem, estabelecimento, profissional, serviço, intervalo e dados confirmados para exibição na agenda. |

Use valores monetários em centavos inteiros, instantes em `timestamptz` e intervalos com início inclusivo e fim exclusivo (`[início, fim)`). Dois atendimentos adjacentes podem compartilhar o limite. Guarde o fuso do estabelecimento separadamente e use-o para interpretar e exibir horários. Escopo por estabelecimento vale também para consultas, chaves e relacionamentos. Use restrições referenciais que impeçam vincular registros de estabelecimentos diferentes.

### Confirmação transacional

1. Resolva a sessão no servidor. Na transação, serialize a confirmação e as mudanças de preferência da mesma conversa, por exemplo com bloqueio da linha da conversa. Localize a oferta pelo identificador dentro da conversa e do estabelecimento autorizados. Se já gerou uma reserva, devolva essa reserva antes de verificar se a oferta ainda vale para uma nova gravação.
2. Valide a aceitação e a oferta atual. Confira serviço, profissional, preço, duração e disponibilidade. Se preço ou duração mudaram, exija nova confirmação da oferta atualizada.
3. Grave a reserva sob uma restrição de unicidade para a oferta de origem e uma garantia de exclusão de sobreposição entre reservas ativas. A opção proposta é uma constraint `EXCLUDE USING gist` com igualdade para estabelecimento e profissional e `&&` sobre `tstzrange`. A extensão `btree_gist` permite combinar os identificadores com o intervalo. Use migração SQL do Drizzle quando necessário.
4. Responda com sucesso após o commit. Se o banco rejeitar a gravação por sobreposição, encerre a transação e devolva um conflito de horário. A conversa pode então buscar novas opções. Uma repetição da mesma confirmação recupera a reserva anterior em vez de criar outra. Uma oferta, por si só, mantém o intervalo disponível.

A consulta prévia ajuda a encontrar horários, mas duas clientes podem receber a mesma disponibilidade. A restrição do banco arbitra a corrida entre transações. Se o Postgres escolhido para o piloto restringir `btree_gist`, avalie serializar todas as gravações de uma profissional por estabelecimento dentro de uma transação. Essa alternativa depende de todos os caminhos de escrita seguirem o mesmo protocolo e deve passar pela mesma integração concorrente.

## Padrões de implementação e revisão

| Tema | Padrão do projeto |
| --- | --- |
| Linguagem e nomes | Use TypeScript em modo estrito. Use nomes de operações com verbos e mantenha os conceitos do glossário, mesmo quando traduzidos no código. Use `snake_case` para nomes de ferramentas e do esquema SQL. |
| Interface | Use os componentes do shadcn/ui via composição e reutilize variantes e tokens semânticos. Mantenha as ações e os estados da interface acessíveis por teclado, com rótulos e mensagens de erro vinculados aos campos. |
| Limites entre módulos | Handlers e ferramentas delegam para as mesmas operações de aplicação. Regras de negócio ficam em Agendamento e Catálogo. Evite duplicar validações de negócio ou criar camadas que apenas repassam argumentos. |
| Contratos e erros | Valide dados HTTP e argumentos de ferramentas nas entradas. Retorne resultados explícitos para falta de opções, oferta inválida, conflito e falha temporária. O chat traduz esses resultados em ações para a cliente. |
| Identidade e acesso | Better Auth valida a identidade da equipe. A aplicação aplica permissões por estabelecimento nas operações de leitura e escrita. Cada conversa de visitante pertence ao contexto resolvido pelo servidor. |
| Configuração e migrações | Mantenha chaves e conexões no servidor. Ao adicionar configuração, documente as variáveis com valores fictícios em `.env.example`. Versione migrações e mantenha um seed reproduzível para a demonstração. |
| Qualidade | Use formatação, lint e checagem de tipos automatizados. Teste comportamentos pelas operações públicas. Registre no README os comandos disponíveis para rodar a demo, os testes e os evals à medida que forem implementados. |
| Revisão | O implementador entrega a referência exata do diff e dos testes. O revisor avalia o comportamento pelo PRD e pelos tickets e os padrões por este documento, pelo glossário e pelas instruções do projeto. |

## Verificação e rastros

| Camada | Evidência exigida para a primeira entrega |
| --- | --- |
| Regras determinísticas | Verificar cálculo de duração e orçamento, escopo por estabelecimento, invalidação de oferta e erros tipados. A integração com PostgreSQL cobre idempotência e concorrência com transações independentes, intervalos parcialmente sobrepostos e horários adjacentes. |
| Autenticação e acesso | Provar que a conta provisionada entra, consulta a agenda autorizada e perde acesso ao sair. Exercitar acesso à página e ao endpoint sem sessão, com sessão de visitante ou com conta vinculada a outro estabelecimento. Usar um segundo estabelecimento fictício como dado de teste de isolamento. |
| Evals do atendente | Usar dados fictícios e os mesmos diálogos nas comparações de modelo ou prompt. Verificar a ferramenta escolhida, os argumentos, a correspondência com dados reais do cenário e o estado final. Incluir pedido típico, mudança de preferência, orçamento sem opção, confirmação ambígua e horário ocupado. |
| Demonstração | Executar o chat até a reserva aparecer na agenda. Mostrar também um conflito recuperável com nova busca e uma confirmação repetida que retorna a mesma reserva. |
| Operação | Correlacionar a mensagem, a ferramenta e o resultado com identificadores técnicos. Registrar argumentos necessários e retornos resumidos com dados sensíveis removidos, latência, tokens e custo quando disponível. Registre também se a operação gravou, reutilizou ou rejeitou a reserva. |

## Decisões a validar na primeira entrega

| Proposta | Trade-off | Evidência que mudaria a escolha |
| --- | --- | --- |
| Confirmar por ação explícita no chat local | A seleção de uma oferta fica clara e testável. A interação exige um passo visual. | Se os testes com clientes mostrarem abandono nessa etapa, comparar com confirmação textual em diálogos ambíguos. Uma interpretação textual precisa produzir uma aceitação verificável de uma oferta específica antes de habilitar escrita. |
| Impedir sobreposição com exclusão no PostgreSQL | A regra se aplica a qualquer caminho de escrita no banco. A migração depende de suporte a `btree_gist` no ambiente escolhido. | Compatibilidade do ambiente e resultado dos testes com duas conexões concorrentes e intervalos parcialmente sobrepostos. |
| Escolher o modelo após rodar os evals | Um modelo inicial permite montar a demonstração. Comparar alternativas exige repetir os mesmos diálogos e medir as mesmas saídas. | Taxa de tarefas concluídas, erros de ferramenta, latência e custo por conversa no mesmo conjunto de avaliação. |

## Referências técnicas

- Handlers no App Router. [Next.js](https://nextjs.org/docs/app/getting-started/route-handlers)
- Componentes e configuração do frontend. [shadcn/ui](https://ui.shadcn.com/docs/installation/next)
- Autenticação no App Router e persistência de identidade. [Integração do Better Auth com Next.js](https://better-auth.com/docs/integrations/next) · [Adaptador Drizzle](https://better-auth.com/docs/adapters/drizzle)
- Contratos e execução de ferramentas. [Vercel AI SDK](https://ai-sdk.dev/docs/ai-sdk-core/tools-and-tool-calling)
- Restrições de exclusão para intervalos. [PostgreSQL](https://www.postgresql.org/docs/current/rangetypes.html#RANGETYPES-CONSTRAINT)
- Migrações em SQL. [Drizzle](https://orm.drizzle.team/docs/kit-custom-migrations)
