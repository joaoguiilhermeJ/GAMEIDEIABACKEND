BEGIN;
CREATE TABLE developer_follows (
    follower_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
    developer_id UUID NOT NULL REFERENCES developer_profiles(user_id) ON DELETE CASCADE ON UPDATE CASCADE,
    created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (follower_id, developer_id),
    CONSTRAINT developer_follows_not_self CHECK (follower_id <> developer_id)
);
CREATE INDEX developer_follows_developer_id_created_at_follower_id_idx ON developer_follows(developer_id, created_at, follower_id);
CREATE INDEX developer_follows_follower_id_created_at_developer_id_idx ON developer_follows(follower_id, created_at, developer_id);
COMMIT;
