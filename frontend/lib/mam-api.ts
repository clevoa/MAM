import { api } from "./api";
import type {
  Asset,
  AssetListResponse,
  DashboardStats,
  Tag,
  Collection,
  ListAssetsParams,
  AssetStatus,
  AuditLogEntry,
} from "@/types/mam";

// --- Assets API ---
export const assetsApi = {
  /** List assets with pagination, search, filters */
  list: (params?: ListAssetsParams) =>
    api.get<AssetListResponse>("/assets", { params }),

  /** Get single asset with details */
  get: (id: string) => api.get<Asset>("/assets/" + id),

  /** Create asset manually */
  create: (data: {
    title: string;
    description?: string;
    originalFilename: string;
    fileSize: number;
    mimeType?: string;
    checksumSha256?: string;
    storagePath?: string;
  }) => api.post<Asset>("/assets", data),

  /** Update asset editorial metadata */
  update: (id: string, data: { title?: string; description?: string }) =>
    api.patch<Asset>(`/assets/${id}`, data),

  /** Soft delete asset */
  delete: (id: string) => api.delete(`/assets/${id}`),

  /** Change workflow status */
  updateStatus: (id: string, status: AssetStatus) =>
    api.patch<Asset>(`/assets/${id}/status`, { status }),

  /** Add tags to asset */
  addTags: (id: string, tagIds: string[]) =>
    api.post<Tag[]>(`/assets/${id}/tags`, { tagIds }),

  /** Remove tag from asset */
  removeTag: (id: string, tagId: string) =>
    api.delete(`/assets/${id}/tags/${tagId}`),

  /** Add asset to collection */
  addToCollection: (id: string, collectionId: string) =>
    api.post<Collection[]>(`/assets/${id}/collections`, { collectionId }),

  /** Get associated files */
  getFiles: (id: string) => api.get(`/assets/${id}/files`),

  /** Get dashboard stats */
  getStats: () => api.get<DashboardStats>("/assets/stats"),

  /** Upload a file (real upload with FormData) */
  uploadFile: (file: File, onProgress?: (pct: number) => void): Promise<Asset> => {
    const formData = new FormData();
    formData.append("file", file);

    return new Promise((resolve, reject) => {
      const token = typeof window !== "undefined" ? sessionStorage.getItem("accessToken") : "";
      const hostname = typeof window !== "undefined" ? window.location.hostname : "localhost";
      const base =
        hostname === "localhost" || hostname === "127.0.0.1"
          ? "http://localhost:3001/api/v1"
          : `${window.location.protocol}//${window.location.host}/api/v1`;

      const xhr = new XMLHttpRequest();
      xhr.open("POST", `${base}/assets/upload`);
      xhr.setRequestHeader("Authorization", `Bearer ${token}`);

      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable && onProgress) {
          onProgress(Math.round((e.loaded / e.total) * 100));
        }
      };

      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(JSON.parse(xhr.responseText));
        } else {
          reject(new Error(xhr.responseText));
        }
      };

      xhr.onerror = () => reject(new Error("Upload failed"));
      xhr.send(formData);
    });
  },

  /** Trigger media processing (ffprobe + thumbnail + proxy) */
  triggerProcessing: (id: string) =>
    api.post<{ jobId: string; assetId: string; status: string }>(`/assets/${id}/process`),

  /** Build thumbnail URL */
  getThumbnailUrl: (assetId: string) => {
    const hostname =
      typeof window !== "undefined" ? window.location.hostname : "localhost";
    const base =
      hostname === "localhost" || hostname === "127.0.0.1"
        ? "http://localhost:3001/api/v1"
        : `${window.location.protocol}//${window.location.host}/api/v1`;
    return `${base}/media-stream/${assetId}/thumbnail`;
  },

  /** Build proxy streaming URL */
  getProxyUrl: (assetId: string) => {
    const hostname =
      typeof window !== "undefined" ? window.location.hostname : "localhost";
    const base =
      hostname === "localhost" || hostname === "127.0.0.1"
        ? "http://localhost:3001/api/v1"
        : `${window.location.protocol}//${window.location.host}/api/v1`;
    return `${base}/media-stream/${assetId}/proxy`;
  },

  /** Build original file URL (for image preview) */
  getOriginalUrl: (assetId: string) => {
    const hostname =
      typeof window !== "undefined" ? window.location.hostname : "localhost";
    const base =
      hostname === "localhost" || hostname === "127.0.0.1"
        ? "http://localhost:3001/api/v1"
        : `${window.location.protocol}//${window.location.host}/api/v1`;
    return `${base}/media-stream/${assetId}/original`;
  },

  /** Capture thumbnail at a specific time (in seconds) */
  captureThumbnail: (id: string, time: number) =>
    api.post<{ success: boolean; filename: string }>(`/assets/${id}/thumbnail`, { time }),
};

// --- Tags API ---
export const mamTagsApi = {
  /** List all tags */
  list: () => api.get<Tag[]>("/tags"),

  /** Create a tag */
  create: (name: string, color?: string) =>
    api.post<Tag>("/tags", { name, color }),

  /** Update a tag */
  update: (id: string, data: { name?: string; color?: string }) =>
    api.patch<Tag>(`/tags/${id}`, data),

  /** Delete a tag */
  delete: (id: string) => api.delete(`/tags/${id}`),
};

// --- Collections API ---
export const mamCollectionsApi = {
  /** List root collections */
  list: () => api.get<Collection[]>("/collections"),

  /** Get collection with children */
  get: (id: string) => api.get<Collection>(`/collections/${id}`),

  /** Create a collection */
  create: (data: {
    name: string;
    description?: string;
    parentId?: string;
  }) => api.post<Collection>("/collections", data),

  /** Update a collection */
  update: (id: string, data: { name?: string; description?: string }) =>
    api.patch<Collection>(`/collections/${id}`, data),

  /** Delete a collection */
  delete: (id: string) => api.delete(`/collections/${id}`),
};
