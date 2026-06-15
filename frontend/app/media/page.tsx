"use client";
import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/lib/store";
import { useAssetsStore, useTagsStore } from "@/lib/mam-store";
import { STATUS_CONFIG, ASSET_TYPE_CONFIG, type AssetType, type AssetStatus } from "@/types/mam";
import { assetsApi } from "@/lib/mam-api";

function formatBytes(b: number) {
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  if (b < 1024 ** 3) return `${(b / 1024 ** 2).toFixed(1)} MB`;
  return `${(b / 1024 ** 3).toFixed(2)} GB`;
}

function formatDuration(sec: number | null) {
  if (!sec) return "--:--";
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  if (h > 0) return `${h}:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function formatDate(d: string) {
  return new Date(d).toLocaleDateString("pt-BR");
}

export default function MediaPage() {
  const router = useRouter();
  const { token, initFromStorage } = useAuthStore();
  const {
    assets, total, page, limit, loading,
    search, assetType, status,
    setSearch, setAssetType, setStatus, setPage, fetchAssets,
  } = useAssetsStore();
  const { tags, fetchTags } = useTagsStore();
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [searchInput, setSearchInput] = useState("");

  useEffect(() => { initFromStorage(); }, []);
  useEffect(() => {
    if (!token) { router.replace("/login"); return; }
    useAssetsStore.setState({ limit: 20, page: 1 });
    fetchAssets();
    fetchTags();
  }, [token]);

  // Refetch when filters change
  useEffect(() => { fetchAssets(); }, [page, search, assetType, status]);

  // Poll if there are any processing assets in the list
  useEffect(() => {
    const hasProcessing = assets.some((a) => a.status === "processing");
    if (!hasProcessing) return;

    const interval = setInterval(() => {
      fetchAssets();
    }, 3000);

    return () => clearInterval(interval);
  }, [assets, fetchAssets]);

  const handleSearch = useCallback(() => {
    setSearch(searchInput);
  }, [searchInput, setSearch]);

  const totalPages = Math.ceil(total / limit);

  const typeOptions: { label: string; value: AssetType | "" }[] = [
    { label: "Todos", value: "" },
    { label: "🎬 Vídeo", value: "video" },
    { label: "🎵 Áudio", value: "audio" },
    { label: "🖼️ Imagem", value: "image" },
    { label: "📄 Documento", value: "document" },
    { label: "📎 Outro", value: "other" },
  ];

  const statusOptions: { label: string; value: AssetStatus | "" }[] = [
    { label: "Todos", value: "" },
    ...Object.entries(STATUS_CONFIG).map(([k, v]) => ({ label: v.label, value: k as AssetStatus })),
  ];

  return (
    <div style={{ padding: "2rem", maxWidth: 1400, margin: "0 auto" }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.5rem", flexWrap: "wrap", gap: "1rem" }}>
        <div>
          <h1 style={{ fontSize: "1.75rem", fontWeight: 700 }}>Biblioteca de Mídia</h1>
          <p style={{ color: "var(--text-secondary)", fontSize: "0.85rem" }}>{total} asset(s)</p>
        </div>
        <div style={{ display: "flex", gap: "0.5rem" }}>
          <button className="btn-primary" onClick={() => router.push("/upload")}>
            ⬆ Upload
          </button>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="glass" style={{
        borderRadius: 12, padding: "1rem 1.25rem", marginBottom: "1.25rem",
        display: "flex", gap: "0.75rem", alignItems: "center", flexWrap: "wrap",
      }}>
        {/* Search */}
        <div style={{ flex: 1, minWidth: 200 }}>
          <input
            className="input"
            placeholder="Buscar por título, descrição ou arquivo..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleSearch()}
            style={{ height: 36 }}
          />
        </div>

        {/* Type filter */}
        <select
          className="input"
          value={assetType}
          onChange={(e) => setAssetType(e.target.value as AssetType | "")}
          style={{ width: 140, height: 36, cursor: "pointer" }}
        >
          {typeOptions.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>

        {/* Status filter */}
        <select
          className="input"
          value={status}
          onChange={(e) => setStatus(e.target.value as AssetStatus | "")}
          style={{ width: 140, height: 36, cursor: "pointer" }}
        >
          {statusOptions.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>

        {/* View toggle */}
        <div style={{ display: "flex", border: "1px solid var(--border)", borderRadius: 8, overflow: "hidden" }}>
          <button
            onClick={() => setViewMode("grid")}
            style={{
              padding: "6px 12px", border: "none", cursor: "pointer",
              background: viewMode === "grid" ? "var(--accent)" : "transparent",
              color: viewMode === "grid" ? "#fff" : "var(--text-secondary)",
              fontSize: "0.85rem",
            }}
          >▦</button>
          <button
            onClick={() => setViewMode("list")}
            style={{
              padding: "6px 12px", border: "none", cursor: "pointer",
              background: viewMode === "list" ? "var(--accent)" : "transparent",
              color: viewMode === "list" ? "#fff" : "var(--text-secondary)",
              fontSize: "0.85rem",
            }}
          >☰</button>
        </div>

        <button className="btn-ghost" onClick={handleSearch} style={{ height: 36 }}>
          Buscar
        </button>
      </div>

      {/* Content */}
      {loading ? (
        <div style={{ textAlign: "center", padding: "4rem", color: "var(--text-muted)" }}>
          <div style={{ fontSize: "2rem", animation: "spin-slow 1s linear infinite", display: "inline-block" }}>⟳</div>
          <p style={{ marginTop: "0.5rem" }}>Carregando assets...</p>
        </div>
      ) : assets.length === 0 ? (
        <div style={{ textAlign: "center", padding: "4rem", color: "var(--text-muted)" }}>
          <div style={{ fontSize: "3rem", marginBottom: "1rem" }}>📭</div>
          <p style={{ fontSize: "1.1rem" }}>Nenhum asset encontrado</p>
          <p style={{ marginTop: "0.5rem", fontSize: "0.85rem" }}>Faça upload ou ajuste os filtros.</p>
        </div>
      ) : viewMode === "grid" ? (
        /* Grid View */
        <div style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))",
          gap: "1rem",
        }}>
          {assets.map((asset) => (
            <div
              key={asset.id}
              className="glass fade-in-up"
              onClick={() => router.push(`/media/${asset.id}`)}
              style={{
                borderRadius: 12, overflow: "hidden", cursor: "pointer",
                transition: "all 0.2s ease",
                border: "1px solid var(--border)",
              }}
              onMouseEnter={(e) => {
                (e.currentTarget as HTMLElement).style.borderColor = "var(--border-hover)";
                (e.currentTarget as HTMLElement).style.transform = "translateY(-2px)";
              }}
              onMouseLeave={(e) => {
                (e.currentTarget as HTMLElement).style.borderColor = "var(--border)";
                (e.currentTarget as HTMLElement).style.transform = "translateY(0)";
              }}
            >
              {/* Thumbnail placeholder */}
              <div style={{
                height: 140, background: "var(--bg-hover)",
                display: "flex", alignItems: "center", justifyContent: "center",
                fontSize: "2.5rem", position: "relative",
              }}>
                {asset.files?.some(f => f.fileRole === "thumbnail") ? (
                  <img
                    src={`${assetsApi.getThumbnailUrl(asset.id)}?t=${new Date(asset.updatedAt).getTime()}`}
                    alt={asset.title}
                    style={{ width: "100%", height: "100%", objectFit: "cover" }}
                  />
                ) : (
                  ASSET_TYPE_CONFIG[asset.assetType]?.icon || "📎"
                )}
                {asset.duration && (
                  <span style={{
                    position: "absolute", bottom: 6, right: 6,
                    background: "rgba(0,0,0,0.75)", color: "#fff",
                    padding: "2px 8px", borderRadius: 4, fontSize: "0.7rem", fontWeight: 600,
                  }}>
                    {formatDuration(asset.duration)}
                  </span>
                )}
              </div>

              {/* Info */}
              <div style={{ padding: "0.85rem" }}>
                <div style={{
                  fontWeight: 600, fontSize: "0.9rem", marginBottom: 4,
                  overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                }}>
                  {asset.title}
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
                    {formatBytes(asset.fileSize)}
                  </span>
                  <span style={{
                    fontSize: "0.7rem", padding: "2px 8px", borderRadius: 12,
                    fontWeight: 500,
                    color: STATUS_CONFIG[asset.status]?.color,
                    background: STATUS_CONFIG[asset.status]?.bg,
                  }}>
                    {STATUS_CONFIG[asset.status]?.label}
                  </span>
                </div>
                <div style={{ fontSize: "0.7rem", color: "var(--text-muted)", marginTop: 4 }}>
                  {formatDate(asset.createdAt)}
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        /* List View */
        <div className="glass" style={{ borderRadius: 12, overflow: "hidden" }}>
          {/* Header */}
          <div style={{
            display: "grid", gridTemplateColumns: "auto 1fr 100px 90px 90px 100px",
            gap: "1rem", padding: "0.6rem 1rem",
            borderBottom: "1px solid var(--border)",
            fontSize: "0.75rem", fontWeight: 600, color: "var(--text-muted)", textTransform: "uppercase",
          }}>
            <span>Tipo</span><span>Título</span><span>Status</span>
            <span>Tamanho</span><span>Duração</span><span>Data</span>
          </div>
          {assets.map((asset) => (
            <div
              key={asset.id}
              className="file-item"
              onClick={() => router.push(`/media/${asset.id}`)}
              style={{
                display: "grid", gridTemplateColumns: "auto 1fr 100px 90px 90px 100px",
                gap: "1rem", padding: "0.65rem 1rem", cursor: "pointer",
              }}
            >
              <div style={{
                width: 32, height: 24, display: "flex", alignItems: "center",
                justifyContent: "center", borderRadius: 4, overflow: "hidden",
                background: "var(--bg-hover)", alignSelf: "center"
              }}>
                {asset.files?.some(f => f.fileRole === "thumbnail") ? (
                  <img
                    src={`${assetsApi.getThumbnailUrl(asset.id)}?t=${new Date(asset.updatedAt).getTime()}`}
                    alt=""
                    style={{ width: "100%", height: "100%", objectFit: "cover" }}
                  />
                ) : (
                  <span style={{ fontSize: "1rem" }}>
                    {ASSET_TYPE_CONFIG[asset.assetType]?.icon || "📎"}
                  </span>
                )}
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 500, fontSize: "0.85rem", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {asset.title}
                </div>
                <div style={{ fontSize: "0.7rem", color: "var(--text-muted)" }}>{asset.originalFilename}</div>
              </div>
              <span style={{
                fontSize: "0.7rem", padding: "2px 8px", borderRadius: 12, fontWeight: 500,
                alignSelf: "center", textAlign: "center",
                color: STATUS_CONFIG[asset.status]?.color,
                background: STATUS_CONFIG[asset.status]?.bg,
              }}>
                {STATUS_CONFIG[asset.status]?.label}
              </span>
              <span style={{ fontSize: "0.8rem", color: "var(--text-secondary)", alignSelf: "center" }}>
                {formatBytes(asset.fileSize)}
              </span>
              <span style={{ fontSize: "0.8rem", color: "var(--text-secondary)", alignSelf: "center" }}>
                {formatDuration(asset.duration)}
              </span>
              <span style={{ fontSize: "0.75rem", color: "var(--text-muted)", alignSelf: "center" }}>
                {formatDate(asset.createdAt)}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div style={{
          display: "flex", justifyContent: "center", alignItems: "center",
          gap: "0.5rem", marginTop: "1.5rem",
        }}>
          <button
            className="btn-ghost"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >← Anterior</button>
          <span style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>
            Página {page} de {totalPages}
          </span>
          <button
            className="btn-ghost"
            disabled={page >= totalPages}
            onClick={() => setPage(page + 1)}
          >Próxima →</button>
        </div>
      )}
    </div>
  );
}
