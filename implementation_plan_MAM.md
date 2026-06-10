# Dropmidia → MAM: Plano de Evolução

## FASE 0 — Auditoria Técnica Completa

### Stack Detectada

| Componente | Tecnologia | Versão | Detalhes |
|---|---|---|---|
| **Backend** | NestJS + TypeScript | NestJS 10, TS 5 | Módulos: auth, files, folders, users, permissions, groups, sync, watcher, node-sync |
| **ORM** | TypeORM | 0.3.x | Entities com decorators, `synchronize: true` em dev |
| **Banco de Dados** | PostgreSQL 16 | Alpine Docker | Container `dropmidia_postgres`, porta 5432 |
| **Cache/PubSub** | Redis 7 | Alpine Docker | Container `dropmidia_redis`, porta 6379 (presente, mas pouco utilizado atualmente) |
| **Frontend** | Next.js 16 + React 19 | Latest | App Router, TailwindCSS v4, Zustand v5, Radix UI |
| **Autenticação** | JWT + Refresh Tokens | Passport.js | Access 15min + Refresh 7d, bcrypt |
| **WebSocket** | Socket.io | 4.8.x | Real-time sync via `SyncGateway` |
| **Upload** | Chunked Upload Resumível | 5MB chunks | Init → Chunks → Finalize → Background assembly |
| **FFmpeg** | fluent-ffmpeg + @ffmpeg-installer | Já instalado | Usado para streaming on-the-fly de MKV → MP4 |
| **Storage** | Sistema de arquivos local | Windows FS | `STORAGE_ROOT=G:/dropmidia/.storage/blobs` |
| **Proxy Reverso** | Caddy 2 + Next.js rewrites | Docker | DuckDNS, HTTPS automático |
| **Process Manager** | PM2 | ecosystem.config.js | Backend + Frontend em produção |
| **Agent CLI** | Go 1.22+ | Standalone | Push/Pull sync via API REST |
| **Package Manager** | npm | `package-lock.json` | Tanto no backend quanto no frontend |
| **UI Components** | Radix UI + Lucide Icons | Latest | Dialog, DropdownMenu, Progress, Toast |
| **State Management** | Zustand | 5.x | AuthStore + UploadStore |

---

### Estrutura de Pastas Atual

```
G:\MAM\
├── backend/
│   ├── src/
│   │   ├── app.module.ts          ← Módulo raiz NestJS
│   │   ├── main.ts                ← Bootstrap (porta 3001, prefix api/v1)
│   │   ├── auth/                  ← Login, Register, Refresh, JWT guards
│   │   ├── files/                 ← Upload chunked, Stream, Download, Delete
│   │   ├── folders/               ← CRUD, hierarquia, ACL, ZIP download
│   │   ├── users/                 ← Gestão de usuários (ADMIN, REGULAR, UPLOADER)
│   │   ├── permissions/           ← ACL por pasta (READ, WRITE, ADMIN)
│   │   ├── groups/                ← Grupos de usuários com acesso compartilhado
│   │   ├── sync/                  ← WebSocket Gateway (Socket.io)
│   │   ├── watcher/               ← Chokidar filesystem watcher
│   │   └── node-sync/             ← Sincronização master/slave entre nós
│   ├── .env.example
│   ├── nest-cli.json
│   ├── package.json / package-lock.json
│   └── tsconfig.json
├── frontend/
│   ├── app/
│   │   ├── layout.tsx / page.tsx
│   │   ├── globals.css            ← Design system dark (Inter, glassmorphism)
│   │   ├── login/page.tsx
│   │   └── drive/
│   │       ├── page.tsx            ← 1305 linhas — UI principal monolítica
│   │       └── users/
│   ├── lib/
│   │   ├── api.ts                 ← Axios client + interceptors + refresh
│   │   ├── store.ts               ← Zustand (AuthStore + UploadStore)
│   │   └── uploader.ts            ← Upload chunked com retry + polling
│   ├── next.config.js
│   └── package.json / package-lock.json
├── agent/                         ← Go CLI para sync push/pull
├── scripts/
│   ├── init.sql                   ← Schema DDL completo
│   └── fix_admin_role.sql
├── docs/
│   ├── historico_instalacao_e_sincronizacao.md
│   ├── instalacao_do_zero.md
│   └── instalacao_ferramentas.md
├── docker-compose.yml             ← PostgreSQL + Redis + Caddy
├── Caddyfile                      ← Proxy reverso produção
├── ecosystem.config.js            ← PM2 produção
└── README.md
```

