# Arquitetura DropMidia (Self-Hosted Sync Platform)

Esta documentação propõe a arquitetura, desenho técnico e plano de implementação para uma plataforma privada de sincronização de arquivos semelhante ao Dropbox, focada na estabilidade e transporte de arquivos grandes (vídeos).

## ETAPA 1 — LEVANTAMENTO E PREMISSAS

### Requisitos Refinados
*   **Armazenamento de Mídia:** Foco em arquivos de vídeo robustos; requer upload resumível, envio em sub-partes (chunks) e hashing eficiente para não estourar a memória.
*   **Ambiente Self-Hosted:** Servidor principal rodando Windows 10 Pro em IP estático (191.248.196.8). Isso afeta a escolha do container manager e do file system watcher.
*   **Rede e Falhas:** Tolerância a quedas de internet e conectividade. O cliente não pode perder progresso de um upload de um arquivo de 10GB se a internet cair em 90%.

### Suposições e Decisões Iniciais
*   **Armazenamento:** O armazenamento real dos arquivos no servidor não utilizará banco de dados. Os metadados ficam no BD, e o payload físico no File System (NTFS no servidor Windows).
*   **Identificação Única:** O caminho absoluto num File System não é um bom ID para controle eficiente quando os nomes mudam. Identificaremos arquivos e pastas no banco por UUIDv4, mapeando a árvore de forma relacional.
*   **Deduplicação Básica:** Arquivos terão hashes calculados no cliente (ex: SHA-256). Se um cliente envia um hash já existente no servidor e ele tem permissão, a transferência do payload físico é ignorada.

### Riscos Técnicos Destacados
1.  **Conflito de Sincronização (Split-Brain):** Dois clientes editando o mesmo arquivo offline e ficando online ao mesmo tempo.
2.  **Sobrecarga de I/O e CPU no Windows 10:** Processamento de hashes concorrentes em arquivos super pesados.
3.  **Limite de Conexões Concorrentes TCP:** Windows 10 não-Server possui limites de TCP streams, o que pode engarrafar muitos agentes sincronizando centenas de arquivos simultaneamente se não usarmos Pooling/HTTP2.

---

## ETAPA 2 — ARQUITETURA PROPOSTA

A melhor abordagem é **HÍBRIDA** (Painel Web + Desktop Sync Agent).
Um sistema web-only não consegue processar operações em "background" local, monitoramento de SO em tempo real ou retomada 100% automática caso o navegador seja fechado.

### Fluxo de Dados e Componentes

1.  **Desktop Agent** monitora pastas via eventos nativos do SO. Detecta um `FileCreate` de 2GB.
2.  **Agent** bloqueia o arquivo exclusivamento para leitura, corta logicamente em partes de 10MB, gera um hash SHA-256 geral e das partes.
3.  **Agent** consulta API: "Já existe esse Hash?".
4.  **Backend API** responde: "Não, inicie o Chunked Upload".
5.  **Agent** envia chunks gradualmente.
6.  **Backend** valida os chunks, junta no FileSystem (ou mantém como blobs). Notifica via Publisher (Redis).
7.  **WebSockets** recebem o sinal do Redis e avisam os demais **Agents** online conectados àquela pasta para iniciarem o Download.

### Topologia Textual

```text
[ Clients ]
  ├── Web Browser (React SPA) --> [ HTTPS / WebSocket ]
  └── Desktop Agent (Rust/Tauri) -> [ HTTPS / WebSocket ]
            │
            ▼
[ Gateway / Reverse Proxy ] --> (Nginx ou Traefik no Windows) 
            │
            ▼
[ Backend Core (Node.js/NestJS ou API Go) ] <--- Eventos ---> [ Redis (Fila & Pub/Sub) ]
            │                                                      │
            ├── SQL Queries                                        └── [ Workers de Background ]
            │
            ▼
[ PostgreSQL DB ] (Metadados, Usuários, Permissões)
            │
            ▼
[ Armazenamento Disco Windows Local (C:\ / D:\) ] (Conteúdo Físico)
```

---

## ETAPA 3 — STACK TECNOLÓGICA RECOMENDADA

Para equilibrar ecossistema, maturidade e alta performance I/O:

