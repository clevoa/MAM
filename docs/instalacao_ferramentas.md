# Guia de Instalação de Ferramentas Pré-requisitos 🛠️⚙️

Este guia fornece o passo a passo completo para instalar todas as ferramentas básicas necessárias para rodar o servidor do **DropMidia**. Siga as instruções correspondentes ao sistema operacional da sua nova máquina (Windows ou Linux).

---

## 📋 As Ferramentas Necessárias
Para que o DropMidia funcione perfeitamente, você precisará de 4 ferramentas essenciais:
1.  **Git**: Para gerenciar e clonar os arquivos do sistema.
2.  **Node.js (v20+)**: Para executar o backend (NestJS) e o frontend (Next.js).
3.  **Docker & Docker Compose**: Para rodar o banco de dados (PostgreSQL), cache (Redis) e proxy seguro (Caddy) sem precisar instalá-los diretamente no sistema operacional.
4.  **FFmpeg**: Para transcodificar vídeos pesados `.mkv` ou `.ts` em tempo real para reprodução rápida no navegador.

---

## 🪟 Opção A: Instalação no Windows (Recomendada)

O método mais fácil e moderno para instalar tudo no Windows é usar o **Winget** (o gerenciador de pacotes nativo do Windows 10 e 11) pelo PowerShell ou instalar manualmente usando os instaladores oficiais.

### 1. Instalação do Git
*   **Via PowerShell (Modo Administrador - Recomendado)**:
    Abra o PowerShell como Administrador e execute:
    ```powershell
    winget install --id Git.Git -e --source winget
    ```
*   **Instalação Manual**:
    Baixe e execute o instalador oficial do site: [https://git-scm.com/download/win](https://git-scm.com/download/win) (avance usando as opções padrão).

### 2. Instalação do Node.js (v20 ou superior)
*   **Via PowerShell**:
    ```powershell
    winget install --id OpenJS.NodeJS.LTS -e --source winget
    ```
*   **Instalação Manual**:
    Baixe a versão **LTS** no site oficial: [https://nodejs.org/](https://nodejs.org/) e execute o instalador.

### 3. Instalação do Docker (Docker Desktop)
O Docker no Windows necessita do recurso **WSL2** (Windows Subsystem for Linux) ativado.
*   **Passo 1 (Ativar WSL2)**: Abra o PowerShell como Administrador e execute:
    ```powershell
    wsl --install
    ```
    *Nota: Pode ser necessário reiniciar o computador após este comando.*
*   **Passo 2 (Instalar o Docker Desktop)**:
    Execute no PowerShell:
    ```powershell
    winget install --id Docker.DockerDesktop -e --source winget
    ```
*   **Instalação Manual**:
    Baixe e instale o instalador do site oficial: [https://www.docker.com/products/docker-desktop/](https://www.docker.com/products/docker-desktop/).
    *Certifique-se de manter marcada a opção "Use WSL2 instead of Hyper-V" durante a instalação e abra o Docker Desktop após a instalação para aceitar os termos de licença.*

### 4. Instalação do FFmpeg (Manual e Inclusão no PATH)
*   **Via PowerShell (Muito Rápido)**:
    ```powershell
    winget install --id Gyan.FFmpeg -e --source winget
    ```
*   **Instalação Manual**:
    1. Baixe a build estável mais recente (arquivo `.zip`) do site: [https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip](https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip).
    2. Crie uma pasta na raiz do seu disco chamada `C:\ffmpeg`.
    3. Extraia o conteúdo do arquivo ZIP baixado dentro dessa pasta, de modo que os executáveis (como `ffmpeg.exe`) fiquem em `C:\ffmpeg\bin\`.
    4. **Adicionar ao PATH do Windows**:
       * Pressione a tecla `Windows` e digite: **Variáveis de ambiente**.
       * Clique em **Editar as variáveis de ambiente do sistema**.
       * Clique no botão **Variáveis de Ambiente...**.
       * Na caixa "Variáveis do sistema", selecione a linha **Path** e clique em **Editar...**.
       * Clique em **Novo** e digite: `C:\ffmpeg\bin`.
       * Clique em **OK** em todas as janelas para fechar e aplicar.

---

## 🐧 Opção B: Instalação no Linux (Ubuntu / Debian Server)

Abra o terminal do seu servidor Linux e execute as etapas sequencialmente.

### 1. Instalar o Git
```bash
sudo apt update
sudo apt install -y git
```

### 2. Instalar o Node.js (v20 LTS - Usando NodeSource)
```bash
sudo apt install -y curl
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
```

### 3. Instalar o Docker & Docker Compose
```bash
# Instala o Docker Engine e utilitários
sudo apt install -y apt-transport-https ca-certificates curl software-properties-common
curl -fsSL https://download.docker.com/linux/ubuntu/gpg | sudo gpg --dearmor -o /usr/share/keyrings/docker-archive-keyring.gpg
echo "deb [arch=$(dpkg --print-architecture) signed-by=/usr/share/keyrings/docker-archive-keyring.gpg] https://download.docker.com/linux/ubuntu $(lsb_release -cs) stable" | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null

sudo apt update
sudo apt install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin

# Adiciona o seu usuário atual ao grupo docker para não precisar usar 'sudo' em comandos docker
sudo usermod -aG docker $USER
newgrp docker # aplica as permissões de grupo imediatamente
```

### 4. Instalar o FFmpeg
```bash
sudo apt install -y ffmpeg
```

---

## 🔍 Como Confirmar se Tudo foi Instalado com Sucesso?

Abra um **novo terminal** (para carregar o novo PATH no Windows) e execute os seguintes testes:

1.  **Validar Git**:
    ```bash
    git --version
    # Deve responder algo como: git version 2.x.x
    ```
2.  **Validar Node.js e NPM**:
    ```bash
    node -v
    # Deve responder: v20.x.x ou superior
    npm -v
    # Deve responder: 10.x.x ou superior
    ```
3.  **Validar Docker**:
    ```bash
    docker --version
    # Deve responder: Docker version 2x.x.x
    docker compose version
    # Deve responder: Docker Compose version v2.x.x
    ```
4.  **Validar FFmpeg**:
    ```bash
    ffmpeg -version
    # Deve exibir informações de build e codecs do ffmpeg
    ```

Com todas essas ferramentas validadas, você está 100% pronto para iniciar o guia de instalação do servidor DropMidia do zero!