---

### Modelo de Dados Atual (init.sql + TypeORM Entities)

| Tabela | Descrição | Campos chave |
|---|---|---|
| `users` | Usuários com roles | id (UUID), email, password_hash, role (ADMIN/REGULAR/UPLOADER), is_active |
| `folders` | Hierarquia de pastas | id, name, parent_id, owner_id, is_deleted (soft delete) |
| `files` | Arquivos com status de upload | id, name, folder_id, content_hash (SHA-256), size_bytes, upload_status |
| `file_metadata` | Metadados de arquivo | file_id, mime_type, is_deleted, deleted_at |
| `upload_chunks` | Rastreamento de chunks | file_id, chunk_index, chunk_hash |
| `permissions` | ACL por pasta | user_id, folder_id, access_level (READ/WRITE/ADMIN), inherited |
| `audit_logs` | Trilha de auditoria | actor_id, action, target_object, target_id, metadata (JSONB) |
| `refresh_tokens` | Segurança JWT | user_id, token_hash, expires_at, revoked |
| `job_sync_queue` | Fila de sync | type, status, file_id, retries, error_msg |

---

### Upload Atual (Já Funcional)

O projeto **já possui upload chunked resumível completo**:

1. `POST /api/v1/files/upload/initialize` → Cria registro, detecta duplicatas via SHA-256
2. `POST /api/v1/files/upload/:uuid/chunk` → Recebe chunk com retry (3 tentativas no backend)
3. `POST /api/v1/files/upload/:uuid/finalize` → Dispara montagem em background (assíncrona)
4. `GET /api/v1/files/:uuid/upload/status` → Polling para retomada e acompanhamento

**Frontend**: Upload com retry exponencial (20 tentativas), deduplicação por hash para arquivos ≤150MB, polling de status pós-finalização.

---

### Autenticação Atual (Já Funcional)

- JWT com access token (15min) + refresh token rotacional (7d)
- Guards via Passport.js (`JwtAuthGuard`)
- Roles: `ADMIN`, `REGULAR`, `UPLOADER`
- ACL por pasta com herança (permissions + groups)
- Renovação automática no frontend via interceptor Axios

---

### FFmpeg Atual

- `fluent-ffmpeg` + `@ffmpeg-installer/ffmpeg` já instalados
- **Usado apenas para streaming on-the-fly** de MKV → MP4 no endpoint `/files/:uuid/stream`
- **NÃO** gera thumbnails, proxies ou extrai metadados técnicos atualmente

---

### Dependências Importantes Presentes mas Subutilizadas

| Dependência | Status | Oportunidade MAM |
|---|---|---|
| `ioredis` | Instalada, não usada em jobs | BullMQ para filas de processamento |
| `fluent-ffmpeg` | Apenas streaming MKV | Thumbnail, proxy, ffprobe metadata |
| `archiver` | Download ZIP de pastas | Já funcional |
| `chokidar` | Watcher de filesystem | Integração com processamento |
| `multer` | Upload de chunks | Funcional |
| `uuid` | Geração de UUIDs | Funcional |

---

### Riscos Identificados

> [!WARNING]
> **Riscos que requerem atenção durante a implementação:**

