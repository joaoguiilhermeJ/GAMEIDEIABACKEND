# Diagramas acadêmicos

Diretório reservado para artefatos aprovados de entidade-relacionamento, classes, casos de uso e sequência. Registre junto de cada artefato a versão e o requisito que ele representa.

- [DER do back-end e extensão Cloudinary](DER.md) — referência técnica do modelo na base `28c44dc` e da persistência futura de referências de imagem, conforme o [ADR 003](../architecture/decisions/003-cloudinary.md). A aprovação acadêmica permanece em aberto.

A integração das etapas 3.5/3.6 mantém as cardinalidades do DER e acrescenta ao schema físico os campos opcionais `users.avatar_url` e `users.avatar_public_id`, necessários ao contrato de autor público. Essa diferença em relação à base histórica do diagrama está registrada no [guia de banco](../database.md#pré-requisito-de-autor-público-nas-publicações); não foram acrescentadas entidades ou relações.
