### Saúde

- `GET /api/v1/health` — liveness
- `GET /api/v1/health/ready` — readiness PostgreSQL

### Autenticação

- `POST /api/v1/auth/register`
- `POST /api/v1/auth/login`
- `GET /api/v1/auth/me`

### Desenvolvedores

- `GET /api/v1/developers` — público, paginado
- `GET /api/v1/developers/:id` — perfil público

- `POST /api/v1/developers/profile`
- `GET /api/v1/developers/me`
- `PATCH /api/v1/developers/me`
- `GET /api/v1/developers/me/following`
- `GET /api/v1/developers/:id/followers`
- `PUT /api/v1/developers/:id/follow`
- `DELETE /api/v1/developers/:id/follow`

### Jogos

- `GET /api/v1/games/search`
- `GET /api/v1/games` — aceita filtro público `developerId`
- `GET /api/v1/games/mine`
- `GET /api/v1/games/:id`
- `POST /api/v1/games`
- `PATCH /api/v1/games/:id`
- `DELETE /api/v1/games/:id`

### Publicações

- `GET /api/v1/posts`
- `GET /api/v1/posts/mine`
- `GET /api/v1/posts/:id`
- `POST /api/v1/posts`
- `PATCH /api/v1/posts/:id`
- `DELETE /api/v1/posts/:id`

### Interações

- `GET /api/v1/posts/:id/comments`
- `POST /api/v1/posts/:id/comments`
- `GET /api/v1/posts/:id/like`
- `GET /api/v1/comments/:id/like`
- `PUT /api/v1/posts/:id/like`
- `DELETE /api/v1/posts/:id/like`
- `PUT /api/v1/comments/:id/like`
- `DELETE /api/v1/comments/:id/like`

### Avatares

- `GET /api/v1/users/me/avatar`
- `PUT /api/v1/users/me/avatar`
- `DELETE /api/v1/users/me/avatar`