| # | Risco | Mitigação |
|---|---|---|
| 1 | **Frontend monolítico** — `drive/page.tsx` tem 1305 linhas | Extrair componentes gradualmente, sem refatorar tudo de uma vez |
| 2 | **TypeORM `synchronize: true` em dev** — pode alterar schema automaticamente | Criar migrations para novas entidades MAM; manter synchronize para dev |
| 3 | **Storage local (Windows FS)** — paths hardcoded em vários locais | Centralizar via `STORAGE_ROOT`; preparar abstração para S3/MinIO futuro |
| 4 | **Sem fila de jobs real** — processamento background é `async void` | Implementar BullMQ com Redis já disponível |
| 5 | **Sem testes existentes** — Jest configurado mas sem test files | Criar testes incrementalmente por módulo |
| 6 | **FFmpeg no Windows** — pode ter limitações de path/encoding | Testar com caminhos Windows reais; usar `@ffmpeg-installer` já presente |
| 7 | **Tabela `files` será base para `Asset`** — precisa evolução cuidadosa | Adicionar colunas via migration, não substituir tabela |
| 8 | **Entidade `file_metadata` existente** — pouco utilizada | Expandir para metadados MAM mantendo retrocompatibilidade |

---

## Open Questions

> [!IMPORTANT]
> **Decisões que impactam a implementação:**

1. **Tabela `files` → `Asset`**: Prefere renomear a tabela existente `files` para `assets` (via migration com `ALTER TABLE RENAME`) ou manter `files` como está e criar `assets` como nova tabela que referencia `files`? 
   - **Recomendação**: Renomear `files` → `assets` e evoluir, pois o conceito de Asset engloba o de File. Todas as referências de FK seriam atualizadas via migration.

2. **Roles MAM**: Atualmente existem `ADMIN`, `REGULAR`, `UPLOADER`. Deseja adicionar `MANAGER`, `EDITOR`, `VIEWER` como novos valores na coluna `role` da tabela `users`, ou criar uma tabela separada de roles?
   - **Recomendação**: Expandir o enum `UserRole` com os novos papéis. Manter `REGULAR` mapeado para `EDITOR` e `UPLOADER` mapeado para `EDITOR` (com restrições). Adicionar `MANAGER` e `VIEWER`.

3. **BullMQ vs Fila simples**: Redis já está disponível. Implementar BullMQ desde a fase 1, ou começar com processamento síncrono/async simples e migrar para BullMQ depois?
   - **Recomendação**: BullMQ desde a FASE 4 (processamento). Nas fases 1-3, usar processamento inline.

4. **FFmpeg**: FFmpeg já está instalado via `@ffmpeg-installer/ffmpeg`. Deseja manter esse pacote ou usar uma instalação global de FFmpeg/ffprobe no Windows?
   - **Recomendação**: Manter `@ffmpeg-installer/ffmpeg` para portabilidade e adicionar fallback para FFmpeg global via `FFMPEG_PATH` no `.env`.

---

## Proposed Changes

### FASE 1 — Core MAM (Modelo de Dados)

Criar novas entidades TypeORM e migrações para evoluir o schema existente.

> [!NOTE]
> **Estratégia**: Não renomear a tabela `files` nesta fase. Criar novas tabelas MAM que coexistem com o schema atual. Na FASE 2, os endpoints MAM usarão as novas tabelas enquanto os endpoints legados continuam funcionando.

---

#### [NEW] [asset.entity.ts](file:///g:/MAM/backend/src/modules/assets/entities/asset.entity.ts)

Nova entidade `Asset` com todos os campos especificados:
- `id`, `uuid`, `title`, `description`, `original_filename`
- `asset_type` (video, audio, image, document, other)
- `status` (uploaded, processing, ready, review, approved, rejected, archived)
- `storage_path`, `file_size`, `mime_type`, `checksum_sha256`
- Metadados técnicos: `duration`, `width`, `height`, `frame_rate`, `codec_video`, `codec_audio`, `bitrate`
- `created_by` (FK → users), `created_at`, `updated_at`, `deleted_at` (soft delete)
- Relações: `OneToMany` → AssetFile, AssetMetadata, AssetTag, AssetCollection

#### [NEW] [asset-file.entity.ts](file:///g:/MAM/backend/src/modules/assets/entities/asset-file.entity.ts)

Entidade `AssetFile`:
- `id`, `asset_id` (FK), `file_role` (original, proxy, thumbnail, waveform, subtitle, metadata, attachment)
- `filename`, `path`, `size`, `mime_type`, `checksum_sha256`, `created_at`

#### [NEW] [asset-metadata.entity.ts](file:///g:/MAM/backend/src/modules/assets/entities/asset-metadata.entity.ts)

