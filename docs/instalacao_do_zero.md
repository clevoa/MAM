# Guia de Instalação do DropMidia do Zero 🚀🖥️

Este guia fornece o passo a passo completo para instalar e configurar um novo nó do servidor **DropMidia** do zero em outra máquina (seja Windows, Linux ou em um servidor na nuvem).

---

## ❓ Dúvida: A outra máquina precisa ter um domínio próprio (ex: `dropmidia2.duckdns.org`)?

**Não!** A outra máquina **não precisa obrigatoriamente** de um domínio público ou do DuckDNS para funcionar. 

* **Instalação Local (Intranet/Rede Local)**: Você pode acessar o DropMidia e usá-lo perfeitamente através do IP local da máquina (ex: `http://192.168.1.150:3000` ou `http://localhost:3000`).
* **Quando o domínio é necessário?** O domínio público (como o DuckDNS) e as portas abertas (`80` e `443`) só são estritamente necessários se:
  1. Você deseja acessar o DropMidia de fora da sua rede local pela internet sem usar uma VPN.
  2. Você deseja ter criptografia **HTTPS segura nativa** (gerada automaticamente pelo Caddy).
  3. Você vai utilizar a funcionalidade de **Cluster / Sincronização** entre duas redes fisicamente distantes (ex: sincronizar o servidor do escritório com o servidor de casa pela internet).
* **Alternativa Segura sem Domínio**: Se você quer apenas sincronizar duas máquinas ou acessá-las remotamente sem abrir portas no roteador, você pode usar uma rede mesh VPN gratuita como o **Tailscale** ou **ZeroTier**. Basta instalar o Tailscale em ambas as máquinas e utilizar o IP fornecido pelo Tailscale (ex: `http://100.120.15.45:3000`) para a sincronização e acesso!

---

## 🛠️ Pré-requisitos do Sistema

Antes de iniciar a instalação na nova máquina, certifique-se de ter as seguintes ferramentas instaladas:

1.  **Node.js (v20 ou superior)**: Necessário para rodar o backend NestJS e o frontend Next.js.
2.  **Git**: Para clonar o repositório do código fonte.
3.  **Docker & Docker Compose**: Essencial para levantar o banco de dados (PostgreSQL), o sistema de cache e WebSockets (Redis) e o servidor web (Caddy) com facilidade.
4.  **FFmpeg**: Necessário no sistema para que a reprodução de arquivos `.mkv` (transcodificação em tempo real) funcione.
    *   *Nota*: No Windows, o DropMidia já está configurado para tentar baixar e usar binários estáticos automaticamente, mas ter o FFmpeg instalado no `PATH` do sistema operacional é a prática recomendada.

---

## 📦 Passo 1: Obter o Código Fonte

1.  Abra o terminal (Prompt de Comando ou PowerShell no Windows, Terminal no Linux/macOS).
2.  Clone o repositório ou copie a pasta do DropMidia para a nova máquina:
    ```bash
    git clone <url-do-seu-repositorio> dropmidia
    cd dropmidia
    ```

---

## 🐳 Passo 2: Inicializar a Infraestrutura (Banco de Dados e Cache)

O DropMidia utiliza Docker para isolar os serviços de banco de dados e proxy reverso.

1.  Certifique-se de que o Docker está rodando na máquina.
2.  Na raiz do projeto (onde está o arquivo `docker-compose.yml`), execute o comando para iniciar os serviços em segundo plano:
    ```bash
    docker-compose up -d
    ```
3.  Isso iniciará automaticamente:
    *   **PostgreSQL 16** (Porta `5432`): Banco de dados relacional.
    *   **Redis 7** (Porta `6379`): Cache e gerenciador de WebSockets.
    *   **Caddy Server** (Portas `80` e `443`): Servidor web que distribui o tráfego e gera certificados SSL automáticos.

---

## ⚙️ Passo 3: Configurar as Variáveis de Ambiente do Backend

1.  Navegue até a pasta do backend:
    ```bash
    cd backend
    ```
2.  Copie o arquivo de exemplo de ambiente `.env.example` criando o arquivo `.env`:
    *   **No Windows (PowerShell)**:
        ```powershell
        cp .env.example .env
        ```
    *   **No Linux / macOS**:
        ```bash
        cp .env.example .env
        ```
