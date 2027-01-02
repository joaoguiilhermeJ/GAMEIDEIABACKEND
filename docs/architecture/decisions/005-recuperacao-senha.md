# 005 — Recuperação de senha e revogação de sessões

Status: aceita para a etapa 1 de recuperação de senha.

## Contexto

Tokens de recuperação precisam expirar e ser consumidos uma única vez, inclusive sob concorrência. O JWT de acesso dura 15 minutos e deve perder validade imediatamente após a redefinição. A entrega externa de e-mail está fora desta etapa.

## Decisão

Gerar 32 bytes aleatórios e persistir somente SHA-256 em `password_recovery_tokens`, com validade de 15 minutos e chave primária por conta. Solicitações e resets serializam pela linha de `users` com `SELECT ... FOR UPDATE` parametrizado. Uma nova solicitação substitui o registro anterior. O reset revalida o token após o bloqueio e, na mesma transação, remove o registro, atualiza o hash Argon2id pelo `PasswordService` e incrementa `users.session_version`.

O login assina `sv` lido junto ao hash; o guard exige correspondência com a versão atual do banco. JWT legado sem `sv` é interpretado como versão zero, preservando a compatibilidade até o primeiro reset. A identidade pública não expõe a versão.

A entrega usa `RecoveryMessageDelivery`; o provider padrão falha com `503` antes de consultar a conta. Simulações ficam restritas aos testes. Uma falha de envio após disponibilidade mantém a resposta genérica e tenta limpar somente o hash daquela solicitação.

## Consequências

Consumo, troca de senha e revogação são atômicos entre instâncias, sem alterar JWT HS256 ou os parâmetros do Argon2id. A migration é incremental e preserva as tabelas e CHECKs anteriores. Escritores futuros devem respeitar o protocolo de bloqueio da conta.

Entrega real, retry e observabilidade seguem pendentes. O rate limiting é local à instância; o futuro adapter deve tratar envio assíncrono, timeouts e diferenças de latência entre e-mails existentes e inexistentes. Contratos, limites e variáveis propostas estão no [guia de recuperação](../../password-recovery.md).
