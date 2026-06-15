@echo off
:: Configura o encoding para UTF-8 no prompt para mostrar acentos e emojis corretamente
chcp 65001 > nul

echo ===================================================
echo   🎬 INICIALIZADOR COMPLETO - MAM 10
echo ===================================================

:: 1. Garantir que a pasta física de armazenamento de assets existe
if not exist "G:\assets" (
    echo [INFO] Criando pasta de assets física em G:\assets...
    mkdir "G:\assets" 2>nul
    if %errorlevel% neq 0 (
        echo [AVISO] Não foi possível criar G:\assets automaticamente.
        echo Certifique-se de que a pasta configurada em STORAGE_ROOT no backend\.env exista no disco!
    )
)

:: 2. Configurar arquivo .env no backend caso não exista
if not exist "backend\.env" (
    echo [INFO] Criando arquivo backend\.env a partir do .env.example...
    copy backend\.env.example backend\.env > nul
)

:: 3. Subir containers no Docker (PostgreSQL, Redis, Caddy)
echo [INFO] Subindo containers no Docker...
docker compose up -d
if %errorlevel% neq 0 (
    echo [ERRO] Falha ao executar docker-compose. Certifique-se de que o Docker Desktop está aberto e rodando!
    pause
    exit /b %errorlevel%
)

:: 4. Aguardar o banco de dados PostgreSQL estar pronto para conexões
echo [INFO] Aguardando o banco de dados iniciar...
:wait_postgres
docker exec mam10_postgres pg_isready -U mam10 -d mam10_db >nul 2>&1
if %errorlevel% neq 0 (
    timeout /t 2 /nobreak >nul
    goto wait_postgres
)
echo [OK] Banco de dados pronto!

:: 5. Popular o banco com o seed inicial (tabelas e admin)
echo [INFO] Executando seed inicial no banco de dados (init_mam.sql)...
docker exec -i mam10_postgres psql -U mam10 -d mam10_db < scripts/init_mam.sql
if %errorlevel% neq 0 (
    echo [AVISO] Falha ao aplicar scripts/init_mam.sql. 
    echo Se o banco já tiver os dados populados, o sistema funcionará normalmente.
)

:: 6. Instalar dependências se necessário
if not exist "backend\node_modules" (
    echo [INFO] Instalando dependências do backend (pode levar alguns instantes)...
    cd backend
    call npm install
    cd ..
)

if not exist "frontend\node_modules" (
    echo [INFO] Instalando dependências do frontend (pode levar alguns instantes)...
    cd frontend
    call npm install
    cd ..
)

:: 7. Iniciar os servidores em novas janelas
echo [INFO] Iniciando o Backend em uma nova janela...
start "MAM 10 - Backend (Porta 3001)" cmd /k "cd backend && npm run start:dev"

echo [INFO] Iniciando o Frontend em uma nova janela...
start "MAM 10 - Frontend (Porta 3000)" cmd /k "cd frontend && npm run dev"

echo ===================================================
echo   🎉 SISTEMA INICIALIZADO COM SUCESSO!
echo ===================================================
echo * Frontend: http://localhost:3000
echo * Backend:  http://localhost:3001/api/v1
echo * Credenciais: admin@mam10.local / Admin@123
echo ===================================================
pause
