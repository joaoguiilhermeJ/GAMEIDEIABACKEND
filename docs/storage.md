# Upload de imagens

O Cloudinary entrega imagens por HTTPS e fornece um identificador para exclusão. A API usa o SDK oficial para uploads assinados no servidor. PostgreSQL guarda apenas as referências. O `AvatarsModule` importa `StorageModule` para a foto pessoal da conta; upload de logo do desenvolvedor e capa de jogo permanece planejado.

## Configuração

Defina `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY` e `CLOUDINARY_API_SECRET` com as credenciais do ambiente Cloudinary da aplicação. Use `.env` localmente e o gerenciador de segredos do ambiente hospedado. A configuração aceita as três variáveis vazias enquanto o armazenamento estiver desabilitado e rejeita configuração parcial na inicialização. O módulo usa a URL de entrega padrão `res.cloudinary.com` e retorna 503 se um upload for solicitado com o armazenamento desabilitado.

Mantenha as credenciais no servidor. O SDK recebe metadados e opções definidos pelo código, e os logs registram mensagens genéricas de falha. Para testes automatizados, o Cloudinary é substituído por mocks.

## Imagens e limites

| Uso                       | Entrada e saída             |
| ------------------------- | --------------------------- |
| Foto pessoal da conta     | Até 2 MiB (2.097.152 bytes) |
| Capa de jogo independente | Até 5 MiB (5.242.880 bytes) |

O serviço recebe um buffer e o MIME declarado. Checa tamanho e assinatura, confirma o formato por decodificação e exige MIME correspondente a JPEG, PNG ou WebP. O decodificador tem limite de 12 milhões de pixels. Imagens identificadas como multiquadro são rejeitadas. O reprocessamento aplica a orientação, remove metadados e exporta WebP. O resultado também precisa respeitar o teto em bytes. O SDK envia em memória com `resource_type=image`, sem sobrescrever arquivos anteriores. Cada imagem recebe um UUID no namespace da aplicação e da finalidade. URLs externas de jogos permanecem nos campos atuais.

## Foto pessoal — contrato ativo da etapa 3.9

Todas as rotas exigem JWT válido de `PLAYER` ou `DEVELOPER` e selecionam exclusivamente a conta autenticada. A foto pessoal é independente da imagem/logo em `developer_profiles.avatar_url`.

| Rota                             | Resultado `200`                                         |
| -------------------------------- | ------------------------------------------------------- |
| `GET /api/v1/users/me/avatar`    | Retorna `{ avatarUrl }`, com `Cache-Control: no-store`. |
| `PUT /api/v1/users/me/avatar`    | Substitui a foto e retorna `{ avatarUrl }`.             |
| `DELETE /api/v1/users/me/avatar` | Limpa a referência e retorna `{ avatarUrl: null }`.     |

O upload recebe `multipart/form-data` com exatamente um arquivo `photo`, sem campos textuais, até 2 MiB, em JPEG, PNG ou WebP. O parser limita arquivos, campos, partes e tamanho; autenticação e limite de dez uploads por minuto por IP atuam antes de processar a imagem. `DELETE` aceita corpo ausente ou `{}` e rejeita campos extras. Identificadores de limpeza nunca são aceitos do cliente nem expostos na resposta.

As respostas de erro são `400` para multipart/entrada inválida, `401` para JWT ausente/inválido ou conta removida antes do guard, `404` se a conta desaparecer após a autenticação, `409` para troca concorrente, `413` para tamanho excessivo, `415` para conteúdo/MIME inválido, `429` para rate limit, `502` para falha de upload e `503` para armazenamento desabilitado. JPEG/PNG/WebP válidos são normalizados para WebP pelo serviço compartilhado.

```bash
curl --request PUT \
  --header "Authorization: Bearer ${USER_TOKEN}" \
  --form 'photo=@avatar.png;type=image/png' \
  http://127.0.0.1:3000/api/v1/users/me/avatar
```

URL e identificador são gravados juntos em `users.avatar_url` e `users.avatar_public_id`, condicionando a escrita à referência observada. Após confirmação, o serviço tenta remover somente o ativo anterior gerenciado. Se perder a disputa, limpa somente o upload desta operação e responde `409`. URLs externas são desvinculadas sem excluir arquivos externos. Uma falha de limpeza após confirmação mantém a nova referência funcional.

Se a escrita lançar uma exceção e a confirmação for incerta, o comportamento recuperado preserva os arquivos. Isso pode deixar um upload órfão; não há reconciliação automática nesta etapa. Cloudinary é simulado nos testes automatizados. O usuário informou que já validou a autenticação real do Cloudinary e o upload de avatar pela API; essa validação manual não foi repetida pela equipe na preparação da publicação.

## Logo e capa — contrato planejado

| Rota                                 | Autorização                                                                                           |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| `PATCH /api/v1/developers/me/avatar` | JWT de desenvolvedor. O perfil é selecionado pela identidade autenticada.                             |
| `PATCH /api/v1/games/:id/cover`      | JWT de desenvolvedor. Exige jogo independente cujo `developer_id` corresponda ao usuário autenticado. |

As duas rotas usarão `multipart/form-data` com um campo binário `image`. A camada HTTP deverá exigir exatamente um arquivo, limitar quantidade de partes e bytes no parser e aplicar rate limit específico antes de processar a imagem. Faça as verificações de papel e propriedade antes de decodificar ou contatar o Cloudinary. No Swagger, documente o campo, os limites, os MIME aceitos e as respostas 400 para multipart inválido, 401/403/404 para acesso, 409 para atualização concorrente, 413 para tamanho, 415 para conteúdo, 429 para rate limit e 502/503 para indisponibilidade de armazenamento.

Esses dois endpoints ainda não estão ativos. Eles representam logo do perfil e capa, sem substituir o contrato de foto pessoal acima. A implementação futura exige conta de desenvolvedor e autorização por proprietário antes do processamento.

## Persistência e substituição planejadas

Grave a URL HTTPS em `developer_profiles.avatar_url` ou `games.image_url`. Na implementação das rotas, adicione por migration incremental os campos opcionais `avatar_public_id` e `image_public_id` para identificar os ativos gerenciados. Preserve os registros e URLs existentes.

1. Leia a referência atual e verifique a propriedade do recurso.
2. Valide e envie a nova imagem antes de alterar o banco.
3. Atualize URL e ID juntos, condicionando a escrita ao proprietário e à referência observada. Isso impede que requisições concorrentes substituam silenciosamente a mesma versão.
4. Depois de confirmar o commit, tente excluir a imagem anterior usando o ID persistido e a finalidade esperada. Preserve URLs externas e imagens sem ID gerenciado.
5. Se a alteração falhar ou perder a atualização concorrente, tente excluir o arquivo recém-enviado. Quando o resultado do commit for incerto, confirme a referência persistida antes da exclusão. Uma falha de limpeza após commit mantém a nova referência funcional.

As camadas de negócio nunca devem aceitar um public ID de exclusão do cliente. A checagem de prefixo e formato em `deleteOwned` protege o namespace e complementa a autorização e a origem da referência. Cubra a troca bem-sucedida, falhas de persistência, conflito concorrente e preservação de imagens externas com testes sem rede.
