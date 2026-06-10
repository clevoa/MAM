-- MAM 10 - Schema SQL inicial
-- Banco independente: mam10_db

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Tabela de Usuários (mantida do Dropmidia, expandida com novos roles)
CREATE TABLE IF NOT EXISTS users (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    email       VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role        VARCHAR(20) NOT NULL DEFAULT 'REGULAR' CHECK (role IN ('ADMIN', 'MANAGER', 'REGULAR', 'EDITOR', 'UPLOADER', 'VIEWER')),
    is_active   BOOLEAN NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at  TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Tabela de Pastas (Adjacency List para hierarquia - legado Dropmidia)
CREATE TABLE IF NOT EXISTS folders (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name        VARCHAR(255) NOT NULL,
    parent_id   UUID REFERENCES folders(id) ON DELETE CASCADE,
    owner_id    UUID NOT NULL REFERENCES users(id),
    is_deleted  BOOLEAN NOT NULL DEFAULT FALSE,
    created_at  TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at  TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Tabela de Arquivos (legado Dropmidia)
CREATE TABLE IF NOT EXISTS files (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name            VARCHAR(500) NOT NULL,
    folder_id       UUID NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
    content_hash    VARCHAR(64),
    size_bytes      BIGINT NOT NULL DEFAULT 0,
    upload_status   VARCHAR(20) NOT NULL DEFAULT 'PENDING'
                        CHECK (upload_status IN ('PENDING', 'UPLOADING', 'COMPLETE', 'FAILED')),
    last_modified   TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    sync_timestamp  TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    created_at      TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Metadados de Arquivo (legado)
CREATE TABLE IF NOT EXISTS file_metadata (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    file_id     UUID NOT NULL REFERENCES files(id) ON DELETE CASCADE,
    mime_type   VARCHAR(100),
    is_deleted  BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_at  TIMESTAMP WITH TIME ZONE
);

-- Chunks de upload (legado)
CREATE TABLE IF NOT EXISTS upload_chunks (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    file_id     UUID NOT NULL REFERENCES files(id) ON DELETE CASCADE,
    chunk_index INTEGER NOT NULL,
    chunk_hash  VARCHAR(64),
    received_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(file_id, chunk_index)
);

-- Permissões ACL por Pasta (legado)
CREATE TABLE IF NOT EXISTS permissions (
    id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    folder_id    UUID NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
    access_level VARCHAR(20) NOT NULL CHECK (access_level IN ('READ', 'WRITE', 'ADMIN')),
    inherited    BOOLEAN NOT NULL DEFAULT FALSE,
    created_at   TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(user_id, folder_id)
);

-- Fila de Jobs de Sync (legado)
CREATE TABLE IF NOT EXISTS job_sync_queue (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    type        VARCHAR(20) NOT NULL CHECK (type IN ('UPLOAD', 'DOWNLOAD', 'DELETE')),
    status      VARCHAR(20) NOT NULL DEFAULT 'PENDING'
                    CHECK (status IN ('PENDING', 'IN_PROGRESS', 'DONE', 'FAILED')),
    file_id     UUID REFERENCES files(id) ON DELETE CASCADE,
    retries     INTEGER NOT NULL DEFAULT 0,
    error_msg   TEXT,
    created_at  TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at  TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- ============================
-- MAM 10 — Novas Tabelas
-- ============================

-- Assets (core MAM entity)
-- Nota: TypeORM synchronize cria automaticamente em dev,
-- mas mantemos o DDL aqui para documentação e deploy production.

-- Trilha de Auditoria (expandida)
CREATE TABLE IF NOT EXISTS audit_logs (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id         UUID REFERENCES users(id) ON DELETE SET NULL,
    action          VARCHAR(100) NOT NULL,
    entity_type     VARCHAR(100),
    entity_id       UUID,
    details_json    JSONB,
    created_at      TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Refresh Tokens (segurança)
CREATE TABLE IF NOT EXISTS refresh_tokens (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash  VARCHAR(255) UNIQUE NOT NULL,
    expires_at  TIMESTAMP WITH TIME ZONE NOT NULL,
    revoked     BOOLEAN NOT NULL DEFAULT FALSE,
    created_at  TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Índices de performance
CREATE INDEX IF NOT EXISTS idx_folders_parent_id ON folders(parent_id);
CREATE INDEX IF NOT EXISTS idx_folders_owner_id ON folders(owner_id);
CREATE INDEX IF NOT EXISTS idx_files_folder_id ON files(folder_id);
CREATE INDEX IF NOT EXISTS idx_files_content_hash ON files(content_hash);
CREATE INDEX IF NOT EXISTS idx_permissions_user_id ON permissions(user_id);
CREATE INDEX IF NOT EXISTS idx_permissions_folder_id ON permissions(folder_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_id ON audit_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs(action);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON audit_logs(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_upload_chunks_file_id ON upload_chunks(file_id);

-- Seed: Admin padrão (senha: Admin@123 - alterar em produção!)
INSERT INTO users (email, password_hash, role)
VALUES ('admin@mam10.local', '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMeSSmu4l7sPYm7Q8R0u4Q/IG6', 'ADMIN')
ON CONFLICT (email) DO NOTHING;
