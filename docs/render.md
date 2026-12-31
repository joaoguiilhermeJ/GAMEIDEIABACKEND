# Publicação no Render com Neon

A [auditoria de 31/12/2026](STATUS.md#auditoria-final-e-preparação-para-integração--31122026) aprovou a preparação local. **O serviço publicado e o Neon não foram validados nesta tarefa.** Este roteiro descreve as operações futuras; deploy e migrations remotas exigem autorização específica para o destino confirmado.

## 1. Preparar o Neon

1. Identifique o commit aprovado a publicar e leia o [guia de banco](database.md). Há três migrations existentes: `20261130000000_init`, `20261229000100_developer_follows` e `20261229000200_user_avatar`. Não é necessário gerar outra migration para esta auditoria.
2. Confirme projeto, branch, banco, região e histórico de migrations no Neon. Não suponha que o banco já possui o schema atual. Se precisar criar um projeto, obtenha autorização para essa ação. No painel [Connect](https://neon.com/docs/get-started/connect-neon), obtenha as duas URLs do mesmo destino e preserve os parâmetros TLS; guarde os valores em um gerenciador de segredos.
3. Reserve a conexão pooled, com host `-pooler`, para `DATABASE_URL` da API. Use a conexão direta em `DATABASE_URL_UNPOOLED` somente na sessão de migração. A [integração Prisma/Neon](https://neon.com/docs/guides/prisma) e o ADR de persistência orientam essa separação.
4. Em checkout isolado do commit aprovado, sem `.env` local, use Node 22.22.2 e `npm ci --include=dev`. Injete a URL direta sem registrá-la no histórico ou em logs. Em banco novo, confirme que está vazio; em banco existente, confira o histórico e investigue objetos inesperados antes de escrever.

Somente após autorização específica para aplicar as migrations nesse destino, execute e confira o estado final:

```sh
npm run prisma:deploy
npx prisma migrate status
```

Confirme as três migrations, oito tabelas de negócio (`users`, `developer_profiles`, `games`, `posts`, `comments`, `post_likes`, `comment_likes` e `developer_follows`), oito chaves primárias, doze estrangeiras e seis CHECKs. Preserve os CHECKs manuais. O ensaio local também aprovou aplicar `developer_follows` depois de `user_avatar`; isso não comprova o estado do Neon. Remova a URL direta da sessão ao terminar. Testes automatizados de integração devem continuar exclusivamente em PostgreSQL local dedicado.

## 2. Configurar o serviço

Após autorização para criar/publicar o serviço, escolha **New → Blueprint**, conecte o back-end e selecione a `main` com [render.yaml](../render.yaml) na raiz. Revise plano e região antes de confirmar: a primeira sincronização pode publicar. O [Blueprint](https://render.com/docs/blueprint-spec) mantém `autoDeployTrigger: 'off'`; push e PR não executam deploy automático por essa configuração.

| Variável                                                               | Configuração manual e efeito                                                                                                                                                                                                                                 |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `DATABASE_URL`                                                         | Obrigatória. URL pooled do Neon com TLS, obtida para o destino confirmado.                                                                                                                                                                                   |
| `CORS_ORIGINS`                                                         | Origens HTTP(S) exatas separadas por vírgula, sem caminho nem barra final. Para a Vercel atual: `https://spawn-ideias.vercel.app`; adicione `http://localhost:3000` somente se o ambiente também deva permitir testes do Next.js local. Não aceita wildcard. |
| `JWT_SECRET`                                                           | Gerada pelo Blueprint; mantenha o valor estável e privado, com pelo menos 32 bytes. Rotação invalida tokens existentes.                                                                                                                                      |
| `RAWG_API_KEY`                                                         | Opcional para o restante da API; necessária para pesquisa/resolução real na RAWG. Ausência gera `503` nessas operações.                                                                                                                                      |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Configure as três para habilitar upload de avatar. Todas ausentes/vazias desabilitam upload (`503`); configuração parcial ou inválida impede iniciar. Consulta e remoção da referência continuam separadas do envio.                                         |
| `TRUST_PROXY_CIDRS`                                                    | Opcional. Lista de IPs/redes CIDR explicitamente confiáveis, após confirmar a topologia real do proxy. Vazia mantém confiança desabilitada. Não use confiança irrestrita ou redes que incluam clientes não confiáveis.                                       |

O Blueprint já define `NODE_VERSION=22.22.2`, `NODE_ENV=production`, `HOST=0.0.0.0` e `SKIP_INSTALL_DEPS=true`. Deixe o [Render fornecer `PORT`](https://render.com/docs/web-services) e mantenha a versão do Node alinhada à `.nvmrc`. Não envie `.env`, `TEST_DATABASE_URL` ou `DATABASE_URL_UNPOOLED` ao serviço.

O build usa `npm ci --include=dev && npm run prisma:generate && npm run build`; instala o compilador, gera Prisma Client 7 e compila o NestJS. A geração pode precisar de acesso a `binaries.prisma.sh`. O start usa `npm start` (`node dist/main.js`). **Esses comandos não aplicam migrations.** A instalação limpa, geração e build sem `.env` foram aprovados localmente.

## 3. Saúde, proxy e limites

O health check do Blueprint é `/api/v1/health/ready`: retorna `200` com `{"status":"ok","database":"up"}` após consulta ao PostgreSQL, ou `503` sanitizado por falha/timeout de quatro segundos. Probes concorrentes compartilham a consulta em andamento; a rota não usa cache nem rate limit. `/api/v1/health` continua sendo liveness, sem depender do banco. Essa separação atende à [verificação de dependências essenciais recomendada pelo Render](https://render.com/docs/health-checks). RAWG e Cloudinary opcionais não são consultados pelo health check.

O pool da API tem até cinco conexões, timeout de conexão de cinco segundos, timeout de consulta no cliente de dez segundos e expiração ociosa de trinta segundos. Não são enviados parâmetros de sessão no startup do PgBouncer. O servidor limita recebimento da requisição a trinta segundos, cabeçalhos a quinze e keep-alive a cinco; shutdown desconecta o Prisma.

Cadastro e login têm cota de dez tentativas por minuto por IP e instância. Hash/verificação Argon2 compartilham duas operações simultâneas por instância; excesso temporário retorna `503`. O restante usa a cota global existente de 120 requisições por minuto por cliente e rota, com limites específicos de upload.

O rate limit usa `req.ip`. Sem proxy confiável, pessoas atrás do mesmo proxy podem compartilhar cotas. Confirme os peers e as regras de encaminhamento antes de configurar `TRUST_PROXY_CIDRS`, conforme a [documentação do Express](https://expressjs.com/en/guide/behind-proxies/). Testes locais cobriram rejeição de IPs forjados e seleção do salto não confiável mais próximo; falta conferir a topologia publicada. Mesmo com proxy configurado, chamadas concentradas em um servidor Next.js podem compartilhar seu IP de saída; valide o fluxo efetivamente escolhido pelo front-end.

## 4. Validar a publicação autorizada

1. No domínio HTTPS atribuído, confira readiness `200`, liveness `200` e Swagger `404`. A primeira resposta do plano gratuito pode demorar após hibernação; não confunda o ensaio local com o teste do domínio publicado.
2. Execute o [roteiro funcional](integration-audit.md#roteiro-funcional-reutilizável) em modo de leitura. Confira preflight de PATCH/PUT com `Authorization` e `Content-Type` nas origens Next.js/Vercel autorizadas e ausência de permissão CORS para outra origem.
3. Em ambiente explicitamente autorizado para escrita, confirme a base exata antes do roteiro com cadastro/login/JWT, jogos, publicações, interações, follows e avatar. RAWG e upload Cloudinary real precisam das opções adicionais e das respectivas variáveis; uma verificação simulada ou pulada não comprova os provedores reais.
4. Confira cotas por cliente e encerramento do processo no ambiente publicado. Não exponha tokens, credenciais ou dados pessoais nos resultados.
5. Se houver regressão, interrompa a publicação e avalie uma versão anterior compatível com o schema. Reverter o serviço não desfaz migrations; avalie a recuperação do banco separadamente antes de escrever.

As adaptações exatas da Fernanda estão no [guia de auditoria e integração](integration-audit.md). Não houve alterações no repositório do front-end.