Entidade `AssetMetadata`:
- `id`, `asset_id` (FK), `key`, `value`, `type` (text, number, date, boolean, json), `created_at`

#### [NEW] [tag.entity.ts](file:///g:/MAM/backend/src/modules/tags/entities/tag.entity.ts)

Entidade `Tag`:
- `id`, `name`, `slug`, `color`

#### [NEW] [asset-tag.entity.ts](file:///g:/MAM/backend/src/modules/tags/entities/asset-tag.entity.ts)

Tabela de junção `AssetTag`:
- `asset_id`, `tag_id` — chave composta

#### [NEW] [collection.entity.ts](file:///g:/MAM/backend/src/modules/collections/entities/collection.entity.ts)

Entidade `Collection`:
- `id`, `name`, `parent_id` (auto-referência), `description`, `created_by`, `created_at`

#### [NEW] [asset-collection.entity.ts](file:///g:/MAM/backend/src/modules/collections/entities/asset-collection.entity.ts)

Tabela de junção `AssetCollection`:
- `asset_id`, `collection_id` — chave composta

#### [MODIFY] [app.module.ts](file:///g:/MAM/backend/src/app.module.ts)

- Importar novos módulos: `AssetsModule`, `TagsModule`, `CollectionsModule`, `AuditModule`, `MediaProcessingModule`
- Manter todos os módulos existentes intactos

#### [NEW] [assets.module.ts](file:///g:/MAM/backend/src/modules/assets/assets.module.ts)
#### [NEW] [tags.module.ts](file:///g:/MAM/backend/src/modules/tags/tags.module.ts)
#### [NEW] [collections.module.ts](file:///g:/MAM/backend/src/modules/collections/collections.module.ts)
#### [NEW] [audit.module.ts](file:///g:/MAM/backend/src/modules/audit/audit.module.ts)

Novos módulos NestJS seguindo o padrão existente (controller + service + module).

#### [NEW] [audit-log.entity.ts](file:///g:/MAM/backend/src/modules/audit/entities/audit-log.entity.ts)

Melhoria da tabela `audit_logs` existente — nova entity TypeORM que mapeia a tabela existente, adicionando tipagem forte e novos campos se necessário.

---

### FASE 2 — API MAM

Implementar endpoints REST para o sistema MAM.

#### [NEW] [assets.controller.ts](file:///g:/MAM/backend/src/modules/assets/assets.controller.ts)

Endpoints:
- `POST /api/v1/assets` — Criar asset manualmente
- `GET /api/v1/assets` — Listar com paginação, filtros, busca
- `GET /api/v1/assets/:id` — Detalhar asset
- `PATCH /api/v1/assets/:id` — Atualizar metadados
- `DELETE /api/v1/assets/:id` — Soft delete
- `POST /api/v1/assets/:id/tags` — Adicionar tags
- `DELETE /api/v1/assets/:id/tags/:tagId` — Remover tags
- `POST /api/v1/assets/:id/collections` — Adicionar a coleção
- `PATCH /api/v1/assets/:id/status` — Mudar status de workflow

#### [NEW] [assets.service.ts](file:///g:/MAM/backend/src/modules/assets/assets.service.ts)

Lógica de negócios para assets, incluindo:
- Criação automática de Asset no finalize do upload
- Busca com paginação e filtros (ILIKE para MVP)
- Soft delete com auditoria
- Validação de status transitions

#### [NEW] [tags.controller.ts](file:///g:/MAM/backend/src/modules/tags/tags.controller.ts)
#### [NEW] [tags.service.ts](file:///g:/MAM/backend/src/modules/tags/tags.service.ts)

CRUD de tags + associação com assets.

#### [NEW] [collections.controller.ts](file:///g:/MAM/backend/src/modules/collections/collections.controller.ts)
#### [NEW] [collections.service.ts](file:///g:/MAM/backend/src/modules/collections/collections.service.ts)

CRUD de coleções/pastas MAM + associação com assets.

#### [NEW] [audit.service.ts](file:///g:/MAM/backend/src/modules/audit/audit.service.ts)

Serviço de auditoria centralizado que registra ações no `audit_logs`.

