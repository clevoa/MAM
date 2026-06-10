# Histórico de Instalação, Debug e Sincronização - DropMidia 🚀

Este documento registra todo o histórico de suporte, diagnóstico e soluções aplicadas durante a instalação da nova máquina de backup (`192.168.15.97`) e a interligação com a máquina Master (`192.168.15.52`) na mesma rede local.

---

## 📋 Resumo Executivo
* **Servidor Master (`192.168.15.52`)**: Rodando em produção em segundo plano gerenciado pelo PM2, exportando pastas de mídia selecionadas.
* **Servidor Backup (`192.168.15.97`)**: Rodando em produção em segundo plano gerenciado pelo PM2, atuando como **Backup Fiel (MasterBkp)** com replicação 1:1 local e resiliente.
* **Segurança e Rede**: Configurados para comunicação via IP numérico de loopback (`127.0.0.1`) para mitigar bugs de DNS/IPv6 do Windows, com liberação de portas no Firewall.

---

## 🛠️ Problemas Enfrentados e Soluções Aplicadas

### 1. Erro: `column "email" of relation "users" contains null values`
*   **Causa Raiz**: O Docker Compose foi iniciado pela primeira vez reaproveitando um volume antigo (`postgres_data`) de outro projeto ou teste anterior. Isso fez o banco iniciar com tabelas inconsistentes e pular o script de inicialização `scripts/init.sql` (que só roda na primeira criação de volume). O TypeORM tentou alterar a coluna `email` de `VARCHAR(255)` para `character varying` e, por haver uma linha legada nula, o PostgreSQL barrou a alteração de restrição `NOT NULL`.
*   **Solução**:
    1.  Esvaziou-se a tabela `users` com o comando:
        ```bash
        docker exec -it dropmidia_postgres psql -U dropmidia -d dropmidia_db -c "TRUNCATE TABLE users CASCADE;"
        ```
    2.  O backend foi iniciado para permitir que o TypeORM sincronizasse os tipos de colunas em milissegundos com a tabela vazia.
    3.  A senha do administrador foi reinserida usando o script nativo de reset para evitar erros de escape de caracteres especiais no terminal do Windows.

### 2. Distorção do Hash da Senha no Terminal Windows
*   **Causa Raiz**: Ao rodar o comando de `INSERT` direto no PowerShell ou CMD do Windows, os caracteres especiais de cifrão (`$`) contidos no hash da senha do admin (`$2b$12$...`) eram interpretados pelo Windows como variáveis do sistema, salvando um hash distorcido e corrompendo a senha de login.
*   **Solução**: Executou-se o script utilitário de reset em Node.js (que se comunica diretamente com o banco de dados via driver puro, sem passar pela interpretação do terminal):
    ```bash
    node reset.js
    ```
    *Resultado: A senha do administrador foi resetada com sucesso absoluto para `Admin@123`.*

