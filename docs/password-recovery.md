# Recuperação de senha — etapa 1

A estrutura do back-end está implementada e verificada. O provedor padrão de entrega permanece indisponível em todos os ambientes: a solicitação retorna `503` antes de consultar a conta. A implementação simulada existe somente nos testes; não há integração com SMTP ou Resend.

## Contratos HTTP

As duas rotas são públicas, recebem JSON, rejeitam campos extras e usam `Cache-Control: no-store` nas respostas de sucesso.

| Rota                                | Entrada                                                          | Resultado                                                                                                    |
| ----------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `POST /api/v1/auth/forgot-password` | `{ "email": "ana@example.org" }`                                 | `503` com o provedor padrão. Com entrega disponível, `200` com a mesma mensagem para qualquer e-mail válido. |
| `POST /api/v1/auth/reset-password`  | `{ "token": "<token recebido>", "newPassword": "<nova senha>" }` | `204` sem corpo; exige novo login.                                                                           |

O e-mail é normalizado em minúsculas e sem espaços nas extremidades. A resposta genérica é `{ "message": "Se houver uma conta com esse e-mail, você receberá instruções de recuperação." }`. O token tem 43 caracteres base64url, gerados de 32 bytes aleatórios. A nova senha segue a regra atual: 15–128 caracteres, ao menos um não branco, espaços preservados e rejeição de substitutos UTF-16 isolados.

Entrada inválida ou token desconhecido, expirado, substituído ou consumido gera `400`; limite por IP gera `429`; indisponibilidade da entrega ou capacidade temporária excedida gera `503`. Erros internos são sanitizados. Token, senha e JWT não integram a resposta da recuperação nem seus logs.

## Proteções e persistência

- Forgot: cinco requisições por minuto por IP; reset: dez. Há cota adicional de três solicitações por e-mail normalizado a cada 15 minutos, inclusive para contas inexistentes; o excesso é suprimido com a resposta genérica. Os contadores são locais à instância; o mapa por e-mail guarda hashes, tem TTL e limite de 10.000 entradas (`503` se não houver capacidade).
- Somente SHA-256 do token é persistido, com validade de 15 minutos e um registro por conta. Nova solicitação aceita substitui o anterior. O [guia de banco](database.md#recuperação-de-senha) descreve a migration.
- Solicitação e reset usam o mesmo bloqueio transacional da conta. O reset revalida hash e expiração após o bloqueio; consome o token, grava o hash Argon2id pelo `PasswordService` e incrementa `sessionVersion` atomicamente. Uma falha reverte as três operações.
- Novos JWTs HS256 contêm `sub`, `sv`, `iat` e `exp`, com validade de 900 segundos. O login lê `sv` junto ao hash da senha; o guard compara a versão com o banco em toda autenticação. JWT legado sem `sv` vale apenas enquanto a conta estiver na versão zero. Após reset, todos os JWTs anteriores geram `401`.

O contrato `RecoveryMessageDelivery`, injetado por `RECOVERY_MESSAGE_DELIVERY`, separa disponibilidade e entrega. Se um provedor já considerado disponível falhar no envio, o caso de uso mantém a resposta genérica para não revelar a conta e tenta remover somente o hash daquela solicitação, preservando tokens concorrentes. Essa limpeza é best-effort; não há retry ou observabilidade de entrega nesta etapa. Veja o [ADR 005](architecture/decisions/005-recuperacao-senha.md) e as [evidências de testes](STATUS.md#recuperação-de-senha--etapa-1--02012027).

## Próxima etapa: Resend

Nenhuma variável nova é lida nesta etapa. Estes nomes são **propostas ainda não implementadas**:

| Variável proposta    | Uso futuro                                                            |
| -------------------- | --------------------------------------------------------------------- |
| `RESEND_API_KEY`     | Credencial do provedor, mantida fora do Git e dos logs.               |
| `RESEND_FROM_EMAIL`  | Remetente com domínio verificado.                                     |
| `PASSWORD_RESET_URL` | URL HTTPS confiável da página de redefinição, definida pelo servidor. |

Faltam o adapter Resend, remetente verificado, template e composição segura do link. Antes de habilitar o provedor, tratar timeouts, retry, observabilidade sem segredos e entrega assíncrona para reduzir diferenças de latência entre conta existente e inexistente. Com múltiplas instâncias, definir proteção distribuída contra abuso. `.env`, front-end, Neon e deploy não foram alterados nesta etapa.