#### [MODIFY] [files.service.ts](file:///g:/MAM/backend/src/files/files.service.ts)

- No `assembleChunksInBackground`, após `COMPLETE`, chamar `AssetsService.createFromUpload()` para criar o Asset automaticamente
- **Não remover nenhuma funcionalidade existente**

#### [NEW] DTOs e Validation

Criar DTOs com `class-validator` para todos os endpoints MAM:
- `CreateAssetDto`, `UpdateAssetDto`, `ListAssetsQueryDto`
- `CreateTagDto`, `AddTagsDto`
- `CreateCollectionDto`
- `UpdateStatusDto`

---

### FASE 3 — Frontend MAM

Criar novas páginas e componentes mantendo o design system existente (dark theme, Inter font, glassmorphism).

> [!IMPORTANT]
> **O frontend atual está em TailwindCSS v4. Todas as novas telas devem usar o mesmo design system e variáveis CSS definidas em `globals.css`.**

#### [NEW] Páginas novas no App Router (`frontend/app/`)

| Rota | Arquivo | Descrição |
|---|---|---|
| `/dashboard` | `app/dashboard/page.tsx` | Dashboard com estatísticas MAM |
| `/media` | `app/media/page.tsx` | Biblioteca de mídia (grid/lista) |
| `/media/[id]` | `app/media/[id]/page.tsx` | Detalhe do asset |
| `/upload` | `app/upload/page.tsx` | Tela de upload dedicada |
| `/tags` | `app/tags/page.tsx` | Gestão de tags |
| `/collections` | `app/collections/page.tsx` | Gestão de coleções |
| `/admin` | `app/admin/page.tsx` | Painel administrativo |

#### [NEW] Componentes reutilizáveis (`frontend/app/components/`)

- `AssetCard.tsx` — Card de asset para grid (thumbnail, título, tipo, duração, status)
- `AssetTable.tsx` — Tabela de assets para visão lista
- `AssetDetail.tsx` — Painel de detalhes do asset
- `VideoPlayer.tsx` — Player de vídeo/proxy com controles
- `UploadZone.tsx` — Área de drop + seleção de arquivos
- `TagBadge.tsx` — Badge colorida de tag
- `StatusBadge.tsx` — Badge de status do workflow (cores por status)
- `SearchBar.tsx` — Busca com filtros
- `Sidebar.tsx` — Navegação lateral MAM
- `DashboardStats.tsx` — Cards de estatísticas
- `Pagination.tsx` — Componente de paginação

#### [NEW] API client MAM (`frontend/lib/mam-api.ts`)

Novo módulo de API com funções para:
- `assetsApi` — CRUD de assets
- `tagsApi` — CRUD de tags
- `collectionsApi` — CRUD de coleções
- `dashboardApi` — Estatísticas

#### [NEW] Stores Zustand (`frontend/lib/mam-store.ts`)

- `useAssetsStore` — Estado de assets, filtros, paginação
- `useDashboardStore` — Estatísticas do dashboard

#### [MODIFY] [layout.tsx](file:///g:/MAM/frontend/app/layout.tsx)

- Adicionar navegação global entre módulos (Drive legado, Biblioteca MAM, Dashboard, Admin)
- **Manter rota `/drive` funcionando como está**

---

### FASE 4 — Processamento Técnico (FFmpeg)

#### [NEW] [media-processing.module.ts](file:///g:/MAM/backend/src/modules/media-processing/media-processing.module.ts)
#### [NEW] [media-processing.service.ts](file:///g:/MAM/backend/src/modules/media-processing/media-processing.service.ts)

Serviço que:
1. Extrai metadados técnicos com `ffprobe` (duração, resolução, codecs, bitrate, frame rate)
2. Gera thumbnail JPG (frame no 10% do vídeo)
3. Gera proxy MP4 leve (720p, CRF 28, ultrafast)
4. Gera waveform PNG para áudio (opcional)
5. Atualiza Asset com metadados técnicos
6. Registra arquivos derivados como `AssetFile`
7. Atualiza status: `uploaded` → `processing` → `ready`

#### [NEW] [media-processing.processor.ts](file:///g:/MAM/backend/src/modules/media-processing/media-processing.processor.ts)

