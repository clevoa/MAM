# Walkthrough: Sistema de Permissões ACL

Implementamos um sistema de controle de acesso granular para garantir que o DropMidia possa ser usado de forma colaborativa e segura.

## Alterações Realizadas

### Backend 🛡️
- **PermissionsService**: Implementação da lógica de `resolveEffectiveAccess`. Este serviço verifica se o usuário tem permissão direta na pasta ou se herdou de uma pasta superior.
- **PermissionsController**: Endpoints expostos em `/api/v1/permissions`:
  - `GET /:folderId`: Lista usuários com acesso (apenas para ADMINs).
  - `POST /`: Concede acesso a um novo e-mail.
  - `DELETE /:id`: Revoga um acesso.
- **Segurança Integrada**: Os controllers de `Folders` e `Files` agora chiam o serviço de permissão antes de qualquer operação de leitura ou escrita.

### Frontend 🎨
- **Share Button**: Adicionado um botão de compartilhamento com ícone social em cada pasta da raiz.
- **Share Modal**: Interface flutuante com busca de usuários por e-mail e seletor de nível de acesso (READ, WRITE, ADMIN).
- **Proteção Visual**: A interface reage ao nível de acesso. Se o usuário for um convidado com permissão "Leitura", os botões de ação destrutiva ou upload desaparecem.

---

## Como Testar

1. **Acesse o Drive**: Clique no ícone de "Compartilhar" em uma de suas pastas.
2. **Convide um Usuário**: Insira o e-mail de outro usuário cadastrado no sistema.
3. **Nível de Acesso**: Escolha "Leitura" e clique em "Add".
4. **Verificação**: Tente logar com esse novo usuário. Ele verá apenas a pasta compartilhada e não terá permissão para apagar ou subir novos arquivos nela.

---

> [!TIP]
> **Permissões Herdadas:** Lembre-se que pastas dentro de pastas compartilham a mesma permissão do pai por padrão, a menos que você defina uma permissão explícita na subpasta.
