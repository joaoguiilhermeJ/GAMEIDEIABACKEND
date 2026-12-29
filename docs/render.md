# Publicação no Render com Neon

Este roteiro descreve uma publicação futura. Só crie recursos, aplique migrations ou sincronize o Blueprint após autorização para cada operação. A [verificação local](STATUS.md) usou uma URL fictícia.

## 1. Preparar o Neon

1. Após a aprovação e integração do [render.yaml](../render.yaml) à `main`, identifique o commit a publicar. Confira o [guia de banco](database.md) e a migration `20261130000000_init`.
2. Crie um projeto PostgreSQL no Neon em região próxima ao serviço. Selecione a branch e o banco destinados à API. No painel [Connect](https://neon.com/docs/get-started/connect-neon), obtenha as duas conexões para o mesmo destino e preserve os parâmetros TLS. Guarde os valores em um gerenciador de segredos.
3. Reserve a URL com pool (host com `-pooler`) para `DATABASE_URL` no Render. Use a conexão direta em `DATABASE_URL_UNPOOLED` somente no ambiente de migração. Veja a [integração do Prisma com Neon](https://www.prisma.io/docs/orm/overview/databases/neon).
4. Em checkout isolado do commit aprovado, sem `.env` local, use Node 22.22.2 e execute `npm ci --include=dev`. Injete a URL direta sem registrá-la no histórico. Confirme projeto, branch, banco e permissões antes de escrever. Em banco novo, confirme que está vazio. Se houver objetos inesperados, interrompa e investigue o histórico.

Com autorização para aplicar a migration no destino confirmado, execute uma única vez por versão pendente e confira o estado final.

```sh
npm run prisma:deploy
npx prisma migrate status
```

Confirme a migration aplicada e as sete tabelas de negócio (`users`, `developer_profiles`, `games`, `posts`, `comments`, `post_likes` e `comment_likes`), sete chaves primárias, dez estrangeiras e quatro CHECKs. Preserve os CHECKs manuais. Remova a variável direta da sessão. Mantenha os testes automatizados de integração exclusivamente em PostgreSQL local dedicado.

## 2. Criar o serviço

No Render, escolha **New → Blueprint**, conecte o repositório do back-end e selecione a `main` com o arquivo na raiz. Revise o plano gratuito e a região antes de confirmar. A primeira sincronização pode publicar o serviço. O [Blueprint](https://render.com/docs/blueprint-spec) desativa os deploys automáticos por push com `autoDeployTrigger: 'off'`.

- Preencha manualmente `DATABASE_URL` e `CORS_ORIGINS` na criação (`sync: false`). Informe origens HTTPS exatas do front-end separadas por vírgula, sem caminho nem barra final. Confirme a origem real com Fernanda. Para mudanças posteriores, use o painel.
- O Render gera `JWT_SECRET`. Mantenha o valor estável e privado. Uma rotação invalida tokens existentes. Não envie `TEST_DATABASE_URL`, `DATABASE_URL_UNPOOLED` ou arquivos `.env` ao serviço.
- Adicione `RAWG_API_KEY` no painel para habilitar [pesquisa externa](rawg.md). Cloudinary é dispensável nas rotas atuais.
- O Blueprint define `NODE_VERSION=22.22.2`, `NODE_ENV=production`, `HOST=0.0.0.0` e `SKIP_INSTALL_DEPS=true`. Deixe o [Render fornecer PORT](https://render.com/docs/web-services). Mantenha a [versão do Node](https://render.com/docs/node-version) alinhada à `.nvmrc`.

O build executa `npm ci --include=dev && npm run prisma:generate && npm run build` para instalar também o compilador, gerar o cliente Prisma 7 e compilar o NestJS. A geração pode precisar de acesso a `binaries.prisma.sh`. O start usa `npm start` (`node dist/main.js`). Nenhum dos comandos aplica migrations.

## 3. Validar a publicação

- No domínio HTTPS atribuído, confirme `GET /api/v1/health` com 200 e `{"status":"ok"}`. Esse [health check](https://render.com/docs/health-checks) verifica apenas o processo. O [plano gratuito](https://render.com/docs/free) hiberna após 15 minutos sem tráfego e a primeira resposta pode demorar.
- Verifique separadamente a conexão com o banco por login de uma conta autorizada e consulta autenticada a `GET /api/v1/auth/me`. Não registre tokens. Confirme Swagger indisponível em produção e preflight PATCH com `Authorization` e `Content-Type` na origem permitida.
- Confira se clientes distintos compartilham a cota de login por causa do proxy do Render ou das ações do Next.js. O limitador usa `req.ip`. Verifique os saltos confiáveis antes de configurar `trust proxy` e evite confiança irrestrita.
- Em caso de regressão, interrompa a publicação e restaure uma versão anterior compatível com o schema, se disponível. Reverter o serviço não desfaz migrations. Avalie a recuperação do banco separadamente antes de qualquer nova escrita.

## Compatibilidade com o front-end

Comparação estática com o [front-end de Fernanda em 4bc009a](https://github.com/Fernanda135/spawn-ideias-frontend/tree/4bc009a918651c00f68a735a1e8e113f72be5e0a). As ações de autenticação e edição de perfil ainda simulam sucesso. A integração real depende de substituir essas simulações. Use a base HTTPS do serviço com `/api/v1` e corpos JSON.

1. `POST /auth/register` recebe apenas `name` (1–100), `email` e `password` (15–128 caracteres, ao menos um diferente de espaço). O formulário aceita oito caracteres com letra e número. Ajuste a validação antes do envio. A conta nasce `PLAYER`. Campos extras geram 400.
2. `POST /auth/login` recebe `email` e `password`. Substitua a sessão `demo` de sete dias pelo `accessToken` com validade de 900 segundos. Envie `Authorization: Bearer <token>` nas rotas protegidas e peça novo login ao expirar.
3. Se a pessoa escolheu desenvolvedor, após login use `POST /developers/profile` com `{}` ou os campos opcionais. Omita dados vazios e converta `site` para `websiteUrl` HTTPS sem credenciais. O limite é 2.048 caracteres para a URL e 1.000 para `bio`. Consulte `GET /auth/me` com o mesmo token e mapeie `PLAYER` e `DEVELOPER` para os valores minúsculos da interface. Em conflito 409, consulte o perfil existente.
4. `GET /developers/me` e `PATCH /developers/me` tratam apenas o perfil próprio. Na edição, envie ao menos um dos dois campos editáveis. Use `null` para limpar. Foto, edição de nome e e-mail, recuperação de senha e publicações ainda não têm rotas correspondentes. `GET /games/search?q=nome` pesquisa na RAWG sem persistir jogos.