3.  Abra o arquivo `.env` criado e configure os parâmetros de acordo com a máquina:
    ```env
    PORT=3001
    
    # Credenciais PostgreSQL (devem bater com o docker-compose.yml)
    DB_HOST=localhost
    DB_PORT=5432
    DB_NAME=dropmidia_db
    DB_USER=dropmidia
    DB_PASS=dropmidia_secret
    
    # Conexão Redis
    REDIS_HOST=localhost
    REDIS_PORT=6379
    
    # Seguranças JWT (Altere os valores padrão em produção por chaves aleatórias seguras!)
    JWT_SECRET=UM_HASH_BEM_LONGO_E_ALEATORIO_COM_MAIS_DE_32_CARACTERES
    JWT_REFRESH_SECRET=OUTRO_HASH_LONGO_E_DIFERENTE_DO_PRINCIPAL_AQUI
    JWT_REFRES_EXPIRES_IN=7d
    
    # Armazenamento Físico de Mídias (Caminho da pasta na máquina que guardará os vídeos)
    # Exemplo Windows: D:/minhas_midias
    # Exemplo Linux: /var/dropmidia/midias
    STORAGE_ROOT=C:/dropmidia_storage
    ```
4.  Instale as dependências do backend e faça a build de teste:
    ```bash
    npm install
    npm run build
    ```

---

## 🎨 Passo 4: Configurar e Compilar o Frontend

1.  Navegue para a pasta do frontend:
    ```bash
    cd ../frontend
    ```
2.  Instale as dependências do Next.js:
    ```bash
    npm install
    ```
3.  (Opcional) Se você estiver rodando em produção com um domínio público próprio (ex: `dropmidia-backup.duckdns.org`), edite o arquivo `next.config.js` para adicionar o domínio correspondente no campo `allowedDevOrigins` e configure as portas adequadamente.
4.  Faça o build do frontend para otimizar os assets e gerar as páginas estáticas:
    ```bash
    npm run build
    ```

---

## 🚦 Passo 5: Inicializar o Servidor em Produção (Usando PM2)

Para garantir que o DropMidia continue rodando em segundo plano e inicialize automaticamente caso a máquina reinicie, recomendamos o uso do gerenciador de processos **PM2**.

1.  Instale o PM2 globalmente no sistema:
    ```bash
    npm install -g pm2
    ```
2.  Na pasta raiz do projeto, crie um arquivo chamado `ecosystem.config.js` para gerenciar os dois processos de forma unificada:
    ```javascript
    module.exports = {
      apps: [
        {
          name: "dropmidia-backend",
          cwd: "./backend",
          script: "dist/src/main.js", // inicia o código compilado do NestJS
          env: {
            NODE_ENV: "production",
          },
        },
        {
          name: "dropmidia-frontend",
          cwd: "./frontend",
          script: "node_modules/next/dist/bin/next",
          args: "start -p 3000", // inicia o Next.js na porta 3000
          env: {
            NODE_ENV: "production",
          },
        },
      ],
    };
    ```
3.  Inicie a aplicação completa através do PM2:
    ```bash
    pm2 start ecosystem.config.js
    ```
4.  Garante que a lista de processos seja salva para reiniciar com o sistema:
    ```bash
    pm2 save
    # No Windows, instale o pacote pm2-windows-service para registrar como serviço do Windows
    # No Linux, execute: pm2 startup
    ```

---

## 🔒 Passo 6: Configurar o Caddy para SSL (Opcional - Apenas se usar Domínio Público)

Se você escolheu usar um domínio público para a nova máquina (ex: `dropmidia-backup.duckdns.org`):

1.  Abra o arquivo `Caddyfile` na raiz do projeto.
2.  Altere o cabeçalho do arquivo para o seu novo domínio:
    ```caddy
    dropmidia-backup.duckdns.org {
        # Redireciona a API Rest para o Backend
        handle /api/* {
            reverse_proxy host.docker.internal:3001
        }
    
        # Redireciona os WebSockets
        handle /socket.io/* {
            reverse_proxy host.docker.internal:3001 {
                header_up Host {host}
                header_up X-Real-IP {remote_host}
                header_up X-Forwarded-For {remote_host}
                header_up X-Forwarded-Proto {scheme}
            }
        }
    
        # Redireciona o Frontend
        handle {
            reverse_proxy host.docker.internal:3000
        }
    }
    ```
3.  Reinicie o container do Caddy para aplicar as mudanças e gerar o certificado HTTPS grátis do Let's Encrypt de forma automática:
    ```bash
    docker-compose restart caddy
    ```

---

## ⚡ Passo 7: Como Testar a Nova Instalação

1.  Acesse `http://<IP-DA-NOVA-MAQUINA>:3000` (ou o domínio configurado) no seu navegador.
2.  Faça o primeiro login com as credenciais padrão de administrador criadas na inicialização automática do banco de dados:
    *   **E-mail**: `admin@dropmidia.local` (ou a credencial configurada no seu script de seed `scripts/init.sql`).
3.  Acesse a aba **Administração > Cluster / Sync** e configure os papéis para testar a sincronização conforme necessário!
