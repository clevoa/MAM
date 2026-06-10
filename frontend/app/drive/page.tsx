"use client";
import { useEffect, useRef, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore, useUploadStore } from "@/lib/store";
import { foldersApi, filesApi, getSocketUrl, api } from "@/lib/api";
import { uploadFile } from "@/lib/uploader";
import io, { Socket } from "socket.io-client";

// ---- Tipos -----
interface FolderItem { id: string; name: string; children?: FolderItem[]; shared?: boolean; accessLevel?: string; updatedAt?: string; }
interface FileItem { id: string; name: string; sizeBytes: number; uploadStatus: string; contentHash?: string; lastModified?: string; }
interface PermissionItem { id: string; user: { email: string }; accessLevel: string; }

// ---- Ícones inline ----
const Icon = {
  Folder: () => (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="rgba(99,102,241,0.7)" stroke="none">
      <path d="M10 4H4a2 2 0 00-2 2v12a2 2 0 002 2h16a2 2 0 002-2V8a2 2 0 00-2-2h-8l-2-2z"/>
    </svg>
  ),
  File: () => (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--text-secondary)" strokeWidth="1.8">
      <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/>
      <polyline points="14 2 14 8 20 8"/>
    </svg>
  ),
  Video: () => (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="rgb(139,92,246)" strokeWidth="1.8">
      <rect x="2" y="2" width="20" height="20" rx="2.18" ry="2.18"/>
      <line x1="7" y1="2" x2="7" y2="22"/><line x1="17" y1="2" x2="17" y2="22"/>
      <line x1="2" y1="12" x2="22" y2="12"/><line x1="2" y1="7" x2="7" y2="7"/>
      <line x1="2" y1="17" x2="7" y2="17"/><line x1="17" y1="17" x2="22" y2="17"/>
      <line x1="17" y1="7" x2="22" y2="7"/>
    </svg>
  ),
  Audio: () => (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="rgb(14, 165, 233)" strokeWidth="1.8">
      <path d="M9 18V5l12-2v13"></path>
      <circle cx="6" cy="18" r="3"></circle>
      <circle cx="18" cy="16" r="3"></circle>
    </svg>
  ),
  Upload: () => (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
      <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/>
      <polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>
    </svg>
  ),
  NewFolder: () => (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
      <path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2z"/>
      <line x1="12" y1="11" x2="12" y2="17"/><line x1="9" y1="14" x2="15" y2="14"/>
    </svg>
  ),
  Logout: () => (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4"/>
      <polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>
    </svg>
  ),
  Download: () => (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/>
      <polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>
    </svg>
  ),
  Trash: () => (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6"/>
      <path d="M10 11v6"/><path d="M14 11v6"/>
    </svg>
  ),
  ChevronRight: () => (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
      <polyline points="9 18 15 12 9 6"/>
    </svg>
  ),
  Share: () => (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M16 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="8.5" cy="7" r="4"/><polyline points="17 8 19 10 23 6"/>
    </svg>
  ),
  Menu: () => (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
      <line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="18" x2="21" y2="18"/>
    </svg>
  ),
};

function formatBytes(b: number) {
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  if (b < 1024 ** 3) return `${(b / 1024 ** 2).toFixed(1)} MB`;
  return `${(b / 1024 ** 3).toFixed(2)} GB`;
}

function isVideo(name: string) {
  return /\.(mp4|mov|avi|mkv|webm|m4v|wmv)$/i.test(name);
}

