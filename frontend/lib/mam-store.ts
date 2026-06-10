import { create } from "zustand";
import { assetsApi, mamTagsApi, mamCollectionsApi } from "./mam-api";
import type {
  Asset,
  Tag,
  Collection,
  DashboardStats,
  ListAssetsParams,
  AssetType,
  AssetStatus,
} from "@/types/mam";

// --- Assets Store ---
interface AssetsState {
  assets: Asset[];
  total: number;
  page: number;
  limit: number;
  loading: boolean;
  error: string | null;

  // Filters
  search: string;
  assetType: AssetType | "";
  status: AssetStatus | "";
  sortBy: string;
  sortDir: "ASC" | "DESC";

  // Actions
  setSearch: (search: string) => void;
  setAssetType: (type: AssetType | "") => void;
  setStatus: (status: AssetStatus | "") => void;
  setSortBy: (sortBy: string) => void;
  setSortDir: (sortDir: "ASC" | "DESC") => void;
  setPage: (page: number) => void;
  fetchAssets: () => Promise<void>;
}

export const useAssetsStore = create<AssetsState>((set, get) => ({
  assets: [],
  total: 0,
  page: 1,
  limit: 20,
  loading: false,
  error: null,
  search: "",
  assetType: "",
  status: "",
  sortBy: "created_at",
  sortDir: "DESC",

  setSearch: (search) => set({ search, page: 1 }),
  setAssetType: (assetType) => set({ assetType, page: 1 }),
  setStatus: (status) => set({ status, page: 1 }),
  setSortBy: (sortBy) => set({ sortBy }),
  setSortDir: (sortDir) => set({ sortDir }),
  setPage: (page) => set({ page }),

  fetchAssets: async () => {
    const state = get();
    set({ loading: true, error: null });
    try {
      const params: ListAssetsParams = {
        page: state.page,
        limit: state.limit,
        sortBy: state.sortBy,
        sortDir: state.sortDir,
      };
      if (state.search) params.search = state.search;
      if (state.assetType) params.assetType = state.assetType;
      if (state.status) params.status = state.status;

      const { data } = await assetsApi.list(params);
      set({
        assets: data.data,
        total: data.total,
        page: data.page,
        limit: data.limit,
        loading: false,
      });
    } catch (err: any) {
      set({
        loading: false,
        error: err.message || "Erro ao carregar assets",
      });
    }
  },
}));

// --- Dashboard Store ---
interface DashboardState {
  stats: DashboardStats | null;
  loading: boolean;
  fetchStats: () => Promise<void>;
}

export const useDashboardStore = create<DashboardState>((set) => ({
  stats: null,
  loading: false,

  fetchStats: async () => {
    set({ loading: true });
    try {
      const { data } = await assetsApi.getStats();
      set({ stats: data, loading: false });
    } catch {
      set({ loading: false });
    }
  },
}));

// --- Tags Store ---
interface TagsState {
  tags: Tag[];
  loading: boolean;
  fetchTags: () => Promise<void>;
}

export const useTagsStore = create<TagsState>((set) => ({
  tags: [],
  loading: false,

  fetchTags: async () => {
    set({ loading: true });
    try {
      const { data } = await mamTagsApi.list();
      set({ tags: data, loading: false });
    } catch {
      set({ loading: false });
    }
  },
}));

// --- Collections Store ---
interface CollectionsState {
  collections: Collection[];
  loading: boolean;
  fetchCollections: () => Promise<void>;
}

export const useCollectionsStore = create<CollectionsState>((set) => ({
  collections: [],
  loading: false,

  fetchCollections: async () => {
    set({ loading: true });
    try {
      const { data } = await mamCollectionsApi.list();
      set({ collections: data, loading: false });
    } catch {
      set({ loading: false });
    }
  },
}));
