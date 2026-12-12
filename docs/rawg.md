# Pesquisa de jogos na RAWG

Obtenha a chave no [portal da RAWG](https://rawg.io/apidocs), defina `RAWG_API_KEY` no ambiente do servidor e reinicie a API. Mantenha a chave fora do front-end, do Git e dos logs. Sem a chave, a API inicializa e a pesquisa válida retorna HTTP 503.

## Contrato HTTP

`GET /api/v1/games/search?q=minecraft` é público e aceita apenas um parâmetro `q`, obrigatório, de 1 a 100 caracteres após remover espaços nas extremidades. O servidor consulta `https://api.rawg.io/api/games` sem seguir redirecionamentos. A consulta não grava jogos, associa publicações ou armazena resultados em cache.

Exemplo ilustrativo de resposta HTTP 200 com um resultado.

```json
{
  "items": [
    {
      "externalId": "22511",
      "name": "Minecraft",
      "genre": "Adventure",
      "imageUrl": null,
      "source": "RAWG",
      "attributionUrl": "https://rawg.io/"
    }
  ],
  "pagination": { "page": 1, "pageSize": 10, "totalItems": 1, "totalPages": 1 }
}
```

`externalId` é o identificador da RAWG em texto. `genre` usa o primeiro gênero informado como aproximação do principal. `imageUrl` aceita imagens HTTPS de `media.rawg.io` sem credenciais e remove a consulta e o fragmento. Gênero e imagem podem ser nulos. A API oferece somente a primeira página. Os totais refletem a contagem do provedor. Sem resultados, `items` fica vazio e ambos os totais valem zero.

| HTTP | Motivo                                                                 |
| ---- | ---------------------------------------------------------------------- |
| 400  | Termo ausente, vazio, repetido, longo demais ou parâmetro extra.       |
| 429  | Limite local de 120 requisições por minuto por cliente e rota.         |
| 502  | Falha de comunicação, resposta inválida ou erro HTTP da RAWG como 401. |
| 503  | Chave ausente ou RAWG retornou 429 ou 5xx.                             |
| 504  | Tempo limite de cinco segundos atingido.                               |

Os erros seguem o formato `{"statusCode":502,"message":"Bad Gateway"}`. Erros de validação também incluem `details`. O limite de dez itens se aplica após a leitura integral do JSON, o que pode elevar o uso de memória se o provedor enviar uma resposta grande.

## Atribuição

Conforme os [termos da RAWG](https://rawg.io/apidocs), o front-end deve identificar a fonte e incluir um link ativo em **cada página** que exibir dados ou imagens da RAWG. Exiba, por exemplo, “Dados e imagens de [RAWG](https://rawg.io/)” usando `source` e `attributionUrl`. Use os dados apenas no projeto, sem redistribuição a terceiros. Confira a cota e as condições do plano antes da publicação.
