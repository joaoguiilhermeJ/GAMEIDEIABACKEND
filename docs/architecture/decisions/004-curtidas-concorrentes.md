# 004 — Serialização de mutações de curtidas por alvo

Status: aceita para a etapa 3.7.

## Contexto

As chaves compostas impedem duplicatas em `post_likes` e `comment_likes`. Elas não ordenam um `DELETE` que encontra zero linhas contra um `PUT` concorrente. Retornar apenas o estado solicitado junto a uma contagem lida separadamente pode produzir respostas inconsistentes.

## Decisão

Cada mutação usa uma transação `ReadCommitted` com bloqueio da linha do alvo (`posts` ou `comments`) por `SELECT ... FOR UPDATE`, antes de inserir ou remover a curtida. O SQL é parametrizado e os nomes das tabelas são fixos. Alvo ausente gera `404`.

`PUT` insere o par da sessão com `skipDuplicates`; `DELETE` remove apenas esse par. A resposta deriva contagem e estado da relação dentro da mesma transação, enquanto o alvo continua bloqueado. Consultas públicas/personalizadas usam `RepeatableRead` e selecionam apenas a relação da conta autenticada para calcular `liked`.

## Consequências

- Mutações da API para o mesmo alvo são serializadas entre processos e instâncias. Alvos diferentes podem progredir independentemente.
- Repetições são idempotentes e preservam as curtidas de outras contas. A exclusão do alvo continua coordenada pelas FKs e pelo PostgreSQL.
- Um alvo muito disputado pode aguardar locks e atingir os limites da transação. Não há garantia de que a resposta permaneça atual após outra transação concluir.
- Novos escritores de curtidas devem seguir o mesmo protocolo. Escritas SQL diretas que ignorem o lock mantêm a unicidade da chave, mas ficam fora da garantia de ordenação da API.
- Não há novos índices, tabelas, contadores persistidos ou migrations nesta etapa.
