# Decisões

Os ADRs em [`architecture/decisions/`](architecture/decisions/) são o registro das decisões arquiteturais aceitas. Este índice aponta para os registros e para os detalhes operacionais.

| ADR                                                                                 | Decisão                                                                                                                            | Referência operacional                           |
| ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| [001 — Fundação e limites dos módulos](architecture/decisions/001-fundacao.md)      | Monólito modular em NestJS e evolução por casos de uso.                                                                            | [Visão de arquitetura](architecture/overview.md) |
| [002 — Prisma e isolamento de conexões](architecture/decisions/002-persistencia.md) | URL pooled para a API, URL direta para a CLI e banco local dedicado para integração.                                               | [Guia de banco](database.md)                     |
| [003 — Armazenamento de avatares e capas](architecture/decisions/003-cloudinary.md) | Cloudinary entrega as imagens e PostgreSQL guarda as referências. Casos de uso coordenam autorização, persistência e substituição. | [Guia de armazenamento](storage.md)              |

O [ADR 004 — Serialização de mutações de curtidas por alvo](architecture/decisions/004-curtidas-concorrentes.md) registra o uso de locks transacionais nas curtidas da etapa 3.7, com as tabelas e chaves existentes.

O [ADR 005 — Recuperação de senha e revogação de sessões](architecture/decisions/005-recuperacao-senha.md) define tokens de uso único, bloqueio por conta, versão de sessão e entrega indisponível até a integração do provedor. Consulte o [contrato de recuperação](password-recovery.md).

O relato sobre Git no ADR 001 descreve o ambiente original. Para a situação verificada neste checkout, consulte o [estado atual](STATUS.md).

Registre novas decisões em ADRs numerados com contexto, decisão e consequências. Quando uma decisão for substituída, vincule os dois registros e atualize este índice.
