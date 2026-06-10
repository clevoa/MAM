# Sistema de Permissões ACL (Compartilhamento de Pastas)

Este plano detalha a implementação do sistema de controle de acesso (ACL) para permitir que pastas sejam compartilhadas entre usuários com diferentes níveis de permissão.

## User Review Required

> [!IMPORTANT]
> **Herança Automática:** Se você der permissão a um usuário na "Pasta Pai", ele terá acesso automático a todas as subpastas e arquivos dentro dela. Deseja que este seja o comportamento padrão?
>
> **Visibilidade:** Usuários normais só verão as pastas que eles criaram OU as pastas que foram explicitamente compartilhadas com eles por um ADMIN ou dono.

---

## Proposed Changes

### Backend — API de Permissões

#### [NEW] `backend/src/permissions/permissions.service.ts`
- Implementação de `resolveEffectiveAccess(userId, folderId)`: Lógica que percorre a árvore de pastas para verificar permissões herdadas.
- `grantAccess()` e `revokeAccess()`: CRUD das permissões no banco.

#### [NEW] `backend/src/permissions/permissions.controller.ts`
- `GET /permissions/:folderId`: Listar usuários com acesso.
- `POST /permissions`: Adicionar novo compartilhamento.

#### [MODIFY] `backend/src/folders/folders.service.ts`
- Filtragem de resultados para que usuários vejam apenas o que lhes é permitido.

### Frontend — Interface de Compartilhamento

#### [MODIFY] `frontend/app/drive/page.tsx`
- Adição de botão de compartilhamento em cada pasta.
- **Modal de Compartilhamento**: Interface para listar e-mails com acesso e adicionar novos (com seletor de permissão: Leitura / Edição).

---

## Verification Plan

### Automated/Manual Tests
- Criar um segundo usuário de teste.
- Verificar que ele NÃO vê pastas privadas.
- Compartilhar uma pasta e verificar se ela aparece em tempo real via WebSocket.
- Tentar deletar um arquivo com permissão de apenas `READ` (deve ser bloqueado).
