# ADR 003 — Armazenamento de avatares e capas

Status: aceito.

Usamos Cloudinary para entrega HTTPS de avatares e capas e Neon PostgreSQL para as referências. A integração fica no módulo compartilhado `storage`. Os módulos de negócio mantêm a responsabilidade de autenticar, autorizar, persistir e coordenar a substituição da imagem.

O servidor limita e normaliza as imagens antes de enviá-las pelo SDK oficial. IDs gerados no servidor permitem identificar arquivos da aplicação para limpeza. O modelo preserva uma imagem por perfil e jogo. Os identificadores opcionais serão adicionados quando os módulos consumidores implementarem as rotas.

[Fluxo e limites de upload](../../storage.md)
