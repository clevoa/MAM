import { create } from "zustand";
import { authApi } from "@/lib/api";

interface AuthState {
  user: { email: string; role: string } | null;
  token: string | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
  initFromStorage: () => void;
}

/** Decodifica JWT payload com suporte a base64url (Mobile-safe) */
function decodeJWTPayload(token: string): Record<string, unknown> {
  // JWT usa base64url: substitui - → + e _ → /
  const b64 = token.split(".")[1]
    .replace(/-/g, "+")
    .replace(/_/g, "/")
    .padEnd(Math.ceil(token.split(".")[1].length / 4) * 4, "=");
  return JSON.parse(atob(b64));
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  token: null,
  isLoading: false,

  initFromStorage: () => {
    if (typeof window === "undefined") return;
    try {
      // Limpa dados antigos do localStorage (migração para sessionStorage)
      localStorage.removeItem("accessToken");
      localStorage.removeItem("user");
    } catch (e) {
      console.warn("[initFromStorage] erro ao limpar localStorage:", e);
    }

    const token = sessionStorage.getItem("accessToken");
    if (!token) return;
    try {
      const payload = decodeJWTPayload(token);
      const user = {
        email: (payload.email as string) ?? "",
        role: (payload.role as string) ?? "",
      };
      console.log("[initFromStorage] user:", user.email, user.role);
      sessionStorage.setItem("user", JSON.stringify(user));
      set({ token, user });
    } catch (e) {
      console.error("[initFromStorage] falhou ao decodificar token:", e);
      sessionStorage.removeItem("accessToken");
      sessionStorage.removeItem("user");
    }
  },

  login: async (email, password) => {
    set({ isLoading: true });
    try {
      const { data } = await authApi.login(email, password);
      const payload = decodeJWTPayload(data.accessToken);
      const user = {
        email: (payload.email as string) ?? "",
        role: (payload.role as string) ?? "",
      };
      sessionStorage.setItem("accessToken", data.accessToken);
      sessionStorage.setItem("user", JSON.stringify(user));
      sessionStorage.setItem("refreshToken", data.refreshToken);
      set({ token: data.accessToken, user });
    } catch (err) {
      set({ isLoading: false });
      throw err;
    } finally {
      set({ isLoading: false });
    }
  },

  logout: () => {
    authApi.logout().catch(() => {});
    sessionStorage.removeItem("accessToken");
    sessionStorage.removeItem("user");
    sessionStorage.removeItem("refreshToken");
    set({ user: null, token: null });
  },
}));

// --- Upload Store ---
interface UploadTask {
  id: string;
  name: string;
  progress: number; // 0-100
  status: "pending" | "uploading" | "done" | "error";
}

interface UploadState {
  tasks: UploadTask[];
  addTask: (task: UploadTask) => void;
  updateProgress: (id: string, progress: number, status?: UploadTask["status"]) => void;
  removeTask: (id: string) => void;
}

export const useUploadStore = create<UploadState>((set) => ({
  tasks: [],
  addTask: (task) => set((s) => ({ tasks: [...s.tasks, task] })),
  updateProgress: (id, progress, status) =>
    set((s) => ({
      tasks: s.tasks.map((t) =>
        t.id === id ? { ...t, progress, status: status ?? t.status } : t
      ),
    })),
  removeTask: (id) =>
    set((s) => ({ tasks: s.tasks.filter((t) => t.id !== id) })),
}));
