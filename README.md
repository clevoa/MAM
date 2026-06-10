# 🎬 MAM 10 — Media Asset Management

Sistema de **Media Asset Management (MAM)** para gestão profissional de arquivos de mídia — vídeos, imagens, áudio e documentos — com foco em upload, organização, metadados, busca, preview e workflows.

## Stack

| Componente | Tecnologia |
|---|---|
| **Backend** | NestJS (Node.js) + TypeORM |
| **Frontend** | Next.js 16 (React) |
| **Banco de Dados** | PostgreSQL 16 |
| **Cache / Queue** | Redis 7 |
| **Reverse Proxy** | Caddy 2 |
| **Processamento** | FFmpeg + BullMQ *(planejado)* |

## Requisitos

- **Node.js** >= 18
- **Docker Desktop** (para PostgreSQL, Redis, Caddy)
- **FFmpeg** *(para FASE 4 — processamento de mídia)*

## Setup Rápido

```bash
# 1. Subir infraestrutura
docker compose up -d

# 2. Backend
cd backend
cp .env.example .env
npm install
npm run start:dev

# 3. Frontend
cd frontend
npm install
npm run dev
```

Acesse **http://localhost:3000** e faça login.

### Credenciais padrão

| Campo | Valor |
|---|---|
| E-mail | `admin@mam10.local` |
| Senha | `Admin@123` |

## Funcionalidades

- ✅ Upload de arquivos com chunking e resumo
- ✅ Biblioteca de mídia com grid/lista
- ✅ Sistema de tags com cores
- ✅ Coleções hierárquicas
- ✅ Dashboard com estatísticas
- ✅ Workflow de status (uploaded → processing → ready → review → approved)
- ✅ Busca por título, descrição, filename
- ✅ Auditoria de ações
- ✅ Drive (funcionalidade legada preservada)
- 🔜 Processamento com FFmpeg (proxy, thumbnail, extração de metadados)
- 🔜 Preview inline de vídeo/áudio
- 🔜 Controle de permissões (RBAC)

## Estrutura

```
MAM/
├── backend/          # NestJS API (porta 3001)
│   └── src/
│       └── modules/  # Assets, Tags, Collections, Audit
├── frontend/         # Next.js UI (porta 3000)
│   └── app/          # Dashboard, Media, Upload, Tags, Collections, Drive
├── scripts/          # SQL scripts
├── docker-compose.yml
└── Caddyfile
```

## License

Proprietary — © MAM 10 Team
