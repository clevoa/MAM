# 🎬 MAM 10 — Frontend (Next.js)

Este é o subprojeto do **Frontend** do sistema MAM 10 (Media Asset Management), construído utilizando **Next.js 15+** com React e TailwindCSS/Vanilla CSS para uma interface moderna, responsiva e fluida.

---

## 📋 Pré-requisitos

Certifique-se de que o **Backend** do MAM 10 e o **Banco de Dados** (PostgreSQL/Redis) estejam em execução. Veja as instruções completas no [README.md principal do projeto (Raiz)](../README.md).

---

## 🚀 Como Executar o Frontend

1. Certifique-se de estar na pasta do frontend:
   ```bash
   cd frontend
   ```

2. Instale as dependências com o npm:
   ```bash
   npm install
   ```

3. Execute o servidor de desenvolvimento:
   ```bash
   npm run dev
   ```

4. Abra **[http://localhost:3000](http://localhost:3000)** no seu navegador para acessar a interface do usuário.

---

## 🏗️ Estrutura de Pastas do Frontend

* `app/`: Contém as rotas do Next.js (App Router), incluindo páginas como Dashboard, Media Library, Upload, Tags, Coleções e Login.
* `components/`: Componentes visuais reutilizáveis (cards, modais, loaders, grids).
* `lib/`: Módulos utilitários, chamadas de API (via Axios com interceptors e auto-refresh de tokens) e gerenciamento de estado global (Zustand).
* `public/`: Assets estáticos (imagens, ícones, fontes).

---

## 🔗 Links Úteis

* **Guia Principal do MAM 10 (Banco, Docker, Backend e Agent):** [README.md na Raiz do Projeto](../README.md)
* **API Backend:** `http://localhost:3001/api/v1`