*   **Backend & API:** **FastAPI (Python)** ou **Node.js (NestJS)**. 
    *   *Recomendação:* **Node.js com NestJS** e TypeScript. Oferece alta produtividade, suporte fantástico a WebSockets, `Streams` poderosos nativos no Node para transporte de mídia e I/O não bloqueante.
*   **Database:** **PostgreSQL**. Padrão-ouro para a estabilidade relacional. O PostGIS e uso do modelo estrutural Tree/Adjacency List para gerir pastas são robustos nele.
*   **Fila/Broker em Memória:** **Redis**. Para mensageria do sistema de notificação real-time e para lock stateful das trilhas de upload chunkado.
*   **Web Frontend:** **Next.js (React)**. Oferece o melhor balanço funcional com design system rápido (ex: shadcn/ui ou TailwindCSS), vital para uma UI robusta de file explorer web.
*   **Desktop Agent:** **Tauri (Rust + React)** ou **Golang (Go)**.
    *   *Recomendação:* **Golang**. Para um daemon em background, Go oferece o melhor runtime estático, multithreading nativo muito eficaz para calular Hashes de arquivos imensos em paralelo e baixíssimo consumo RAM. A UI de bandeja pode ser minimalista.
*   **Armazenamento Local (Servidor):** Mapeamento direto via FileStream nativo da API em um Lógico/Físico (ex: `D:\storage\blobs\`).

> [!TIP]
> **Por que Node.js e Golang?** Eles trabalham fenomenalmente bem em endpoints intensivos em I/O. Go fará o "trabalho sujo e pesado" no PC dos usuários sem consumir muita RAM, e Node+Nest.js no servidor proporcionará um código estruturado impecável para a modelagem de negócios complexa das permissões.

---

## ETAPA 4 — MODELAGEM

### Diagrama ER Reduzido (Mermaid)

```mermaid
erDiagram
    User {
        uuid id PK
        string email
        string password_hash
        string role "ADMIN | REGULAR"
        boolean is_active
    }
    Folder {
        uuid id PK
        string name
        uuid parent_id FK "nullable"
        uuid owner_id FK
        timestamp created_at
    }
    File {
        uuid id PK
        string name
        uuid folder_id FK
        string content_hash "SHA256 do arquivo montado"
        bigint size_bytes
        timestamp last_modified
        timestamp sync_timestamp
    }
    FileMetadata {
        uuid id PK
        uuid file_id FK
        string mime_type
        boolean is_deleted
    }
    Permission {
        uuid id PK
        uuid user_id FK
        uuid folder_id FK
        string access_level "READ | WRITE | ADMIN"
        boolean inherited
    }
    JobSyncQueue {
        uuid id PK
        string type "UPLOAD | DOWNLOAD | DELETE"
        string status "PENDING | IN_PROGRESS | FAILED"
        uuid file_id FK
    }

    User ||--o{ Folder : "owns"
    Folder ||--o{ Folder : "contains"
    Folder ||--o{ File : "contains"
    File ||--o| FileMetadata : "has"
    User ||--o{ Permission : "has"
    Folder ||--o{ Permission : "has"
```

---

## ETAPA 5 — PERMISSÕES E SEGURANÇA

*   **Modelo de Acesso:** Híbrido ACL/RBAC. Roles em nível corporativo (`ADMIN`, `USER`). ACLs no nível granular (Permissão específica na respectiva Folder).
*   **Hierarquia/Herança:** Ao permitir um usuário X com `WRITE` na Pasta Pai, ele herda isso recursivamente nas pastas filhas, a menos que haja um override (bloqueio).
*   **Sessão e Exposição:**
    *   Usaremos JWT (curto) com Refresh Tokens rotacionados armazenados em HttpOnly cookies.
    *   Todas as requisições de agent e browser devem transitar por HTTPS. No servidor Windows local, no mínimo configurar TLS por um proxy reverso e possivelmente Let's Encrypt com dns-challenge.
*   **Trilha de Auditoria:** Uma tabela `AuditLogs` que rastreia `actor_id`, `action`, `target_object_id`, e `timestamp` para proteção administrativa.

---

## ETAPA 6 — ESTRATÉGIA DE SINCRONIZAÇÃO (CRÍTICO)

1.  **Monitoramento:** O Agent (Golang) usa bibliotecas nativas de File System Watching do SO (ex: `fsnotify`).
2.  **Deduplicação de Hash (SHA-256):** Somente novos conteúdos reais engatilham uploads de dados físicos. A movimentação renomeia logicamente metadados no Server, economizando I/O.
3.  **Chunking para Vídeos Gigantes:**
    *   Arquivos maiores que 20MB serão fatiados em pedaços de 5MB.
    *   O Cliente envia o UUID do arquivo + índice do chunk.
    *   Se a rede cair, o cliente consulta o endpoint `/files/:id/upload/status` que volta "recebido até o chunk 44". O Agent retoma a partir do 45.
4.  **Resolução de Conflitos (Winner / Conflict File):** 
    *   Versionamento será habilitado.
    *   Arquivos atualizados em um nodo com uma base temporária mais antiga que o estado atual do servidor não sobrescrevem a versão oficial. Em vez disso, gera um arquivo renomeado: `[nome]_conflict_xyz.ext`. O usuário manualamente analisa se preferir.
5.  **Soft-Deletes (Lixeira):** Um usuário normal que apaga acidentalmente apenas marca `is_deleted = true`. Os arquivos saem do sync local, mas continuam estagnados no servidor Windows até um purgo pelo Admin.

---

## ETAPA 7 — API E CONTRATOS

Endpoints Principais (REST + WS):

*   **POST** `/api/v1/auth/login` - Retorna token.
*   **GET** `/api/v1/folders/:id/contents` - Retorna a árvore hierárquica (arquivos e subpastas) permitidos.
*   **POST** `/api/v1/files/upload/initialize` - Inicia sessão chunked upload. Devolve file_uuid.
*   **POST** `/api/v1/files/upload/:file_uuid/chunk` - Envia `multipart/form-data` do pedaço binário.
*   **POST** `/api/v1/files/upload/:file_uuid/finalize` - Fecha o upload, servidor concatena os chunks ou liga as referências.
*   **GET** `/api/v1/files/:uuid/download` - Faz pipe do Stream em disco retornando bytes puros com header `Content-Disposition`.
*   **WebSocket** `/ws` - Emissores: `FILE_ADDED`, `FILE_UPDATED`, `FILE_DELETED`, `FOLDER_MOVED`.

---

## ETAPA 8 — ESTRUTURA DO PROJETO

Sugestão de Monorepo com subdivisões logísticas claras no diretório raiz (`G:\dropmidia`):

```
/dropmidia
├── /backend            (NestJS Core API + Worker threads)
├── /frontend           (Next.js Web App Admin/User)
├── /agent              (Golang Desktop Daemon CLI)
├── /scripts            (Migrações DB, init containers)
├── /docs               (OpenAPI/Swagger, Arquitetura)
└── docker-compose.yml  (Para boot imediato das dependências, Redis, PostgreSQL)
```

---

## ETAPA 9 — MVP E FASES DE ENTREGA (VERSIONAMENTO)

### MVP v1.0 (O que implementaremos agora)
*   [x] Controle de Users (Criação MockAdmin, Login).
*   [x] Estrutura Backend NestJS conectada a PostgreSQL.
*   [x] CRUD de Pastas básicas e envio de Arquivos no Web App (com chunk logic básica).
*   [x] RBAC Simples (Admin e Leitor no nivel de sistema, não granular folder no MVP1, evoluindo no 1.1).
*   [x] Agente CLI básico em Go apenas para rodar `sync push` manual para o server.

*Fases Futuras (v1.5+):* Automação Background Watcher total no daemon OS, permissões complexas granulares de árvore (Herança direta), deduplicação inteligente (simlinks em disco host).

## User Review Required
> [!IMPORTANT]
> Aprovação do Plano e Próximos Passos
> 1. A escolha técnica por **Node.js (NestJS)** para API e **Golang** para o utilitário de Sync Agent em background lhe agrada, ou prefere focar apenas em uma linguagem como Python (FastAPI/Tauri) para todo o stack?
> 2. No servidor Windows, está tudo bem armazenarmos os arquivos finais em uma pasta local do FileSystem, que será lida/gravada utilizando Streams nativos pela nossa API?
> 3. Podemos criar todo o *scaffolding* destas pastas na raiz `G:\dropmidia` depois da sua validação?

Por favor, valide as premissas deste plano de implementação para iniciarmos a Etapa 10 com a geração da estrutura física de pastas, repositórios e o esqueleto de código!
