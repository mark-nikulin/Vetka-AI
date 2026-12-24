CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    salt BLOB NOT NULL,
    verifier BLOB NOT NULL,
    workspaceVersion INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS sessions (
    tokenHash BLOB PRIMARY KEY,
    userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expiresAt INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expiresAt);

CREATE TABLE IF NOT EXISTS chats (
    id TEXT PRIMARY KEY,
    userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    createdAt TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS chats_user ON chats(userId);

CREATE TABLE IF NOT EXISTS branches (
    id TEXT PRIMARY KEY,
    chatId TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
    parentBranchId TEXT REFERENCES branches(id) ON DELETE CASCADE,
    forkMessageId TEXT REFERENCES messages(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    CHECK ((parentBranchId IS NULL) = (forkMessageId IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS branches_root ON branches(chatId) WHERE parentBranchId IS NULL;
CREATE INDEX IF NOT EXISTS branches_chat ON branches(chatId);
CREATE INDEX IF NOT EXISTS branches_parent ON branches(parentBranchId);
CREATE INDEX IF NOT EXISTS branches_fork ON branches(forkMessageId);

CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    branchId TEXT NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
    content TEXT NOT NULL,
    createdAt TEXT NOT NULL,
    model TEXT NOT NULL,
    requestContext TEXT,
    originId TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS messages_branch_time ON messages(branchId, createdAt);
CREATE UNIQUE INDEX IF NOT EXISTS messages_branch_origin ON messages(branchId, originId);

CREATE TABLE IF NOT EXISTS attachments (
    messageId TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
    id INTEGER NOT NULL,
    name TEXT NOT NULL,
    type TEXT NOT NULL,
    data BLOB NOT NULL,
    PRIMARY KEY (messageId, id)
);

CREATE TABLE IF NOT EXISTS transfers (
    id TEXT PRIMARY KEY,
    sourceMessageId TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
    resultMessageId TEXT NOT NULL UNIQUE REFERENCES messages(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS transfers_source ON transfers(sourceMessageId);

CREATE TABLE IF NOT EXISTS providers (
    id TEXT PRIMARY KEY,
    userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    endpoint TEXT NOT NULL,
    secret BLOB NOT NULL,
    UNIQUE(userId, endpoint)
);