BullMQ processor que:
- Consome jobs da fila `media-processing`
- Executa ffprobe + ffmpeg
- Trata erros e atualiza status para `failed` se necessário
- Emite eventos WebSocket para atualizar frontend

#### [NEW] [bull.module.ts](file:///g:/MAM/backend/src/modules/media-processing/bull.module.ts)

Configuração do BullMQ usando o Redis já disponível no Docker Compose.

#### [MODIFY] [.env.example](file:///g:/MAM/backend/.env.example)

Adicionar:
```env
# FFmpeg
FFMPEG_PATH=          # opcional, usa @ffmpeg-installer se vazio
FFPROBE_PATH=         # opcional

# Media Processing
PROXY_MAX_HEIGHT=720
PROXY_CRF=28
THUMBNAIL_TIME_PERCENT=10
MAX_CONCURRENT_JOBS=2

# MAM
MAM_STORAGE_ROOT=G:/dropmidia/.storage/mam
```

---

### FASE 5 — Workflow e Permissões

#### [MODIFY] [user.entity.ts](file:///g:/MAM/backend/src/users/user.entity.ts)

Expandir `UserRole` enum:
```typescript
export enum UserRole {
  ADMIN = 'ADMIN',
  MANAGER = 'MANAGER',
  REGULAR = 'REGULAR',   // mantido para retrocompatibilidade
  EDITOR = 'EDITOR',
  UPLOADER = 'UPLOADER', // mantido
  VIEWER = 'VIEWER',
}
```

#### [NEW] [role.guard.ts](file:///g:/MAM/backend/src/auth/guards/role.guard.ts)

Guard parametrizado por roles. Exemplos de uso:
- `@Roles('ADMIN', 'MANAGER')` — Endpoints de gestão
- `@Roles('ADMIN', 'MANAGER', 'EDITOR')` — Endpoints de edição
- Todos autenticados — Endpoints de visualização (exceto VIEWER com restrições de download)

#### Workflow de Status

Transições válidas para assets:
```
uploaded → processing → ready → review → approved / rejected → archived
                    ↘ (falha) → uploaded (retry)
```

Cada mudança de status registrada no `audit_logs` com timestamp, usuário e detalhes.

---

### FASE 6 — Documentação e Testes

#### [NEW] [MAM_ARCHITECTURE.md](file:///g:/MAM/docs/MAM_ARCHITECTURE.md)

Visão geral da arquitetura, módulos, fluxos, modelo de dados, endpoints, storage, segurança, roadmap.

#### [NEW] [API_MAM.md](file:///g:/MAM/docs/API_MAM.md)

Documentação de endpoints com payloads, respostas e erros.

#### [NEW] [ROADMAP_MAM.md](file:///g:/MAM/docs/ROADMAP_MAM.md)

Roadmap em 7 fases conforme especificado.

#### [MODIFY] [README.md](file:///g:/MAM/README.md)

Atualizar com:
- Descrição como Dropmidia MAM
- Novos comandos de desenvolvimento
- Variáveis de ambiente MAM
- Dependências externas (FFmpeg)

#### [MODIFY] [.env.example](file:///g:/MAM/backend/.env.example)

Atualizar com todas as variáveis MAM.

#### [NEW] Testes (`backend/src/modules/*/tests/`)

Testes com Jest para:
- Criação de asset
- Listagem com filtros e paginação
- Upload → Asset automático
- Atualização de metadados
- Tags (CRUD + associação)
- Workflow status transitions
- Permissões por role

#### Comandos de verificação por fase

```bash
# Após cada fase:
cd backend && npm run build     # Compilação TypeScript
cd backend && npm run lint      # Linting
cd backend && npm test          # Testes Jest
cd frontend && npm run build    # Build Next.js
cd frontend && npm run lint     # Linting ESLint
```

---

## Organização Final de Módulos

### Backend (novos módulos em `src/modules/`)

