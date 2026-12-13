# Spaw Ideias — instruções para agentes

Este diretório é a raiz do repositório e da API NestJS. Mantenha alterações e documentação do back-end neste projeto.

## Antes de alterar

1. Rode `git status --short --branch` e preserve mudanças existentes.
2. Leia o [contexto do projeto](docs/PROJECT_CONTEXT.md), os [requisitos](docs/REQUIREMENTS.md), as [decisões](docs/DECISIONS.md) e o [estado atual](docs/STATUS.md).
3. Confira o código, os testes e as migrations relevantes. Para entender o comportamento atual, use a composição da aplicação, os contratos HTTP e as restrições SQL. Consulte os requisitos e ADRs para entender o comportamento pretendido.
4. Se houver divergência, registre-a e confirme o escopo antes de transformá-la em decisão de produto.

## Durante e depois da tarefa

- Siga o [fluxo de desenvolvimento](docs/development-workflow.md) para mudanças de código. Use a versão do Node indicada em `.nvmrc` e os scripts de `package.json`.
- Consulte o [guia de banco](docs/database.md) antes de alterar persistência. Preserve os CHECKs manuais e use um banco dedicado para migrations em desenvolvimento e testes de integração.
- Consulte o [guia de armazenamento](docs/storage.md) para imagens. A autorização e a origem da referência para exclusão pertencem ao caso de uso.
- Mantenha credenciais e URLs com segredos fora do Git e dos registros de contexto.
- Atualize `docs/STATUS.md` quando mudar a implementação ou a verificação registrada. Atualize os requisitos quando o escopo for confirmado, acrescente ADRs para decisões arquiteturais e mantenha o [índice de diagramas](docs/diagrams/README.md) alinhado ao modelo.

## Coordenação da equipe de back-end

Para cada funcionalidade solicitada, o Codex principal coordena os passos abaixo e confere as evidências. Use os subagentes nativos com os perfis em [`.codex/agents/`](.codex/agents/). O Desenvolvedor Back-end usa o papel nativo `worker`.

1. **Planejamento.** Confirme o requisito, identifique contratos, dados, autorizações, arquivos e testes afetados. Planeje uma mudança pequena compatível com a arquitetura.
2. **Implementação.** Delegue ao `worker` o código e os testes necessários. Informe escopo, critérios de aceite e arquivos sob sua responsabilidade. O worker segue o fluxo do projeto e corrige somente defeitos confirmados dentro do escopo.
3. **Revisão independente.** Delegue ao `revisor` a análise do diff resultante. Para mudanças sensíveis, como autenticação, autorização, dados pessoais, upload ou exportação, solicite também o perfil `seguranca`. Os dois perfis trabalham em leitura e podem atuar em paralelo sobre a mesma versão estável.
4. **Testes.** Delegue ao `qa` as verificações aplicáveis e solicite comandos, resultados, cobertura observada e bloqueios. Use PostgreSQL local dedicado nos testes de integração. Mantenha o Neon de produção fora dos testes.
5. **Correção.** Encaminhe os problemas confirmados ao `worker`. Depois de cada correção, repita a revisão afetada e os testes pertinentes. Resolva os impedimentos ou registre o bloqueio e seu impacto.
6. **Documentação.** Após a validação, informe ao `documentador` a versão verificada e as evidências. Atribua apenas os arquivos documentais pertinentes, incluindo metadados Swagger quando necessário. Mudanças documentais em fontes devem ficar restritas às anotações autorizadas.
7. **Validação final.** Confira o diff final e as evidências da versão entregue. Relate o que foi aprovado, comandos e resultados, verificações pendentes e motivos. Classifique como pendente quando faltar evidência indispensável ou persistir um problema impeditivo.

Delegue com contexto suficiente e mantenha a coordenação no agente principal. Enquanto um agente edita um arquivo, os demais preservam esse arquivo. O worker concentra as mudanças de implementação e o documentador atua após a validação. Se os perfis personalizados estiverem indisponíveis, use os papéis nativos disponíveis com as mesmas instruções. Se a delegação estiver indisponível, faça as etapas em sequência e identifique a revisão como feita pelo coordenador.

Quando disponíveis, use as skills do Superpowers conforme a etapa: `subagent-driven-development` na delegação, `test-driven-development` na implementação, `requesting-code-review` e `receiving-code-review` na revisão, `systematic-debugging` na investigação e `verification-before-completion` no fechamento. Use `security-best-practices` na auditoria e `gh-fix-ci` para investigar falhas de GitHub Actions quando solicitado. Siga o fluxo acima mesmo sem essas skills.

Restrinja as tarefas ao back-end e ao escopo solicitado. Preserve o DER sem autorização explícita de mudança, evite migrations destrutivas, mantenha segredos fora dos relatos e só faça commit ou push quando solicitado.
