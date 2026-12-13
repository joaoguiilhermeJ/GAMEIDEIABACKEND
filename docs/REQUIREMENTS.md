# Requisitos

## Fontes e escopo

A seção 3 de _Spaw Ideias.pdf_, consultada na pasta vizinha `Arquivos Spaw Ideias`, apresenta os objetivos acadêmicos. A [visão de arquitetura](architecture/overview.md), o [guia de banco](database.md) e o [guia de armazenamento](storage.md) detalham o escopo técnico registrado no repositório. O PDF é uma referência externa ao Git.

## Capacidades previstas

| Capacidade            | Escopo registrado                                                                                                                                                                                                    | Evidência no checkout                                                                                                                          |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Contas e papéis       | Cadastro e login, identidade e acesso por papel `PLAYER` ou `DEVELOPER`.                                                                                                                                             | Modelo de usuário, configuração JWT e hash.                                                                                                    |
| Perfis e jogos        | Perfil de desenvolvedor, cadastro de jogo independente por seu proprietário e pesquisa por nome de jogos externos na RAWG.                                                                                           | Modelos de perfil e jogo com relações e restrições iniciais. [Pesquisa RAWG](rawg.md) disponível sem persistência ou associação a publicações. |
| Publicações           | Organizar ideias, atualizações e reclamações por jogo e categoria, com filtros e ordenação. Ideias sem jogo exigem gênero. Atualizações e reclamações exigem jogo. Publicações vinculadas usam o gênero do catálogo. | Modelo e CHECK em SQL.                                                                                                                         |
| Discussão e interação | Comentários em publicações, curtidas de publicações e comentários e contagens derivadas.                                                                                                                             | Relações e chaves compostas de curtidas.                                                                                                       |
| Exportação            | CSV de publicações públicas para desenvolvedores, com seleção explícita de campos e tratamento de fórmulas.                                                                                                          | Requisito registrado no guia de banco e na arquitetura.                                                                                        |
| Imagens               | Avatar do próprio perfil e capa do próprio jogo independente. Upload e substituição seguem o contrato do guia de armazenamento.                                                                                      | Serviço de armazenamento e campos de URL no banco.                                                                                             |
| Recomendação          | Recomendar conteúdo por preferências declaradas no perfil, conforme o objetivo acadêmico.                                                                                                                            | Objetivo do PDF. Preferências e contratos ainda precisam ser definidos.                                                                        |
| Ideias repetidas      | Testar o envio de ideias repetidas e verificar o redirecionamento previsto no PDF.                                                                                                                                   | Objetivo do PDF. Critério de similaridade e fluxo de redirecionamento ainda precisam ser definidos.                                            |

## Regras transversais

- Validar entradas e documentar contratos HTTP conforme a [arquitetura](architecture/overview.md).
- Verificar identidade, papel e propriedade no caso de uso. Normalizar e-mail e definir políticas de exclusão antes de expor as rotas correspondentes. Consulte o [guia de banco](database.md).
- Proteger referências de imagens gerenciadas em substituições concorrentes e preservar URLs externas conforme o [guia de armazenamento](storage.md).
- Manter a API verificável por testes unitários, E2E e de integração conforme o [fluxo de desenvolvimento](development-workflow.md).

Consulte o [estado atual](STATUS.md) antes de tratar uma capacidade prevista como disponível na API.