```
backend/src/
├── modules/
│   ├── assets/
│   │   ├── entities/
│   │   │   ├── asset.entity.ts
│   │   │   ├── asset-file.entity.ts
│   │   │   └── asset-metadata.entity.ts
│   │   ├── dto/
│   │   ├── assets.controller.ts
│   │   ├── assets.service.ts
│   │   └── assets.module.ts
│   ├── tags/
│   │   ├── entities/
│   │   │   ├── tag.entity.ts
│   │   │   └── asset-tag.entity.ts
│   │   ├── dto/
│   │   ├── tags.controller.ts
│   │   ├── tags.service.ts
│   │   └── tags.module.ts
│   ├── collections/
│   │   ├── entities/
│   │   │   ├── collection.entity.ts
│   │   │   └── asset-collection.entity.ts
│   │   ├── dto/
│   │   ├── collections.controller.ts
│   │   ├── collections.service.ts
│   │   └── collections.module.ts
│   ├── media-processing/
│   │   ├── media-processing.module.ts
│   │   ├── media-processing.service.ts
│   │   └── media-processing.processor.ts
│   └── audit/
│       ├── entities/
│       │   └── audit-log.entity.ts
│       ├── audit.service.ts
│       └── audit.module.ts
├── auth/           ← mantido como está
├── files/          ← mantido, com pequena integração MAM
├── folders/        ← mantido como está
├── users/          ← mantido, com roles expandidas
├── permissions/    ← mantido como está
├── groups/         ← mantido como está
├── sync/           ← mantido como está
├── watcher/        ← mantido como está
└── node-sync/      ← mantido como está
```

### Frontend (novas páginas em `app/`)

```
frontend/
├── app/
│   ├── dashboard/page.tsx         ← NOVO
│   ├── media/
│   │   ├── page.tsx               ← NOVO (Biblioteca)
│   │   └── [id]/page.tsx          ← NOVO (Detalhe)
│   ├── upload/page.tsx            ← NOVO
│   ├── tags/page.tsx              ← NOVO
│   ├── collections/page.tsx       ← NOVO
│   ├── admin/page.tsx             ← NOVO
│   ├── components/                ← NOVO
│   │   ├── AssetCard.tsx
│   │   ├── VideoPlayer.tsx
│   │   ├── StatusBadge.tsx
│   │   ├── TagBadge.tsx
│   │   ├── SearchBar.tsx
│   │   ├── Sidebar.tsx
│   │   ├── Pagination.tsx
│   │   └── ...
│   ├── drive/page.tsx             ← MANTIDO (legado funcional)
│   ├── login/page.tsx             ← MANTIDO
│   ├── layout.tsx                 ← MODIFICADO (nav global)
│   └── globals.css                ← MANTIDO
├── lib/
│   ├── api.ts                     ← MANTIDO
│   ├── store.ts                   ← MANTIDO
│   ├── uploader.ts                ← MANTIDO
│   ├── mam-api.ts                 ← NOVO
│   └── mam-store.ts               ← NOVO
└── types/
    └── mam.ts                     ← NOVO (tipos compartilhados)
```

---

## Verification Plan

### Automated Tests

```bash
# Backend
cd g:\MAM\backend
npm install
npm run build
npm run lint
npm test

# Frontend
cd g:\MAM\frontend
npm install
npm run build
npm run lint
```

### Manual Verification

Para cada fase, verificar os critérios de aceite do MVP:

1. ✅ Usuário consegue subir um vídeo → Asset é criado
2. ✅ Vídeo aparece na biblioteca de mídia
3. ✅ Metadados básicos são exibidos
4. ✅ Thumbnail é gerada (ou placeholder)
5. ✅ Título, descrição e tags editáveis
6. ✅ Busca funcional
7. ✅ Tela de detalhe do asset
8. ✅ Status do asset visível
9. ✅ Documentação explica como rodar o projeto

### Smoke Test End-to-End

1. Iniciar Docker (PostgreSQL + Redis)
2. Iniciar backend (`npm run start:dev`)
3. Iniciar frontend (`npm run dev`)
4. Login como admin
5. Fazer upload de um vídeo via `/upload`
6. Verificar asset na `/media`
7. Abrir detalhe do asset
8. Editar título e tags
9. Verificar dashboard com estatísticas
10. Verificar `/drive` legado continua funcionando