function formatDate(dateStr?: string) {
  if (!dateStr) return "---";
  const d = new Date(dateStr);
  return d.toLocaleDateString("pt-BR") + " " + d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

function getTypeLabel(name: string, isFolder: boolean) {
  if (isFolder) return "Pasta de arquivos";
  const ext = name.split('.').pop()?.toUpperCase();
  return ext ? `Arquivo ${ext}` : "Arquivo";
}

// ---- Componente Principal ----
export default function DrivePage() {
  const router = useRouter();
  const { user, token, logout, initFromStorage } = useAuthStore();
  const { tasks } = useUploadStore();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const socketRef = useRef<Socket | null>(null);

  // UPLOADER (tipo 2): pode criar pastas e fazer upload, mas NÃO pode deletar nem baixar
  const isUploader = user?.role === 'UPLOADER';

  // displayUser: email/role para exibir. Usa useEffect (não useMemo) para evitar
  // hydration mismatch SSR/cliente. Cai no token como fallback mobile.
  const [displayEmail, setDisplayEmail] = useState("");
  const [displayRole, setDisplayRole] = useState("");

  useEffect(() => {
    if (user?.email) {
      setDisplayEmail(user.email);
      setDisplayRole(user.role ?? "");
      return;
    }
    // Fallback: decodifica do token (resolve cache/HMR no mobile)
    try {
      const t = sessionStorage.getItem("accessToken");
      if (!t) return;
      const b64 = t.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
      const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
      const p = JSON.parse(atob(padded));
      if (p?.email) { setDisplayEmail(p.email); setDisplayRole(p.role ?? ""); }
    } catch {}
  }, [user]);

  const [roots, setRoots] = useState<FolderItem[]>([]);
  const [currentFolder, setCurrentFolder] = useState<FolderItem | null>(null);
  const [files, setFiles] = useState<FileItem[]>([]);
  const [subfolders, setSubfolders] = useState<FolderItem[]>([]);
  const currentFolderRef = useRef<FolderItem | null>(null);
  const [breadcrumb, setBreadcrumb] = useState<FolderItem[]>([]);
  const [newFolderName, setNewFolderName] = useState("");
  const [showNewFolder, setShowNewFolder] = useState(false);
  const [loading, setLoading] = useState(false);
  const [selectedFileId, setSelectedFileId] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Preview de mídia na sidebar
  const [previewFile, setPreviewFile] = useState<FileItem | null>(null);
  const [previewPlaying, setPreviewPlaying] = useState(false);
  const [previewError, setPreviewError] = useState(false);
  const videoPreviewRef = useRef<HTMLVideoElement | null>(null);
  const mpegtsPlayerRef = useRef<any>(null);

  function isPreviewable(name: string) {
    return /\.(mp4|mov|webm|m4v|ts|mts|mkv|jpg|jpeg|png|gif|webp|bmp|svg|mp3|wav|ogg|m4a|aac)$/i.test(name);
  }
  function isVideoFile(name: string) {
    return /\.(mp4|mov|webm|m4v|ts|mts|mkv)$/i.test(name);
  }
  function isAudioFile(name: string) {
    return /\.(mp3|wav|ogg|m4a|aac)$/i.test(name);
  }
  function getStreamUrl(fileId: string) {
    const t = typeof window !== "undefined" ? sessionStorage.getItem("accessToken") : "";
    const hostname = typeof window !== "undefined" ? window.location.hostname : "localhost";
    const base = (hostname === "localhost" || hostname === "127.0.0.1")
      ? "http://localhost:3001/api/v1"
      : `${window.location.protocol}//${window.location.host}/api/v1`;
    return `${base}/files/${fileId}/stream?token=${t}`;
  }
  function togglePreviewPlay() {
    const v = videoPreviewRef.current;
    if (!v) return;
    if (v.paused) { v.play().catch(() => {}); setPreviewPlaying(true); }
    else          { v.pause(); setPreviewPlaying(false); }
  }
  function toggleFullscreen() {
    const v = videoPreviewRef.current;
    if (!v) return;
    if (!document.fullscreenElement) {
      if (v.requestFullscreen) {
        v.requestFullscreen();
      } else if ((v as any).webkitRequestFullscreen) {
        (v as any).webkitRequestFullscreen();
      } else if ((v as any).msRequestFullscreen) {
        (v as any).msRequestFullscreen();
      }
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen();
      }
    }
  }

  // Efeito unificado para gerenciar o carregamento de preview de vídeo/áudio e o ciclo de vida do mpegts.js
  useEffect(() => {
    // Destruir player mpegts anterior se houver
    if (mpegtsPlayerRef.current) {
      try {
        mpegtsPlayerRef.current.destroy();
      } catch (e) {
        console.error("Erro ao destruir player mpegts:", e);
      }
      mpegtsPlayerRef.current = null;
    }

    if (!previewFile) return;

    const isMpegTs = /\.(ts|mts)$/i.test(previewFile.name);
    const isVideo = isVideoFile(previewFile.name);

    if (isVideo && isMpegTs) {
      setPreviewError(false);
      setPreviewPlaying(false);
      
      let active = true;

      import("mpegts.js").then((mpegtsModule) => {
        if (!active) return;
        const mpegts = mpegtsModule.default;
        
        if (mpegts.getFeatureList().msePlayback) {
          const v = videoPreviewRef.current;
          if (!v) return;

          const player = mpegts.createPlayer({
            type: "mpegts",
            isLive: false,
            url: getStreamUrl(previewFile.id)
          });
          
          player.attachMediaElement(v);
          player.load();
          const playPromise = player.play();
          if (playPromise && typeof playPromise.then === "function") {
            playPromise
              .then(() => { if (active) setPreviewPlaying(true); })
              .catch(() => {});
          } else {
            if (active) setPreviewPlaying(true);
          }
            
          mpegtsPlayerRef.current = player;

          player.on(mpegts.Events.ERROR, () => {
            if (active) {
              setPreviewError(true);
              setPreviewPlaying(false);
            }
          });
        } else {
          setPreviewError(true);
        }
      }).catch((err) => {
        console.error("Erro ao carregar mpegts.js", err);
        if (active) setPreviewError(true);
      });

      return () => {
        active = false;
        if (mpegtsPlayerRef.current) {
          try {
            mpegtsPlayerRef.current.destroy();
          } catch {}
          mpegtsPlayerRef.current = null;
        }
      };
    } else if (isVideo || isAudioFile(previewFile.name)) {
      setPreviewError(false);
      setPreviewPlaying(false);
      
      const timer = setTimeout(() => {
        const v = videoPreviewRef.current;
        if (v) {
          v.load();
          v.play()
            .then(() => setPreviewPlaying(true))
            .catch(() => {});
        }
      }, 100);

      return () => clearTimeout(timer);
    }
  }, [previewFile]);

  function openPreview(file: FileItem) {
    if (previewFile?.id === file.id) {
      togglePreviewPlay();
    } else {
      setPreviewFile(file);
      setSelectedFileId(file.id);
    }
  }

  // Sorting
  type SortKey = "name" | "modified" | "type" | "size";
  const [sortKey, setSortKey] = useState<SortKey>("name");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");

  function handleSort(key: SortKey) {
    if (key === sortKey) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("asc");
    }
  }

  function sortFolders(list: FolderItem[]): FolderItem[] {
    return [...list].sort((a, b) => {
      let cmp = 0;
      if (sortKey === "name") cmp = a.name.localeCompare(b.name, "pt-BR", { sensitivity: "base" });
      else if (sortKey === "modified") cmp = new Date(a.updatedAt || 0).getTime() - new Date(b.updatedAt || 0).getTime();
      else if (sortKey === "type") cmp = 0; // pastas são todas iguais em tipo
      else if (sortKey === "size") cmp = 0; // pastas não têm size
      return sortDir === "asc" ? cmp : -cmp;
    });
  }

  function sortFiles(list: FileItem[]): FileItem[] {
    return [...list].sort((a, b) => {
      let cmp = 0;
      if (sortKey === "name") cmp = a.name.localeCompare(b.name, "pt-BR", { sensitivity: "base" });
      else if (sortKey === "modified") cmp = new Date(a.lastModified || 0).getTime() - new Date(b.lastModified || 0).getTime();
      else if (sortKey === "type") cmp = getTypeLabel(a.name, false).localeCompare(getTypeLabel(b.name, false));
      else if (sortKey === "size") cmp = a.sizeBytes - b.sizeBytes;
      return sortDir === "asc" ? cmp : -cmp;
    });
  }

  const sortIndicator = (key: SortKey) => {
    if (sortKey !== key) return <span style={{ opacity: 0.3, marginLeft: 3 }}>↕</span>;
    return <span style={{ marginLeft: 3, color: "var(--accent)" }}>{sortDir === "asc" ? "▲" : "▼"}</span>;
  };

  // ACL state
  const [sharingFolder, setSharingFolder] = useState<FolderItem | null>(null);
  const [folderPermissions, setFolderPermissions] = useState<PermissionItem[]>([]);

  // Mobile UI state
  const [isMobile, setIsMobile] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth < 768);
    handleResize();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  useEffect(() => {
    const handleFsChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", handleFsChange);
    return () => document.removeEventListener("fullscreenchange", handleFsChange);
  }, []);

  useEffect(() => {
    initFromStorage();
  }, []);

  // Usa ref para que os event listeners do WebSocket sempre vejam a versão mais recente
  const loadRootsRef = useRef<() => void>(() => {});
  const loadFolderRef = useRef<(f: FolderItem) => void>(() => {});

  const loadRoots = useCallback(async () => {
    try {
      const { data } = await foldersApi.getRoots();
      // Deduplica por ID para evitar duplicatas caso o backend retorne entradas repetidas
      const unique = Array.from(new Map((data as FolderItem[]).map((f: FolderItem) => [f.id, f])).values());
      console.log('[loadRoots] recebeu', unique.length, 'pasta(s) únicas');
      setRoots(unique);
    } catch (err: any) {
      console.error('[loadRoots] ERRO:', err?.response?.status, err?.message);
    }
  }, []);

  const loadFolder = useCallback(async (folder: FolderItem) => {
    setLoading(true);
    try {
      const { data } = await foldersApi.getContents(folder.id);
      const folderWithAccess = { ...folder, accessLevel: data.accessLevel };
      setCurrentFolder(folderWithAccess);
      currentFolderRef.current = folderWithAccess;
      setFiles(data.files || []);
      // Deduplica subpastas por ID para evitar duplicatas visuais durante uploads concorrentes
      const uniqueChildren = Array.from(new Map((data.children as FolderItem[] || []).map((f: FolderItem) => [f.id, f])).values()) as FolderItem[];
      setSubfolders(uniqueChildren);
      socketRef.current?.emit("JOIN_FOLDER", folder.id);
    } catch (err: any) {
      console.error('[loadFolder] ERRO:', err?.response?.status, err?.message);
    } finally { setLoading(false); }
  }, []);

  // Refresh silencioso: atualiza arquivos sem spinner (não interrompe preview de vídeo)
  const silentRefresh = useCallback(async (folder: FolderItem) => {
    try {
      const { data } = await foldersApi.getContents(folder.id);
      setFiles(data.files || []);
      const uniqueChildren = Array.from(new Map((data.children as FolderItem[] || []).map((f: FolderItem) => [f.id, f])).values()) as FolderItem[];
      setSubfolders(uniqueChildren);
    } catch {}
  }, []);
  const silentRefreshRef = useRef<(f: FolderItem) => void>(() => {});
  useEffect(() => { silentRefreshRef.current = silentRefresh; }, [silentRefresh]);

  // Atualiza refs sempre que as funções mudam (garantia de closure atualizado)
  useEffect(() => { loadRootsRef.current = loadRoots; }, [loadRoots]);
  useEffect(() => { loadFolderRef.current = loadFolder; }, [loadFolder]);

  const processDataTransferRef = useRef<(dt: DataTransfer) => Promise<void>>(async () => {});
  useEffect(() => {
    processDataTransferRef.current = processDataTransfer;
  }, [currentFolder, subfolders]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!token) { router.replace("/login"); return; }
    loadRoots();
    const socketUrl = getSocketUrl();
    const socket = io(socketUrl, {
      auth: { token },
      path: "/socket.io",
      transports: ["polling"],   // polling HTTP funciona pelo proxy Next.js; websocket não faz upgrade no dev
    });
    socketRef.current = socket;
    // Usa refs para evitar closure stale nos listeners
    socket.on("FILE_ADDED",   () => currentFolderRef.current ? loadFolderRef.current(currentFolderRef.current) : loadRootsRef.current());
    socket.on("FILE_UPDATED", () => currentFolderRef.current ? loadFolderRef.current(currentFolderRef.current) : loadRootsRef.current());
    socket.on("FILE_DELETED", () => currentFolderRef.current ? loadFolderRef.current(currentFolderRef.current) : loadRootsRef.current());
    // Full re-render when the backend reconcile completes on startup
    socket.on("RESCAN_COMPLETE", () => {
      loadRootsRef.current();
      if (currentFolderRef.current) loadFolderRef.current(currentFolderRef.current);
    });
    // Ao reconectar (ex: backend reiniciado), reentrar na room da pasta atual
    socket.on("connect", () => {
      if (currentFolderRef.current) {
        socket.emit("JOIN_FOLDER", currentFolderRef.current.id);
      }
    });

    // Fallback: auto-refresh silencioso a cada 10s para capturar mudanças que o WebSocket/Chokidar posam perder
    const refreshInterval = setInterval(() => {
      if (currentFolderRef.current) {
        silentRefreshRef.current(currentFolderRef.current);
      } else {
        // Se estiver na raiz, recarrega as raízes silenciosamente
        loadRootsRef.current();
      }
    }, 10000);

    return () => { socket.disconnect(); clearInterval(refreshInterval); };
  }, [token, loadRoots]); // eslint-disable-line react-hooks/exhaustive-deps

  // Drag and drop global do window para interceptar drops em qualquer lugar da tela
  useEffect(() => {
    let dragCounter = 0;

    const handleDragEnter = (e: DragEvent) => {
      e.preventDefault();
      dragCounter++;
      if (dragCounter === 1) {
        setIsDragOver(true);
      }
    };

    const handleDragLeave = (e: DragEvent) => {
      e.preventDefault();
      dragCounter--;
      if (dragCounter === 0) {
        setIsDragOver(false);
      }
    };

    const handleDragOver = (e: DragEvent) => {
      e.preventDefault();
    };

    const handleDropGlobal = (e: DragEvent) => {
      e.preventDefault();
      dragCounter = 0;
      setIsDragOver(false);
      
      if (e.dataTransfer) {
        processDataTransferRef.current(e.dataTransfer);
      }
    };

    window.addEventListener("dragenter", handleDragEnter);
    window.addEventListener("dragleave", handleDragLeave);
    window.addEventListener("dragover", handleDragOver);
    window.addEventListener("drop", handleDropGlobal);

    return () => {
      window.removeEventListener("dragenter", handleDragEnter);
      window.removeEventListener("dragleave", handleDragLeave);
      window.removeEventListener("dragover", handleDragOver);
      window.removeEventListener("drop", handleDropGlobal);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function openSharing(folder: FolderItem) {
    setSharingFolder(folder);
    try {
      const { data } = await api.get(`/permissions/${folder.id}`);
      setFolderPermissions(data);
    } catch (err: any) {
       if (err.response?.status === 403) alert("Apenas administradores podem gerenciar permissões.");
    }
  }

  async function grantAccess(email: string, level: string) {
    if (!sharingFolder) return;
    try {
      await api.post("/permissions", { folderId: sharingFolder.id, userEmail: email, level });
      openSharing(sharingFolder);
    } catch (err: any) {
      alert(err.response?.data?.message || "Erro ao conceder acesso");
    }
  }

  async function revokeAccess(permId: string) {
    try {
      await api.delete(`/permissions/${permId}`);
      sharingFolder && openSharing(sharingFolder);
    } catch {}
  }

  function navigateFolder(folder: FolderItem) {
    setBreadcrumb((prev) => {
      const idx = prev.findIndex((f) => f.id === folder.id);
      if (idx >= 0) return prev.slice(0, idx + 1);
      return [...prev, folder];
    });
    loadFolder(folder);
  }

  function navigateBreadcrumb(idx: number) {
    if (idx === -1) {
       setBreadcrumb([]);
       setCurrentFolder(null);
       currentFolderRef.current = null;
       loadRoots();
       return;
    }
    const target = breadcrumb[idx];
    setBreadcrumb((prev) => prev.slice(0, idx + 1));
    loadFolder(target);
  }

  async function createFolder() {
    if (!newFolderName.trim()) return;
    await foldersApi.create(newFolderName.trim(), currentFolder?.id);
    setNewFolderName("");
    setShowNewFolder(false);
    currentFolder ? loadFolder(currentFolder) : loadRoots();
  }

  async function handleUpload(fileList: FileList | null) {
    if (!fileList || !currentFolder) return;
    for (const file of Array.from(fileList)) {
      uploadFile(file, currentFolder.id)
        .then(() => loadFolder(currentFolder))
        .catch((err) => console.error("Erro no upload do arquivo:", err));
    }
  }

  async function processDataTransfer(dataTransfer: DataTransfer) {
    // 1. Extração Síncrona IMEDIATA para evitar que o navegador limpe o DataTransfer devido à segurança do HTML5
    const entries: any[] = [];
    let filesCopy: File[] = [];
    
    try {
      if (dataTransfer && dataTransfer.items) {
        for (let i = 0; i < dataTransfer.items.length; i++) {
          const item = dataTransfer.items[i];
          if (item.kind === "file") {
            const entry = typeof item.webkitGetAsEntry === "function" ? item.webkitGetAsEntry() : null;
            if (entry) {
              entries.push(entry);
            }
          }
        }
      }
      if (dataTransfer && dataTransfer.files) {
        filesCopy = Array.from(dataTransfer.files);
      }
    } catch (err) {
      console.error("[processDataTransfer] Erro ao extrair itens síncronos:", err);
    }

    if (!currentFolder) {
      console.warn("[processDataTransfer] Nenhuma pasta selecionada. Ignorando drop.");
      return;
    }

    const filesToUpload: Array<{ file: File; relPath: string }> = [];

    // Função recursiva para ler as entradas do FileSystem (arquivos e pastas)
    const parseEntry = async (entry: any, path = ""): Promise<void> => {
      try {
        if (entry.isFile) {
          const file = await new Promise<File>((resolve, reject) => entry.file(resolve, reject));
          console.log(`[processDataTransfer] Arquivo encontrado: ${file.name} (caminho: ${path})`);
          filesToUpload.push({ file, relPath: path });
        } else if (entry.isDirectory) {
          console.log(`[processDataTransfer] Pasta encontrada: ${entry.name} (lendo subpastas...)`);
          const dirReader = entry.createReader();
          const readEntries = () => new Promise<any[]>((resolve, reject) => dirReader.readEntries(resolve, reject));
          
          let entriesList = await readEntries();
          const allEntries = [];
          while (entriesList.length > 0) {
            allEntries.push(...entriesList);
            entriesList = await readEntries();
          }
          
          const newPath = path ? `${path}/${entry.name}` : entry.name;
          for (const childEntry of allEntries) {
            await parseEntry(childEntry, newPath);
          }
        }
      } catch (err) {
        console.error(`[processDataTransfer] Erro ao ler entrada do sistema de arquivos (${entry.name}):`, err);
      }
    };

    try {
      const promises = [];
      for (const entry of entries) {
        promises.push(parseEntry(entry));
      }

      if (promises.length > 0) {
        await Promise.all(promises);
      }
      
      console.log(`[processDataTransfer] Mapeamento concluído. Total de arquivos a enviar: ${filesToUpload.length}`);

      if (filesToUpload.length === 0) {
        console.warn("[processDataTransfer] Nenhum arquivo mapeado recursivamente. Tentando fallback síncrono.");
        if (filesCopy.length > 0) {
          for (const file of filesCopy) {
            uploadFile(file, currentFolder.id)
              .then(() => loadFolder(currentFolder))
              .catch((err) => console.error("Erro no upload de fallback:", err));
          }
        } else {
          console.log("[processDataTransfer] Nenhum arquivo legível encontrado.");
        }
        return;
      }

      // Cache local de pastas criadas nesta sessão para evitar duplicações
      const folderCache: Record<string, string> = {};

      // Garante que a árvore de diretórios exista no servidor, criando-a nível por nível
      const ensureFolderIdForPath = async (relPath: string, rootFolder: any): Promise<string> => {
        if (!relPath) return rootFolder.id;
        
        const parts = relPath.split("/");
        let currentParentId = rootFolder.id;
        
        for (let i = 0; i < parts.length; i++) {
          const part = parts[i];
          if (!part) continue;
          const cacheKey = `${currentParentId}/${part}`;
          
          if (folderCache[cacheKey]) {
            currentParentId = folderCache[cacheKey];
          } else {
            let foundId = "";
            // Verifica se já existia na renderização inicial do Mestre (busca no state local e nas refs de children)
            if (i === 0) {
              const existing = (subfolders || []).find((c: any) => c.name === part && !c.isDeleted) ||
                               (rootFolder.children || []).find((c: any) => c.name === part && !c.isDeleted);
              if (existing) foundId = existing.id;
            }
            
            if (foundId) {
              folderCache[cacheKey] = foundId;
              currentParentId = foundId;
            } else {
              console.log(`[processDataTransfer] Criando pasta no servidor: ${part} (pai: ${currentParentId})`);
              const { data: newFolder } = await foldersApi.create(part, currentParentId);
              folderCache[cacheKey] = newFolder.id;
              currentParentId = newFolder.id;
            }
          }
        }
        return currentParentId;
      };

      // Executa o upload sequencial e robusto de todos os arquivos nos seus destinos corretos
      for (const { file, relPath } of filesToUpload) {
        try {
          console.log(`[processDataTransfer] Iniciando upload: ${file.name}`);
          const targetFolderId = await ensureFolderIdForPath(relPath, currentFolder);
          await uploadFile(file, targetFolderId);
          console.log(`[processDataTransfer] Upload completo: ${file.name}`);
          // Não recarrega a pasta após CADA arquivo para evitar refreshes rápidos e duplicatas visuais
        } catch (err) {
          console.error(`[processDataTransfer] Erro no upload do arquivo (${file.name}):`, err);
        }
      }

      console.log("[processDataTransfer] Todos os uploads concluídos.");
      // Recarrega a pasta uma única vez ao final de todos os uploads
      loadFolder(currentFolder);

    } catch (globalErr) {
      console.error("[processDataTransfer] Erro crítico no processador de drop:", globalErr);
      alert("Ocorreu um erro ao processar o envio de arquivos.");
    }
  }

  async function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setIsDragOver(false);
    await processDataTransfer(e.dataTransfer);
  }

  function downloadFile(file: FileItem) {
    window.open(filesApi.downloadUrl(file.id), "_blank");
  }

  function downloadFolderZip(folder: FolderItem) {
    window.open(foldersApi.downloadUrl(folder.id), "_blank");
  }

  async function deleteFile(file: FileItem) {
    if (!confirm(`Deletar "${file.name}"?`)) return;
    try {
      await filesApi.delete(file.id);
    } catch (err: any) {
      console.error('[deleteFile] ERRO:', err?.response?.status, err?.message);
      alert(`Erro ao deletar "${file.name}": ${err?.response?.data?.message || err?.message || 'Falha de rede'}`);
    } finally {
      currentFolder && loadFolder(currentFolder);
    }
  }

  async function deleteFolder(folder: FolderItem) {
    if (!confirm(`Deletar a pasta "${folder.name}" e todo seu conteúdo?`)) return;
    try {
      await foldersApi.delete(folder.id);
    } catch (err: any) {
      console.error('[deleteFolder] ERRO:', err?.response?.status, err?.message);
      alert(`Erro ao deletar pasta "${folder.name}": ${err?.response?.data?.message || err?.message || 'Falha de rede'}`);
    } finally {
      currentFolder ? loadFolder(currentFolder) : loadRoots();
    }
  }


  const activeUploads = tasks.filter((t) => t.status === "uploading");

  const gridCols = isMobile ? "1fr 90px" : "1fr 180px 140px 100px 110px";

  return (
    <div style={{ display: "flex", height: "100vh", overflow: "hidden", position: "relative" }}>
      {/* Overlay mobile */}
      {isMobile && sidebarOpen && (
        <div 
          onClick={() => setSidebarOpen(false)}
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 1400 }} 
        />
      )}

      {/* ---- SIDEBAR ---- */}
      <aside style={{
        width: 250, background: "var(--bg-secondary)", borderRight: "1px solid var(--border)",
        display: "flex", flexDirection: "column", flexShrink: 0,
        position: isMobile ? "fixed" : "relative",
        left: isMobile && !sidebarOpen ? -260 : 0,
        zIndex: 1500, height: "100%", transition: "left 0.3s ease",
        boxShadow: isMobile && sidebarOpen ? "10px 0 30px rgba(0,0,0,0.5)" : "none",
      }}>
        {/* Logo */}
        <div style={{ padding: "1.25rem 1.25rem 1rem", borderBottom: "1px solid var(--border)" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{
              width: 32, height: 32, background: "var(--accent)", borderRadius: 8,
              display: "flex", alignItems: "center", justifyContent: "center",
              boxShadow: "0 4px 12px rgba(99,102,241,0.4)",
            }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5">
                <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/>
                <polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>
              </svg>
            </div>
            <span style={{ fontWeight: 700, fontSize: "1rem", color: "var(--text-primary)" }}>MAM <span style={{ color: "var(--accent)" }}>10</span></span>
          </div>
        </div>

        {/* Nav raiz */}
        <div style={{ flex: 1, overflowY: "auto", padding: "0.75rem 0.5rem" }}>
          <p style={{ fontSize: "0.7rem", color: "var(--text-muted)", padding: "0 0.75rem", marginBottom: 6, letterSpacing: "0.08em", textTransform: "uppercase" }}>
            Minhas Pastas
          </p>
          {roots.map((folder) => (
            <div
              key={folder.id}
              className="file-item"
              onClick={() => navigateFolder(folder)}
              style={{ color: currentFolder?.id === folder.id ? "var(--accent-hover)" : "var(--text-secondary)", justifyContent: "space-between" }}
            >
              <div style={{ display: "flex", gap: 8, alignItems: "center", overflow: "hidden" }}>
                <Icon.Folder />
                <span style={{ fontSize: "0.875rem", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                   {folder.shared && "🤝 "}{folder.name}
                </span>
              </div>
              <div style={{ display: "flex" }}>
                {!folder.shared && !isUploader && (
                  <button onClick={(e) => { e.stopPropagation(); openSharing(folder); }}
                    className="icon-btn" title="Compartilhar">
                    <Icon.Share />
                  </button>
                )}
                {!isUploader && (
                  <button onClick={(e) => { e.stopPropagation(); deleteFolder(folder); }}
                    className="icon-btn-danger" title="Deletar Pasta">
                    <Icon.Trash />
                  </button>
                )}
              </div>
            </div>
          ))}
          <style jsx global>{`
            .icon-btn { 
              background: none; border: none; cursor: pointer; color: var(--text-muted); 
              padding: 4px; border-radius: 6px; transition: all 0.2s; display: flex; align-items: center;
              min-width: 28px; justify-content: center;
            }
            .icon-btn:hover { color: var(--accent); background: var(--bg-hover); }
            .icon-btn-danger { 
              background: none; border: none; cursor: pointer; color: var(--text-muted); 
              padding: 4px; border-radius: 6px; transition: all 0.2s; display: flex; align-items: center;
              min-width: 28px; justify-content: center;
            }
            .icon-btn-danger:hover { color: #ef4444; background: rgba(239, 68, 68, 0.1); }
          `}</style>
          {roots.length === 0 && (
            <p style={{ fontSize: "0.8rem", color: "var(--text-muted)", padding: "0.5rem 0.75rem" }}>Nenhuma pasta</p>
          )}
        </div>

        {/* Preview de mídia — aparece acima do Admin Nav quando há mídia selecionada */}
        {previewFile && isPreviewable(previewFile.name) && (
          <div style={{ borderTop: "1px solid var(--border)", background: "var(--bg-card)", padding: "0.6rem 0.75rem" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "0.4rem" }}>
              <span style={{ fontSize: "0.7rem", color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.06em", fontWeight: 600 }}>Preview</span>
              <button onClick={() => { setPreviewFile(null); setPreviewPlaying(false); }}
                style={{ background: "none", border: "none", cursor: "pointer", color: "var(--text-muted)", fontSize: "0.9rem", lineHeight: 1, padding: "2px 4px" }} title="Fechar preview">✕</button>
            </div>
            {isVideoFile(previewFile.name) ? (
              <div onClick={!previewError ? togglePreviewPlay : undefined}
                onDoubleClick={!previewError ? toggleFullscreen : undefined}
                style={{ position: "relative", cursor: previewError ? "default" : "pointer", borderRadius: 8, overflow: "hidden", background: "#000", lineHeight: 0, minHeight: 60 }}>
                {previewError ? (
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: 80, gap: 6 }}>
                    <span style={{ fontSize: "1.4rem" }}>⚠️</span>
                    <span style={{ fontSize: "0.7rem", color: "#aaa", textAlign: "center", lineHeight: 1.4, padding: "0 8px" }}>Formato não suportado pelo browser</span>
                  </div>
                ) : (
                  <video ref={videoPreviewRef}
                    src={/\.(ts|mts)$/i.test(previewFile.name) ? undefined : getStreamUrl(previewFile.id)}
                    style={{ width: "100%", display: "block", borderRadius: 8, maxHeight: 150, objectFit: "contain" }}
                    onEnded={() => setPreviewPlaying(false)} onPause={() => setPreviewPlaying(false)}
                    onPlay={() => setPreviewPlaying(true)}
                    onError={() => {
                      if (/\.(ts|mts)$/i.test(previewFile.name)) return;
                      setPreviewError(true);
                      setPreviewPlaying(false);
                    }}
                    playsInline controls={isFullscreen} />
                )}
                {!previewError && (
                  <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center",
                    opacity: previewPlaying ? 0 : 1, transition: "opacity 0.2s", background: "rgba(0,0,0,0.35)" }}>
                    <svg width="32" height="32" viewBox="0 0 24 24" fill="white" opacity="0.9"><polygon points="5 3 19 12 5 21 5 3" /></svg>
                  </div>
                )}
              </div>
            ) : isAudioFile(previewFile.name) ? (
              <div 
                onDoubleClick={!previewError ? toggleFullscreen : undefined}
                style={{ background: "#111", padding: "16px", borderRadius: 8, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: 80, cursor: previewError ? "default" : "pointer" }}
              >
                <div style={{ padding: 12, borderRadius: "50%", background: "rgba(14, 165, 233, 0.1)", marginBottom: 12 }}>
                  <Icon.Audio />
                </div>
                {previewError ? (
                  <span style={{ fontSize: "0.7rem", color: "#aaa", marginTop: 8 }}>Formato não suportado</span>
                ) : (
                  <video ref={videoPreviewRef} src={getStreamUrl(previewFile.id)}
                    style={{ width: "100%", height: 36, background: "transparent" }}
                    onEnded={() => setPreviewPlaying(false)} onPause={() => setPreviewPlaying(false)}
                    onPlay={() => setPreviewPlaying(true)} onError={() => { setPreviewError(true); setPreviewPlaying(false); }}
                    controls />
                )}
              </div>
            ) : (
              <img src={getStreamUrl(previewFile.id)} alt={previewFile.name}
                style={{ width: "100%", borderRadius: 8, maxHeight: 160, objectFit: "contain", background: "#111" }} />
            )}
            <p style={{ fontSize: "0.68rem", color: "var(--text-muted)", marginTop: 4, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{previewFile.name}</p>
          </div>
        )}

        {/* Admin Nav */}
        {user?.role === 'ADMIN' && (
          <div style={{ padding: "0.5rem 0.5rem 0.5rem 0.5rem", borderTop: "1px solid var(--border)" }}>
            <div
              className="file-item"
              onClick={() => router.push("/drive/users")}
              style={{ color: "var(--text-secondary)", display: "flex", alignItems: "center", gap: 10, cursor: "pointer", padding: "0.5rem", borderRadius: 8 }}
            >
              <span>👥</span>
              <span style={{ fontSize: "0.875rem", fontWeight: 500 }}>Gerenciar Usuários</span>
            </div>
            <div
              className="file-item"
              onClick={async () => {
                const el = document.getElementById("rescan-btn");
                if (el) el.textContent = "Escaneando...";
                try {
                  const { data } = await api.post("/watcher/rescan");
                  loadRoots();
                  if (currentFolder) loadFolder(currentFolder);
                  if (el) el.textContent = `✓ ${data.foldersAdded}p ${data.filesAdded}a`;
                  setTimeout(() => { if (el) el.textContent = "🔍 Escanear Disco"; }, 3000);
                } catch {
                  if (el) el.textContent = "Erro!";
                  setTimeout(() => { if (el) el.textContent = "🔍 Escanear Disco"; }, 2000);
                }
              }}
              style={{ color: "var(--text-secondary)", display: "flex", alignItems: "center", gap: 10, cursor: "pointer", padding: "0.5rem", borderRadius: 8 }}
            >
              <span id="rescan-btn" style={{ fontSize: "0.875rem", fontWeight: 500 }}>🔍 Escanear Disco</span>
            </div>
          </div>
        )}

        {/* User */}
        <div style={{ padding: "0.75rem 1rem", borderTop: "1px solid var(--border)", display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{
            width: 32, height: 32, borderRadius: "50%", background: "var(--accent)",
            display: "flex", alignItems: "center", justifyContent: "center",
            fontSize: "0.8rem", fontWeight: 700, color: "white", flexShrink: 0,
          }}>
            {displayEmail ? displayEmail.charAt(0).toUpperCase() : "?"}
          </div>
          <div style={{ flex: 1, minWidth: 0, overflow: "hidden" }}>
            <p style={{ fontSize: "0.78rem", color: "var(--text-primary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", margin: 0 }}>
              {displayEmail || "—"}
            </p>
            <p style={{ fontSize: "0.68rem", color: "var(--text-muted)", margin: 0 }}>
              {displayRole || "—"}
            </p>
          </div>
          <button onClick={() => { logout(); router.replace("/login"); }} style={{ background: "none", border: "none", cursor: "pointer", color: "var(--text-muted)", padding: 4, flexShrink: 0 }} title="Sair">
            <Icon.Logout />
          </button>
        </div>
      </aside>

      {/* ---- MAIN ---- */}
      <main style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
        {/* Topbar */}
        <div style={{
          padding: isMobile ? "0.75rem 1rem" : "0.85rem 1.5rem", borderBottom: "1px solid var(--border)",
          display: "flex", alignItems: "center", justifyContent: "space-between",
          background: "var(--bg-secondary)", gap: 10,
        }}>
          {/* Breadcrumb + Menu */}
          <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0, overflow: "hidden" }}>
             {isMobile && (
               <button onClick={() => setSidebarOpen(true)} className="icon-btn" style={{ marginRight: 4 }}>
                 <Icon.Menu />
               </button>
             )}
            <button onClick={() => { setBreadcrumb([]); setCurrentFolder(null); currentFolderRef.current = null; loadRoots(); }}
              style={{ background: "none", border: "none", cursor: "pointer", color: "var(--text-secondary)", fontSize: "0.875rem", whiteSpace: "nowrap" }}>
              Início
            </button>
            {breadcrumb.map((f, i) => (
              <div key={f.id} style={{ display: "flex", alignItems: "center", gap: 4, minWidth: 0, overflow: "hidden" }}>
                <span style={{ color: "var(--text-muted)", flexShrink: 0 }}><Icon.ChevronRight /></span>
                <button onClick={() => navigateBreadcrumb(i)}
                  style={{ background: "none", border: "none", cursor: "pointer", color: i === breadcrumb.length - 1 ? "var(--text-primary)" : "var(--text-secondary)", fontSize: "0.875rem", fontWeight: i === breadcrumb.length - 1 ? 600 : 400, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {f.name}
                </button>
              </div>
            ))}
          </div>

          {/* Actions */}
          <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
            {(currentFolder?.accessLevel === "ADMIN" || currentFolder?.accessLevel === "WRITE" || !currentFolder) && (
              <>
                <input ref={fileInputRef} type="file" multiple style={{ display: "none" }} id="file-upload-input"
                  onChange={(e) => handleUpload(e.target.files)} />
                <button className="icon-btn" onClick={() => setShowNewFolder(!showNewFolder)} id="new-folder-btn" title="Nova Pasta" style={{ border: "1px solid var(--border)", padding: "6px" }}>
                  <Icon.NewFolder />
                </button>
                {currentFolder && (
                   <button className="icon-btn" onClick={() => fileInputRef.current?.click()} id="upload-btn" title="Upload" style={{ border: "1px solid var(--border)", padding: "6px", background: "var(--accent)", color: "white" }}>
                      <Icon.Upload />
                   </button>
                )}
              </>
            )}
          </div>
        </div>

        {/* New folder input */}
        {showNewFolder && (
          <div style={{ padding: "0.75rem 1.5rem", background: "var(--bg-card)", borderBottom: "1px solid var(--border)", display: "flex", gap: 8 }}>
            <input
              className="input"
              style={{ maxWidth: 280 }}
              placeholder="Nome da pasta..."
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && createFolder()}
              autoFocus
              id="new-folder-input"
            />
            <button className="btn-primary" onClick={createFolder} id="create-folder-btn">Criar</button>
            <button className="btn-ghost" onClick={() => setShowNewFolder(false)}>Cancelar</button>
          </div>
        )}

        {/* File area + drag */}
        <div
          style={{ flex: 1, overflowY: "auto", padding: "1.5rem" }}
        >
          {isDragOver && (
            <div style={{
              position: "fixed", inset: 0, background: "rgba(99,102,241,0.12)",
              border: "2px dashed var(--accent)", zIndex: 50, display: "flex",
              alignItems: "center", justifyContent: "center", pointerEvents: "none",
            }}>
              <p style={{ fontSize: "1.5rem", fontWeight: 700, color: "var(--accent)" }}>Solte para fazer upload</p>
            </div>
          )}

          {loading && (
            <div style={{ display: "flex", justifyContent: "center", padding: "3rem" }}>
              <div style={{ width: 32, height: 32, border: "2px solid var(--accent)", borderTopColor: "transparent", borderRadius: "50%", animation: "spin-slow 0.8s linear infinite" }} />
            </div>
          )}

          {!loading && !currentFolder && (
            <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
              {/* Header clicável */}
              <div style={{
                display: "grid", gridTemplateColumns: gridCols,
                padding: "0.5rem 1rem", color: "var(--text-muted)", fontSize: "0.74rem",
                textTransform: "uppercase", letterSpacing: "0.05em", fontWeight: 600,
                borderBottom: "1px solid var(--border)", marginBottom: "0.5rem"
              }}>
                <div onClick={() => handleSort("name")} style={{ cursor: "pointer", userSelect: "none" }}>Nome{sortIndicator("name")}</div>
                {!isMobile && (
                  <>
                    <div onClick={() => handleSort("modified")} style={{ cursor: "pointer", userSelect: "none" }}>Modificado{sortIndicator("modified")}</div>
                    <div onClick={() => handleSort("type")} style={{ cursor: "pointer", userSelect: "none" }}>Tipo{sortIndicator("type")}</div>
                    <div onClick={() => handleSort("size")} style={{ cursor: "pointer", userSelect: "none" }}>Tamanho{sortIndicator("size")}</div>
                  </>
                )}
                <div style={{ textAlign: "right" }}>Ações</div>
              </div>

              {sortFolders(roots).map((f) => (
                <div key={f.id} className="file-item fade-in-up" onClick={() => navigateFolder(f)} style={{ display: "grid", gridTemplateColumns: gridCols, alignItems: "center" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                    <Icon.Folder />
                    <span style={{ fontSize: "0.875rem", fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.name}</span>
                  </div>
                  {!isMobile && (
                    <>
                      <div style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>{formatDate(f.updatedAt)}</div>
                      <div style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>{getTypeLabel(f.name, true)}</div>
                      <div style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>---</div>
                    </>
                  )}
                  <div style={{ display: "flex", justifyContent: "flex-end", gap: 4 }}>
                    {!isUploader && (
                      <button onClick={(e) => { e.stopPropagation(); downloadFolderZip(f); }} className="icon-btn" title="Download"><Icon.Download /></button>
                    )}
                    {!f.shared && !isUploader && (
                      <button onClick={(e) => { e.stopPropagation(); openSharing(f); }} className="icon-btn" title="Compartilhar"><Icon.Share /></button>
                    )}
                    {!isUploader && (
                      <button onClick={(e) => { e.stopPropagation(); deleteFolder(f); }} className="icon-btn-danger" title="Deletar"><Icon.Trash /></button>
                    )}
                  </div>
                </div>
              ))}
              {roots.length === 0 && (
                <div style={{ textAlign: "center", padding: "3rem", color: "var(--text-muted)" }}>
                   Nenhuma pasta raiz encontrada.
                </div>
              )}
            </div>
          )}

          {!loading && currentFolder && (
            <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
              {/* Header clicável */}
              <div style={{
                display: "grid", gridTemplateColumns: gridCols,
                padding: "0.5rem 1rem", color: "var(--text-muted)", fontSize: "0.74rem",
                textTransform: "uppercase", letterSpacing: "0.05em", fontWeight: 600,
                borderBottom: "1px solid var(--border)", marginBottom: "0.5rem"
              }}>
                <div onClick={() => handleSort("name")} style={{ cursor: "pointer", userSelect: "none" }}>Nome{sortIndicator("name")}</div>
                {!isMobile && (
                  <>
                    <div onClick={() => handleSort("modified")} style={{ cursor: "pointer", userSelect: "none" }}>Modificado{sortIndicator("modified")}</div>
                    <div onClick={() => handleSort("type")} style={{ cursor: "pointer", userSelect: "none" }}>Tipo{sortIndicator("type")}</div>
                    <div onClick={() => handleSort("size")} style={{ cursor: "pointer", userSelect: "none" }}>Tamanho{sortIndicator("size")}</div>
                  </>
                )}
                <div style={{ textAlign: "right" }}>Ações</div>
              </div>

              {/* Subpastas (sempre antes dos arquivos) */}
              {sortFolders(subfolders).map((f) => (
                <div key={f.id} className="file-item fade-in-up" onClick={() => navigateFolder(f)} style={{ display: "grid", gridTemplateColumns: gridCols, alignItems: "center" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                    <Icon.Folder />
                    <span style={{ fontSize: "0.875rem", fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.name}</span>
                  </div>
                  {!isMobile && (
                    <>
                      <div style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>{formatDate(f.updatedAt)}</div>
                      <div style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>{getTypeLabel(f.name, true)}</div>
                      <div style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>---</div>
                    </>
                  )}
                  <div style={{ display: "flex", justifyContent: "flex-end", gap: 4 }}>
                    {!isUploader && (
                      <button onClick={(e) => { e.stopPropagation(); downloadFolderZip(f); }} className="icon-btn" title="Download"><Icon.Download /></button>
                    )}
                    {(currentFolder?.accessLevel === "ADMIN" || !currentFolder) && !f.shared && !isUploader && (
                      <button onClick={(e) => { e.stopPropagation(); openSharing(f); }} className="icon-btn" title="Compartilhar"><Icon.Share /></button>
                    )}
                    {(currentFolder?.accessLevel === "ADMIN" || currentFolder?.accessLevel === "WRITE") && !isUploader && (
                      <button onClick={(e) => { e.stopPropagation(); deleteFolder(f); }} className="icon-btn-danger" title="Deletar Pasta"><Icon.Trash /></button>
                    )}
                  </div>
                </div>
              ))}

              {/* Arquivos */}
              {sortFiles(files.filter(f => f.uploadStatus === "COMPLETE")).map((file) => (
                <div key={file.id} className={`file-item fade-in-up ${selectedFileId === file.id ? "selected" : ""}`}
                  onClick={() => {
                    if (isPreviewable(file.name)) { openPreview(file); }
                    else { setSelectedFileId(file.id === selectedFileId ? null : file.id); }
                  }}
                  style={{ display: "grid", gridTemplateColumns: gridCols, alignItems: "center" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                    {isVideo(file.name) ? <Icon.Video /> : isAudioFile(file.name) ? <Icon.Audio /> : <Icon.File />}
                    <span style={{ fontSize: "0.875rem", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{file.name}</span>
                  </div>
                  {!isMobile && (
                    <>
                      <div style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>{formatDate(file.lastModified)}</div>
                      <div style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>{getTypeLabel(file.name, false)}</div>
                      <div style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>{formatBytes(file.sizeBytes)}</div>
                    </>
                  )}
                  <div style={{ display: "flex", justifyContent: "flex-end", gap: 4 }}>
                    {isPreviewable(file.name) && (
                      <button onClick={(e) => { e.stopPropagation(); openPreview(file); }} className="icon-btn"
                        title={isVideoFile(file.name) || isAudioFile(file.name) ? "Preview / Play" : "Preview imagem"}
                        style={{ fontSize: "0.75rem", padding: "3px 6px" }}>
                        {isVideoFile(file.name) || isAudioFile(file.name) ? "▶" : "🖼"}
                      </button>
                    )}
                    {!isUploader && (
                      <button onClick={(e) => { e.stopPropagation(); downloadFile(file); }} className="icon-btn" title="Download"><Icon.Download /></button>
                    )}
                    {(currentFolder?.accessLevel === "ADMIN" || currentFolder?.accessLevel === "WRITE") && !isUploader && (
                      <button onClick={(e) => { e.stopPropagation(); deleteFile(file); }} className="icon-btn-danger" title="Deletar"><Icon.Trash /></button>
                    )}
                  </div>
                </div>
              ))}

              {subfolders.length === 0 && files.filter(f => f.uploadStatus === "COMPLETE").length === 0 && (
                <div style={{ textAlign: "center", padding: "4rem 2rem", color: "var(--text-muted)" }}>
                  <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1" style={{ margin: "0 auto 1rem", opacity: 0.4 }}>
                    <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/>
                    <polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>
                  </svg>
                  <p style={{ fontSize: "0.9rem" }}>Pasta vazia</p>
                  <p style={{ fontSize: "0.8rem", marginTop: 6 }}>Arraste arquivos ou clique em Upload</p>
                </div>
              )}
            </div>
          )}
        </div>
      </main>

      {/* ---- UPLOAD PROGRESS PANEL ---- */}
      {activeUploads.length > 0 && (
        <div style={{
          position: "fixed", bottom: "1rem", right: "1rem", width: 320,
          background: "var(--bg-card)", border: "1px solid var(--border)",
          borderRadius: 12, padding: "1rem", zIndex: 1000,
          boxShadow: "0 8px 32px rgba(0,0,0,0.5)",
        }}>
          <p style={{ fontSize: "0.8rem", fontWeight: 600, marginBottom: "0.75rem", color: "var(--text-secondary)" }}>
            Enviando {activeUploads.length} arquivo(s)…
          </p>
          {tasks.map((task) => (
            <div key={task.id} style={{ marginBottom: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                <span style={{ fontSize: "0.78rem", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "70%" }}>{task.name}</span>
                <span style={{ fontSize: "0.78rem", color: "var(--accent)" }}>{task.progress}%</span>
              </div>
              <div style={{ height: 4, background: "var(--bg-hover)", borderRadius: 3 }}>
                <div style={{
                  height: "100%", width: `${task.progress}%`,
                  background: task.status === "done" ? "var(--success)" : "var(--accent)",
                  borderRadius: 3, transition: "width 0.3s ease",
                }} />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ---- SHARE MODAL ---- */}
      {sharingFolder && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", backdropFilter: "blur(4px)", zIndex: 2000, display: "flex", alignItems: "center", justifyContent: "center", padding: "1rem" }}>
          <div className="glass fade-in-up" style={{ width: "100%", maxWidth: 450, padding: "1.5rem", borderRadius: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.25rem" }}>
              <h3 style={{ fontSize: "1.1rem", fontWeight: 700 }}>Compartilhar "{sharingFolder.name}"</h3>
              <button onClick={() => setSharingFolder(null)} className="icon-btn" style={{ fontSize: 20 }}>&times;</button>
            </div>

            <div style={{ marginBottom: "1.5rem" }}>
               <p style={{ fontSize: "0.8rem", color: "var(--text-muted)", marginBottom: 8 }}>Conceder acesso por e-mail</p>
               <div style={{ display: "flex", gap: 8 }}>
                 <input id="share-email" className="input" placeholder="exemplo@email.com" style={{ flex: 1 }} onKeyDown={(e) => {
                   if (e.key === "Enter") {
                     grantAccess((e.currentTarget as HTMLInputElement).value, "READ");
                     (e.currentTarget as HTMLInputElement).value = "";
                   }
                 }} />
                 <select id="share-level" className="input" style={{ width: 100 }}>
                   <option value="READ">Leitura</option>
                   <option value="WRITE">Escrita</option>
                   <option value="ADMIN">Admin</option>
                 </select>
                 <button className="btn-primary" onClick={() => {
                   const email = (document.getElementById("share-email") as HTMLInputElement).value;
                   const level = (document.getElementById("share-level") as HTMLSelectElement).value;
                   grantAccess(email, level);
                   (document.getElementById("share-email") as HTMLInputElement).value = "";
                 }}>Add</button>
               </div>
            </div>

            <p style={{ fontSize: "0.8rem", color: "var(--text-muted)", marginBottom: 8 }}>Quem tem acesso</p>
            <div style={{ maxHeight: 200, overflowY: "auto", border: "1px solid var(--border)", borderRadius: 8 }}>
              {folderPermissions.map(p => (
                <div key={p.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "0.75rem", borderBottom: "1px solid var(--border)" }}>
                  <div>
                    <p style={{ fontSize: "0.85rem", fontWeight: 500 }}>{p.user.email}</p>
                    <p style={{ fontSize: "0.7rem", color: "var(--accent)" }}>{p.accessLevel}</p>
                  </div>
                  <button onClick={() => revokeAccess(p.id)} className="icon-btn-danger"><Icon.Trash /></button>
                </div>
              ))}
              {folderPermissions.length === 0 && (
                <p style={{ padding: "1rem", fontSize: "0.8rem", color: "var(--text-muted)", textAlign: "center" }}>Nenhum compartilhamento direto</p>
              )}
            </div>
            
            <button className="btn-ghost" style={{ width: "100%", marginTop: "1rem" }} onClick={() => setSharingFolder(null)}>Concluir</button>
          </div>
        </div>
      )}
    </div>
  );
}
