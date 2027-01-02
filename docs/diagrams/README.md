# Diagramas acadêmicos

Diretório reservado para artefatos aprovados de entidade-relacionamento, classes, casos de uso e sequência. Registre junto de cada artefato a versão e o requisito que ele representa.

- [DER do back-end e extensão Cloudinary](DER.md) — referência técnica do modelo na base `28c44dc` e da persistência futura de referências de imagem, conforme o [ADR 003](../architecture/decisions/003-cloudinary.md). A aprovação acadêmica permanece em aberto.

A integração das etapas 3.5/3.6 mantém as cardinalidades do DER e acrescenta ao schema físico os campos opcionais `users.avatar_url` e `users.avatar_public_id`, necessários ao contrato de autor público. Essa diferença em relação à base histórica do diagrama está registrada no [guia de banco](../database.md#pré-requisito-de-autor-público-nas-publicações); não foram acrescentadas entidades ou relações.

A recuperação da etapa 3.8 acrescenta `developer_follows` ao modelo físico, ligando a conta seguidora ao perfil de desenvolvedor por chave composta, com cascatas e CHECK contra auto-follow. A etapa 3.9 reutiliza os campos de foto pessoal já existentes em `users`, separados da imagem do perfil de desenvolvedor. O DER de referência foi preservado; a inclusão gráfica de follows permanece pendente. Consulte o [guia de banco](../database.md#seguir-desenvolvedores) e os [contratos recuperados](../REQUIREMENTS.md#seguir-desenvolvedores--etapa-38).

A etapa 1 de recuperação de senha adiciona `password_recovery_tokens` (relação opcional um para um com `users`) e `users.session_version` ao modelo físico, totalizando nove tabelas e quatro migrations. O DER de referência permanece preservado; a atualização gráfica dessa relação está pendente. Consulte o [guia de banco](../database.md#recuperação-de-senha) e o [ADR 005](../architecture/decisions/005-recuperacao-senha.md).
