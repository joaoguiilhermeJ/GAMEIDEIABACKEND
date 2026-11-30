BEGIN;

CREATE TYPE "UserRole" AS ENUM ('PLAYER', 'DEVELOPER');
CREATE TYPE "PostCategory" AS ENUM ('IDEA', 'UPDATE', 'COMPLAINT');

CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role "UserRole" NOT NULL,
    created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX users_email_key ON users(email);

CREATE TABLE developer_profiles (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
    bio TEXT,
    avatar_url TEXT,
    website_url TEXT
);

CREATE TABLE games (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    genre TEXT NOT NULL,
    description TEXT,
    image_url TEXT,
    link_url TEXT,
    developer_id UUID REFERENCES developer_profiles(user_id) ON DELETE SET NULL ON UPDATE CASCADE,
    external_source TEXT,
    external_id TEXT,
    CONSTRAINT games_external_pair_check CHECK (
        (external_source IS NULL AND external_id IS NULL)
        OR (external_source IS NOT NULL AND external_id IS NOT NULL
            AND external_source ~ '[^[:space:]]' AND external_id ~ '[^[:space:]]')
    )
);
CREATE UNIQUE INDEX games_external_source_external_id_key ON games(external_source, external_id);
CREATE INDEX games_developer_id_idx ON games(developer_id);

CREATE TABLE posts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    author_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
    game_id UUID REFERENCES games(id) ON DELETE RESTRICT ON UPDATE CASCADE,
    category "PostCategory" NOT NULL,
    genre TEXT,
    title TEXT NOT NULL CHECK (title ~ '[^[:space:]]'),
    content TEXT NOT NULL CHECK (content ~ '[^[:space:]]'),
    created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT posts_category_game_genre_check CHECK (
        (game_id IS NOT NULL AND genre IS NULL)
        OR (category = 'IDEA' AND game_id IS NULL AND genre IS NOT NULL
            AND genre ~ '[^[:space:]]')
    )
);
CREATE INDEX posts_author_id_idx ON posts(author_id);
CREATE INDEX posts_game_id_idx ON posts(game_id);
CREATE INDEX posts_category_created_at_idx ON posts(category, created_at);
CREATE INDEX posts_created_at_idx ON posts(created_at);

CREATE TABLE comments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    author_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
    post_id UUID NOT NULL REFERENCES posts(id) ON DELETE CASCADE ON UPDATE CASCADE,
    content TEXT NOT NULL,
    created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX comments_author_id_idx ON comments(author_id);
CREATE INDEX comments_post_id_idx ON comments(post_id);

CREATE TABLE post_likes (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
    post_id UUID NOT NULL REFERENCES posts(id) ON DELETE CASCADE ON UPDATE CASCADE,
    created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, post_id)
);
CREATE INDEX post_likes_post_id_idx ON post_likes(post_id);

CREATE TABLE comment_likes (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
    comment_id UUID NOT NULL REFERENCES comments(id) ON DELETE CASCADE ON UPDATE CASCADE,
    created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, comment_id)
);
CREATE INDEX comment_likes_comment_id_idx ON comment_likes(comment_id);

COMMIT;