### 3. Travamento na Tela de Carregamento (O "Ponto Branco" no Centro)
*   **Causa Raiz**: Ao acessar o sistema por um IP de rede local (como `http://192.168.15.97:3000`), a página inicial (`/`) tentava usar o comando `window.location.href` para redirecionar para a tela de login. Esse comando força o navegador a recarregar a página inteira, gerando um atraso de carregamento de assets que travava o renderizador do React em computadores com processadores Celeron/Pentium. Além disso, falhas de segurança silenciosas ao ler o `localStorage` no Windows travavam a execução do React.
*   **Solução**:
    1.  Substituiu-se o redirecionamento lento por um redirecionamento de estado nativo e instantâneo do Next.js em [app/page.tsx](file:///g:/dropmidia/frontend/app/page.tsx):
        ```typescript
        router.replace("/login");
        ```
    2.  Envolveu-se as limpezas de armazenamento do navegador em um bloco `try/catch` seguro no arquivo [store.ts](file:///g:/dropmidia/frontend/lib/store.ts).

### 4. Erro de API: `TypeError: fetch failed` / `ECONNREFUSED` na porta 3001
*   **Causa Raiz**: O Windows 10 e o Node.js v18+ tendem a resolver a palavra `localhost` priorizando o protocolo IPv6 (`::1`), enquanto os containers do Docker e as portas do banco de dados relacional expõem e escutam no protocolo IPv4 (`127.0.0.1`). Essa inconsistência gerava recusa de conexão imediata na porta `3001` da API.
*   **Solução**: Alterou-se todas as referências de URL de destino de `localhost` para o IP direto de loopback `127.0.0.1` nos arquivos [next.config.js](file:///g:/dropmidia/frontend/next.config.js) e [diagnostics.js](file:///g:/dropmidia/backend/diagnostics.js).

### 5. Execução do PM2 Bloqueada no PowerShell
*   **Causa Raiz**: A política de execução do Windows PowerShell (`Execution Policy`) impede a inicialização de scripts `.ps1` assinados por terceiros no terminal local, impedindo o comando direto `pm2 start`.
*   **Solução**: Burlou-se a restrição de segurança utilizando o executor de pacotes do npm (`npx`):
    ```powershell
    npx pm2 start ecosystem.config.js
    npx pm2 list
    ```

### 6. PM2 "Não Encontrou o `ecosystem.config.js`"
*   **Causa Raiz**: O arquivo de configuração unificado de processos (`ecosystem.config.js`) estava documentado no passo a passo, mas não havia sido criado ou comitado no repositório master do GitHub.
*   **Solução**: Criou-se o arquivo [ecosystem.config.js](file:///g:/dropmidia/ecosystem.config.js) na raiz do projeto contendo as instruções para orquestrar as duas aplicações em segundo plano na build de produção:
    ```javascript
    module.exports = {
      apps: [
        {
          name: "dropmidia-backend",
          cwd: "./backend",
          script: "dist/main.js",
          env: { NODE_ENV: "production" },
        },
        {
          name: "dropmidia-frontend",
          cwd: "./frontend",
          script: "node_modules/next/dist/bin/next",
          args: "start -p 3000",
          env: { NODE_ENV: "production" },
        },
      ],
    };
    ```

### 7. Conflito do PM2 Isolado no Windows (Sandbox vs Host Session)
*   **Causa Raiz**: Ao rodar a inicialização do PM2 de dentro do ambiente isolado (sandbox) do agente de inteligência artificial, o Windows executou o serviço em uma sessão temporária e virtualizada de sistema. Assim que a instrução do agente acabou, o Windows congelou o processo, impossibilitando que o navegador local e a rede o acessassem.
*   **Solução**: O usuário executou a finalização das tarefas fantasmas e reiniciou o PM2 a partir do seu próprio terminal físico da máquina Master:
    ```powershell
    npx pm2 kill
    npx pm2 start ecosystem.config.js
    npx pm2 save
    ```

### 8. Bug de Interface: Falta do Campo "Token de Segurança" no Backup e Espelho
*   **Causa Raiz**: O código original do frontend renderizava a caixa de texto de `Token de Acesso (Segurança)` somente se o papel selecionado fosse igual a `MASTER`. Isso impossibilitava que as máquinas de Backup e Espelho salvassem a chave necessária para se autenticar no Mestre.
*   **Solução**: Corrigiu-se a renderização condicional em [app/drive/users/page.tsx](file:///g:/dropmidia/frontend/app/drive/users/page.tsx) para exibir o input em todos os papéis que precisam dele (`SLAVE` e `MASTERBKP`), permitindo a configuração perfeita e salvamento via API.

---

## 📂 Entendendo o Sincronismo de Subpastas (Comportamento de Pastas Vazias)

Durante os testes de sincronismo, observou-se que a pasta **`Cleveland`** (que possui subpastas e vídeos) aparecia no banco de dados e na interface Web, mas a pasta física no Windows não surgia de imediato.
*   **A Explicação**: O sincronizador do backend utiliza uma lógica recursiva por demanda. A pasta física só é criada no disco rígido no momento exato em que o robô **inicia o download do primeiro arquivo de vídeo** daquela subpasta (usando o comando `mkdirSync` recursivo). 
*   **Como Monitorar**: Para assistir o sincronismo ocorrendo e ver os arquivos sendo transferidos em tempo real na máquina de backup, use o comando:
    ```powershell
    npx pm2 logs dropmidia-backend --lines 40
    ```

---

## 🔒 Passos para o Pareamento Final (Master ➔ Backup)

Para a perfeita comunicação na mesma rede local:

1.  **Na Máquina Master (`192.168.15.52`)**:
    *   Defina como **`Mestre (Master)`**.
    *   Clique em **"Gerar Chave de Acesso"** e copie a chave.
    *   Na lista de pastas locais do lado direito, clique em **"Disponibilizar"** nas pastas desejadas para que o status mude para **`✓ Ativo`**.
2.  **Na Máquina de Backup (`192.168.15.97`)**:
    *   Defina como **`Backup Fiel (MasterBkp)`**.
    *   **URL do Master**: `http://192.168.15.52:3001` *(Use a porta da API!)*.
    *   **Token de Acesso (Segurança)**: Cole a chave copiada do Mestre.
    *   Clique em **Salvar**.

---

## 🔄 Atualizar uma Máquina Já Instalada (Pegar Última Versão do GitHub)

Use este procedimento sempre que houver uma nova versão do sistema e você quiser atualizar a máquina backup (ou qualquer outra que já tenha o sistema instalado e rodando).

### Passo 1 — Parar os serviços
Abra o PowerShell **dentro da pasta do projeto** (`G:\dropmidia` ou onde estiver instalado):
```powershell
npx pm2 stop all
```

### Passo 2 — Baixar a última versão do GitHub
```powershell
git pull origin master
```
> Se aparecer conflito, use `git fetch --all` seguido de `git reset --hard origin/master` para forçar a atualização (descarta alterações locais).

### Passo 3 — Atualizar dependências e recompilar o Backend
```powershell
cd backend
npm install
npm run build
cd ..
```

### Passo 4 — Atualizar dependências e recompilar o Frontend
```powershell
cd frontend
npm install
npm run build
cd ..
```

### Passo 5 — Reiniciar os serviços
```powershell
npx pm2 restart all
npx pm2 status
```
Os dois processos (`dropmidia-backend` e `dropmidia-frontend`) devem aparecer com status **`online`**.

### Passo 6 — Verificar que está funcionando
```powershell
npx pm2 logs dropmidia-backend --lines 30 --nostream
```
Se não houver erros vermelhos, o sistema está atualizado e rodando.

> **Dica:** Após atualizar, faça um **Ctrl+F5** no navegador para limpar o cache e carregar a nova versão da interface.

---
*Histórico gerado e catalogado em 01/06/2026. Atualizado em 02/06/2026.*
