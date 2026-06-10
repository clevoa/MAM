import axios from "axios";

// Determina a URL base da API.
// - localhost: chama o backend direto na 3001.
// - qualquer outro host (ex: mam10.duckdns.org:3000):
//   usa o mesmo origin da página e o Next.js faz proxy via rewrite
//   (/api/* → localhost:3001). Elimina a necessidade de abrir porta 3001.
const getApiUrl = () => {
  if (typeof window !== "undefined") {
    const hostname = window.location.hostname;
    if (hostname === "localhost" || hostname === "127.0.0.1") {
      return "http://localhost:3001/api/v1";
    }
    return `${window.location.protocol}//${window.location.host}/api/v1`;
  }
  return process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001/api/v1";
};

// WebSocket: mesma lógica de proxy.
export const getSocketUrl = () => {
  if (typeof window !== "undefined") {
    const hostname = window.location.hostname;
    if (hostname === "localhost" || hostname === "127.0.0.1") {
      return "http://localhost:3001";
    }
    return `${window.location.protocol}//${window.location.host}`;
  }
  return "http://localhost:3001";
};

const API_URL = getApiUrl();

export const api = axios.create({
  baseURL: API_URL,
  withCredentials: true,
});

// Injeta token em todas as requisições — lê de sessionStorage (isolado por aba)
api.interceptors.request.use((config) => {
  if (typeof window !== "undefined") {
    const token = sessionStorage.getItem("accessToken");
    if (token) config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Renovação automática de token em 401 com fila de requisições concorrentes
let isRefreshing = false;
let failedQueue: any[] = [];

const processQueue = (error: any, token: string | null = null) => {
  failedQueue.forEach((prom) => {
    if (error) {
      prom.reject(error);
    } else {
      prom.resolve(token);
    }
  });
  failedQueue = [];
};

api.interceptors.response.use(
  (res) => res,
  async (error) => {
    const original = error.config;
    if (error.response?.status === 401 && !original._retry) {
      original._retry = true;

      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        })
          .then((token) => {
            original.headers.Authorization = `Bearer ${token}`;
            return api(original);
          })
          .catch((err) => {
            return Promise.reject(err);
          });
      }

      isRefreshing = true;
      const refreshToken = sessionStorage.getItem("refreshToken");
      if (refreshToken) {
        try {
          const { data } = await axios.post(`${API_URL}/auth/refresh`, { refreshToken });
          // Novo access token e refresh token vão para sessionStorage (isolado por aba)
          sessionStorage.setItem("accessToken", data.accessToken);
          sessionStorage.setItem("refreshToken", data.refreshToken);
          
          original.headers.Authorization = `Bearer ${data.accessToken}`;
          processQueue(null, data.accessToken);
          isRefreshing = false;
          
          return api(original);
        } catch (err) {
          processQueue(err, null);
          isRefreshing = false;
          
          sessionStorage.removeItem("accessToken");
          sessionStorage.removeItem("user");
          sessionStorage.removeItem("refreshToken");
          window.location.href = "/login";
          return Promise.reject(err);
        }
      }
    }
    return Promise.reject(error);
  }
);

// --- Auth ---
export const authApi = {
  login: (email: string, password: string) =>
    api.post("/auth/login", { email, password }),
  register: (email: string, password: string) =>
    api.post("/auth/register", { email, password }),
  logout: () => api.post("/auth/logout"),
};

// --- Folders ---
export const foldersApi = {
  getRoots: () => api.get("/folders"),
  getContents: (id: string) => api.get(`/folders/${id}/contents`),
  create: (name: string, parentId?: string) =>
    api.post("/folders", { name, parentId }),
  rename: (id: string, name: string) => api.patch(`/folders/${id}`, { name }),
  delete: (id: string) => api.delete(`/folders/${id}`),
  downloadUrl: (id: string) => {
    let url = `${API_URL}/folders/${id}/download`;
    if (typeof window !== "undefined") {
      const token = sessionStorage.getItem("accessToken");
      if (token) url += `?token=${token}`;
    }
    return url;
  },
};

// --- Files ---
export const filesApi = {
  initUpload: (name: string, folderId: string, sizeBytes: number, contentHash?: string) =>
    api.post("/files/upload/initialize", { name, folderId, sizeBytes, contentHash }),
  sendChunk: (fileUuid: string, chunkIndex: number, chunk: Blob) => {
    const form = new FormData();
    form.append("chunk", chunk);
    form.append("chunkIndex", String(chunkIndex));
    return api.post(`/files/upload/${fileUuid}/chunk`, form, {
      timeout: 0, // Desativa timeout para uploads lentos de chunks de mídia
    });
  },
  finalize: (fileUuid: string) =>
    api.post(`/files/upload/${fileUuid}/finalize`),
  getStatus: (fileUuid: string) =>
    api.get(`/files/${fileUuid}/upload/status`),
  downloadUrl: (fileUuid: string) => {
    let url = `${API_URL}/files/${fileUuid}/download`;
    if (typeof window !== "undefined") {
      const token = sessionStorage.getItem("accessToken");
      if (token) url += `?token=${token}`;
    }
    return url;
  },
  delete: (fileUuid: string) => api.delete(`/files/${fileUuid}`),
};

// --- Permissions ---
export const permissionsApi = {
  getByFolder: (folderId: string) => api.get(`/permissions/${folderId}`),
  grant: (folderId: string, userEmail: string, level: string) =>
    api.post("/permissions", { folderId, userEmail, level }),
  revoke: (permissionId: string) => api.delete(`/permissions/${permissionId}`),
};

// --- Users ---
export const usersApi = {
  getAll: () => api.get("/users"),
  create: (data: { email: string; password?: string; role: string }) => api.post("/users", data),
  deactivate: (id: string) => api.patch(`/users/${id}/deactivate`),
  reactivate: (id: string) => api.patch(`/users/${id}/reactivate`),
  hardDelete: (id: string) => api.delete(`/users/${id}`),
};
