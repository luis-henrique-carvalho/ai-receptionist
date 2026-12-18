# AI Receptionist

SaaS de atendimento e agendamento para pequenos negócios que trabalham com hora marcada. A especificação da primeira entrega, em [milestone-01.md](docs/milestone-01.md), define o fluxo do chat local ao catálogo e à agenda. O WhatsApp entra como canal de atendimento.

O [PRD.md](docs/PRD.md) define o escopo e os critérios de sucesso do MVP. O [ARCHITECTURE.md](docs/ARCHITECTURE.md) descreve a arquitetura e os padrões de implementação e revisão. O [GLOSSARY.md](GLOSSARY.md) reúne os termos usados nos requisitos e nos tickets.

## Software Factory

O [factory.yaml](factory.yaml) usa a [Open Factory Spec 0.2.0](https://github.com/warpdotdev/open-factory-spec/blob/main/SPEC.md). A Factory organiza os agentes que desenvolvem o software. O atendente que conversa com clientes será parte da aplicação.

| Etapa       | Worker        | Entrega                                                       |
| ----------- | ------------- | ------------------------------------------------------------- |
| Planejar    | Foreman       | Escopo de ponta a ponta e decisões com Luís                   |
| Implementar | Implementador | Fluxo executável, verificações e diff identificado            |
| Revisar     | Revisor       | Parecer independente sobre a mudança e os critérios de aceite |
| Apresentar  | Foreman       | Demonstração, limitações e decisões técnicas                  |

O início é manual, com um implementador por entrega. Isso dá um dono ao fluxo que cruza chat, ferramentas e agenda. Para delegar trabalho em paralelo depois, primeiro combine os contratos entre as partes e mantenha cada implementação em sua própria branch ou worktree.

### Rodar manualmente com Codex

Abra esta pasta no Codex e cole a demanda da [primeira entrega](docs/milestone-01.md). Peça ao agente para seguir `factory.yaml` e as instruções do Foreman. Depois de implementar, abra uma sessão separada na pasta do projeto para o Revisor. Passe o caminho do diff ou a base e o commit, os critérios de aceite e os resultados dos testes. Este é um modo manual de seguir o blueprint. A execução automática exige um runtime compatível.

### Conectar ao Warp Factories

1. Publique o projeto em um repositório Git que seu time do Warp possa acessar. O manifesto local tem `repositories: []` até essa escolha.
2. Prepare uma versão do manifesto para Warp com `schemaVersion: v1alpha1`, `alias: ai-receptionist` e o repositório real em `repositories`. Para usar Codex no runtime do Warp, selecione um modelo disponível no time e configure a autenticação no Warp. O exemplo oficial usa `workerDefaults.harness.auth.source: managedSecret` e `secretName: CODEX_API_KEY` depois de criar o segredo gerenciado.
3. Valide a árvore completa com o validador do Warp ou o Factory MCP. Depois, escolha **Link an existing factory definition** e aponte para a branch que contém o manifesto compatível. Se ele estiver na raiz, deixe **Factory folder** em branco.
4. Inicie uma execução manual com a demanda de `docs/milestone-01.md`. Confirme que o Revisor recebeu a mesma revisão do código que o Implementador testou antes de adicionar gatilhos automáticos.

Documentação do Warp sobre [definição e validação](https://docs.warp.dev/factories/factory-as-code/) e [vínculo de uma definição existente](https://docs.warp.dev/factories/link-existing-definition/).
