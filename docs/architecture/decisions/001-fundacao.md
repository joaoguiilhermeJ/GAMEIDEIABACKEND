# ADR 001 — Inicialização e limites dos módulos

Status: aceito.

A pasta de trabalho estava vazia de código, configurações e requisitos versionáveis. O diretório `.git` estava vazio neste ambiente, então branch, histórico e alterações rastreadas não puderam ser verificados. O PDF acadêmico localizado na pasta vizinha `Arquivos Spaw Ideias` descreve o projeto e os objetivos. O modelo de sete entidades da missão fornece os atributos e relacionamentos até que um DER ou DBML aprovado seja incorporado.

Adotamos npm, Node 22, NestJS modular, TypeScript estrito e PostgreSQL. Os módulos de infraestrutura e saúde são verificáveis independentemente da autenticação completa. Módulos de negócio entram com seus primeiros casos de uso. A branch principal ainda precisa ser confirmada no Git original. O workflow atende `main` e `master`.
