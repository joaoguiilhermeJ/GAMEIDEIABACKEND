# Upload de imagens

O Cloudinary entrega imagens por HTTPS e fornece um identificador para exclusão. A API usa o SDK oficial para uploads assinados no servidor. O Neon guarda apenas as referências. Os módulos de desenvolvedores e jogos importarão `StorageModule` para usar `StorageService`.

## Configuração

Defina `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY` e `CLOUDINARY_API_SECRET` com as credenciais do ambiente Cloudinary da aplicação. Use `.env` localmente e o gerenciador de segredos do ambiente hospedado. A configuração aceita as três variáveis vazias enquanto o armazenamento estiver desabilitado e rejeita configuração parcial na inicialização. O módulo usa a URL de entrega padrão `res.cloudinary.com` e retorna 503 se um upload for solicitado com o armazenamento desabilitado.

Mantenha as credenciais no servidor. O SDK recebe metadados e opções definidos pelo código, e os logs registram mensagens genéricas de falha. Para testes automatizados, o Cloudinary é substituído por mocks.

## Imagens e limites

| Uso                       | Entrada e saída             |
| ------------------------- | --------------------------- |
| Avatar de desenvolvedor   | Até 2 MiB (2.097.152 bytes) |
| Capa de jogo independente | Até 5 MiB (5.242.880 bytes) |

O serviço recebe um buffer e o MIME declarado. Checa tamanho e assinatura, confirma o formato por decodificação e exige MIME correspondente a JPEG, PNG ou WebP. O decodificador tem limite de 12 milhões de pixels. Imagens identificadas como multiquadro são rejeitadas. O reprocessamento aplica a orientação, remove metadados e exporta WebP. O resultado também precisa respeitar o teto em bytes. O SDK envia em memória com `resource_type=image`, sem sobrescrever arquivos anteriores. Cada imagem recebe um UUID no namespace da aplicação e da finalidade. URLs externas de jogos permanecem nos campos atuais.

## Contrato HTTP planejado

| Rota                                 | Autorização                                                                                           |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| `PATCH /api/v1/developers/me/avatar` | JWT de desenvolvedor. O perfil é selecionado pela identidade autenticada.                             |
| `PATCH /api/v1/games/:id/cover`      | JWT de desenvolvedor. Exige jogo independente cujo `developer_id` corresponda ao usuário autenticado. |

As duas rotas usarão `multipart/form-data` com um campo binário `image`. A camada HTTP deverá exigir exatamente um arquivo, limitar quantidade de partes e bytes no parser e aplicar rate limit específico antes de processar a imagem. Faça as verificações de papel e propriedade antes de decodificar ou contatar o Cloudinary. No Swagger, documente o campo, os limites, os MIME aceitos e as respostas 400 para multipart inválido, 401/403/404 para acesso, 409 para atualização concorrente, 413 para tamanho, 415 para conteúdo, 429 para rate limit e 502/503 para indisponibilidade de armazenamento.

Os endpoints não estão ativos nesta etapa. Após a implementação, use uma conta de desenvolvimento e um JWT de desenvolvedor. Para o avatar, por exemplo:

```bash
curl --request PATCH \
  --header "Authorization: Bearer ${DEV_TOKEN}" \
  --form 'image=@avatar.png;type=image/png' \
  http://127.0.0.1:3000/api/v1/developers/me/avatar
```

Para a capa, troque a rota por `/api/v1/games/<id>/cover` e use um jogo independente da conta autenticada. Execute os testes locais de configuração, normalização e armazenamento com `npm run test:unit`.

## Persistência e substituição planejadas

Grave a URL HTTPS em `developer_profiles.avatar_url` ou `games.image_url`. Na implementação das rotas, adicione por migration incremental os campos opcionais `avatar_public_id` e `image_public_id` para identificar os ativos gerenciados. Preserve os registros e URLs existentes.

1. Leia a referência atual e verifique a propriedade do recurso.
2. Valide e envie a nova imagem antes de alterar o banco.
3. Atualize URL e ID juntos, condicionando a escrita ao proprietário e à referência observada. Isso impede que requisições concorrentes substituam silenciosamente a mesma versão.
4. Depois de confirmar o commit, tente excluir a imagem anterior usando o ID persistido e a finalidade esperada. Preserve URLs externas e imagens sem ID gerenciado.
5. Se a alteração falhar ou perder a atualização concorrente, tente excluir o arquivo recém-enviado. Quando o resultado do commit for incerto, confirme a referência persistida antes da exclusão. Uma falha de limpeza após commit mantém a nova referência funcional.

As camadas de negócio nunca devem aceitar um public ID de exclusão do cliente. A checagem de prefixo e formato em `deleteOwned` protege o namespace e complementa a autorização e a origem da referência. Cubra a troca bem-sucedida, falhas de persistência, conflito concorrente e preservação de imagens externas com testes sem rede.
