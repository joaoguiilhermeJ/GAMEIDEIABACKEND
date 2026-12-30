ALTER TABLE users
    ADD COLUMN avatar_url TEXT,
    ADD COLUMN avatar_public_id TEXT,
    ADD CONSTRAINT users_avatar_reference_check CHECK (avatar_public_id IS NULL OR avatar_url IS NOT NULL);
