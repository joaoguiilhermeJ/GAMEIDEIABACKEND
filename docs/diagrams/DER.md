# DER do back-end Spaw Ideias

Referência derivada de [`schema.prisma`](../../prisma/schema.prisma) e do [SQL da migration inicial](../../prisma/migrations/20261130000000_init/migration.sql). As cardinalidades abaixo representam as relações persistidas. O [guia de banco](../database.md) detalha as restrições SQL e as regras de exclusão.

```mermaid
erDiagram
    users ||--o| developer_profiles : possui
    developer_profiles o|--o{ games : cadastra
    users ||--o{ posts : publica
    games o|--o{ posts : contextualiza
    users ||--o{ comments : escreve
    posts ||--o{ comments : recebe
    users ||--o{ post_likes : registra
    posts ||--o{ post_likes : recebe
    users ||--o{ comment_likes : registra
    comments ||--o{ comment_likes : recebe

    users {
        uuid id PK
        string name
        string email UK
        string password_hash
        UserRole role
        timestamptz created_at
    }
    developer_profiles {
        uuid user_id PK, FK
        string bio
        string avatar_url "opcional"
        string website_url
    }
    games {
        uuid id PK
        string name
        string genre
        string description
        string image_url "opcional"
        string link_url
        uuid developer_id FK
        string external_source
        string external_id
    }
    posts {
        uuid id PK
        uuid author_id FK
        uuid game_id FK
        PostCategory category
        string genre
        string title
        string content
        timestamptz created_at
    }
    comments {
        uuid id PK
        uuid author_id FK
        uuid post_id FK
        string content
        timestamptz created_at
    }
    post_likes {
        uuid user_id PK, FK
        uuid post_id PK, FK
        timestamptz created_at
    }
    comment_likes {
        uuid user_id PK, FK
        uuid comment_id PK, FK
        timestamptz created_at
    }
```

## Extensão prevista para Cloudinary

```mermaid
flowchart LR
    Profile["developer_profiles<br/>avatar_url existente<br/>avatar_public_id opcional previsto"]
    Game["games<br/>image_url existente<br/>image_public_id opcional previsto"]
    Cloudinary["Cloudinary<br/>ativos de avatar e capa"]
    Profile -->|referência ao avatar gerenciado| Cloudinary
    Game -->|referência à capa gerenciada| Cloudinary
```

O Cloudinary é um serviço externo ao DER físico. Os campos de URL já existem. O identificador opcional de cada ativo gerenciado será persistido junto à URL quando as rotas forem implementadas. Consulte o [ADR 003](../architecture/decisions/003-cloudinary.md) e o [fluxo de substituição](../storage.md#persistência-e-substituição-planejadas).
