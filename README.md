# 🎬 MAM 10 — Media Asset Management

Sistema profissional de **Media Asset Management (MAM)** para gestão de arquivos de mídia — vídeos, imagens, áudio e documentos. Focado em upload em partes (chunking), organização hierárquica, metadados enriquecidos, busca avançada, visualização de previews e workflows de status.

---

## 🛠️ Tecnologias e Stack

| Componente | Tecnologia | Descrição |
| :--- | :--- | :--- |
| **Backend** | NestJS (Node.js) + TypeORM | API robusta e escalável, arquitetura modular |
| **Frontend** | Next.js 15+ (React) | Interface fluida, moderna e responsiva |
| **Banco de Dados** | PostgreSQL 16 | Armazenamento relacional estruturado e confiável |
| **Cache / Queue** | Redis 7 | Gerenciamento de tarefas em segundo plano (BullMQ) |
| **Reverse Proxy** | Caddy 2 | Proxy reverso seguro e de fácil configuração |
| **Processamento** | FFmpeg | Geração de proxies, thumbnails e extração de metadados |

---

## 📋 Pré-requisitos

Antes de iniciar, certifique-se de ter instalado em sua máquina:
* **Node.js** >= 18
* **Docker** & **Docker Compose**
* **Go** (opcional, necessário apenas se quiser rodar o Agente de Sincronização CLI)
* **FFmpeg** (opcional, o backend possui fallback automático para o `@ffmpeg-installer/ffmpeg` se não for detectado no sistema)

---

## 🚀 Como Executar o Sistema

Você pode optar pela inicialização rápida automática via script Batch (Windows) ou realizar os passos manualmente.

### ⚡ Opção A: Inicialização Automática (Windows)
Se você utiliza Windows, basta executar o arquivo `start.bat` criado na raiz do projeto (dando dois cliques ou rodando no terminal):
```cmd
start.bat
```
O script cuidará de todo o processo de forma sequencial e inteligente:
1. Garante a criação da pasta física `G:\assets` se ela não existir.
2. Copia o `.env.example` para `.env` do backend caso ainda não exista.
3. Sobe os containers da infraestrutura via Docker (`docker compose up -d`).
4. Aguarda até que o banco de dados PostgreSQL esteja totalmente pronto para receber conexões.
5. Aplica automaticamente o script SQL de seed (`init_mam.sql`) para gerar as tabelas e o administrador padrão.
6. Verifica e instala as dependências (`npm install`) no backend e no frontend caso as pastas `node_modules` estejam ausentes.
7. Dispara os servidores do NestJS (backend) e Next.js (frontend) em duas novas janelas independentes do Prompt de Comando.

---

### 🛠️ Opção B: Inicialização Manual
Siga os passos abaixo sequencialmente para colocar o sistema para rodar em seu ambiente de desenvolvimento.

### 1. Subir a Infraestrutura (Banco de Dados e Cache)
Na raiz do projeto (`g:\MAM`), execute o comando abaixo para iniciar o PostgreSQL, o Redis e o Caddy:
```bash
docker compose up -d
```
> [!NOTE]
> Este comando irá baixar as imagens necessárias e iniciar os containers em segundo plano.

---

### 2. Configurar e Iniciar o Backend (NestJS)
1. Navegue até o diretório do backend:
   ```bash
   cd backend
   ```
2. Crie o arquivo de configuração `.env` a partir do modelo:
   * **Windows (PowerShell / CMD):**
     ```powershell
     copy .env.example .env
     ```
   * **Linux / macOS / Git Bash:**
     ```bash
     cp .env.example .env
     ```
3. Abra o arquivo `.env` criado e configure o parâmetro `STORAGE_ROOT` para uma pasta existente no seu sistema onde os assets de mídia serão fisicamente gravados (Ex: `G:/assets` ou `C:/MAM_assets`). **Certifique-se de que essa pasta física existe!**
4. Instale as dependências do projeto:
   ```bash
   npm install
   ```
5. **Popular o Banco de Dados (Seed Inicial):** Para criar a estrutura de tabelas e o usuário administrador padrão (`admin@mam10.local`), execute o script SQL inicial diretamente no container do banco de dados:
   ```bash
   docker exec -i mam10_postgres psql -U mam10 -d mam10_db < ../scripts/init_mam.sql
   ```
6. Inicie o servidor do backend em modo de desenvolvimento:
   ```bash
   npm run start:dev
   ```
   > 🚀 O backend estará disponível em: `http://localhost:3001/api/v1`

---

### 3. Configurar e Iniciar o Frontend (Next.js)
1. Abra um novo terminal na raiz do projeto e navegue até a pasta do frontend:
   ```bash
   cd frontend
   ```
2. Instale as dependências do projeto:
   ```bash
   npm install
   ```
3. Inicie o servidor Next.js em modo de desenvolvimento:
   ```bash
   npm run dev
   ```
   > 💻 O frontend estará disponível em: `http://localhost:3000`

---

### 4. Acessar o Sistema e Credenciais Padrão
Abra seu navegador e acesse: **[http://localhost:3000](http://localhost:3000)**

Para o primeiro login, utilize as credenciais padrão de administrador:
* 📧 **E-mail:** `admin@mam10.local`
* 🔑 **Senha:** `Admin@123`

---

## ⚡ Agente de Sincronização CLI (DropMidia Agent)

O projeto conta com um agente CLI escrito em Go para realizar sincronização rápida de pastas locais com o servidor MAM (upload em chunks e download).

### Como compilar e rodar o Agente:
1. Navegue até o diretório do agente:
   ```bash
   cd agent
   ```
2. Você pode rodá-lo diretamente com o Go:
   ```bash
   go run main.go
   ```
3. Ou compilar o executável binário:
   * **No Windows:**
     ```bash
     go build -o dropmidia.exe main.go
     ```
   * **No Linux / macOS:**
     ```bash
     go build -o dropmidia main.go
     ```

### Principais Comandos do Agente:
* **Autenticação:**
  ```bash
  ./dropmidia login admin@mam10.local Admin@123
  ```
* **Push (Enviar arquivos de uma pasta local para uma pasta no MAM):**
  ```bash
  ./dropmidia push --dir "D:\MeusVideos" --folder <UUID-DA-PASTA-NO-MAM>
  ```
* **Pull (Baixar arquivos de uma pasta do MAM para a máquina local):**
  ```bash
  ./dropmidia pull --dir "D:\Downloads" --folder <UUID-DA-PASTA-NO-MAM>
  ```

---

## 📂 Estrutura do Workspace

```text
MAM/
├── agent/            # CLI de Sincronização escrito em Go (Push/Pull)
├── backend/          # API NestJS (Porta 3001)
│   ├── src/          # Código fonte do backend (Auth, Assets, Tags, etc.)
│   └── .env          # Variáveis de ambiente locais
├── frontend/         # Interface Next.js (Porta 3000)
│   └── app/          # Páginas e componentes (Dashboard, Media, Upload, etc.)
├── scripts/          # Scripts SQL de inicialização e correção do banco
├── docker-compose.yml# Serviços PostgreSQL, Redis e Caddy
└── Caddyfile         # Configuração do Proxy Reverso
```

---

## ⚖️ Licença

Proprietary — © MAM 10 Team
