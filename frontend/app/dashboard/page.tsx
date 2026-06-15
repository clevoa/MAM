"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/lib/store";
import { useDashboardStore, useAssetsStore } from "@/lib/mam-store";
import { STATUS_CONFIG, ASSET_TYPE_CONFIG } from "@/types/mam";
import { assetsApi } from "@/lib/mam-api";

function formatBytes(b: number) {
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  if (b < 1024 ** 3) return `${(b / 1024 ** 2).toFixed(1)} MB`;
  return `${(b / 1024 ** 3).toFixed(2)} GB`;
}

function formatDate(d: string) {
  return new Date(d).toLocaleDateString("pt-BR") + " " + new Date(d).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

export default function DashboardPage() {
  const router = useRouter();
  const { user, token, initFromStorage } = useAuthStore();
  const { stats, loading, fetchStats } = useDashboardStore();
  const { assets, fetchAssets } = useAssetsStore();

  useEffect(() => { initFromStorage(); }, []);
  useEffect(() => {
    if (!token) { router.replace("/login"); return; }
    fetchStats();
    // Fetch latest 5 assets for "recent uploads"
    useAssetsStore.setState({ limit: 5, page: 1 });
    fetchAssets();
  }, [token]);

  // Poll if there are any processing assets in the list
  useEffect(() => {
    const hasProcessing = assets.some((a) => a.status === "processing");
    if (!hasProcessing) return;

    const interval = setInterval(() => {
      fetchAssets();
      fetchStats();
    }, 3000);

    return () => clearInterval(interval);
  }, [assets, fetchAssets, fetchStats]);

  const statCards = stats ? [
    { label: "Total Assets", value: stats.totalAssets, icon: "📦", color: "#6366f1" },
    { label: "Vídeos", value: stats.totalVideos, icon: "🎬", color: "#8b5cf6" },
    { label: "Imagens", value: stats.totalImages, icon: "🖼️", color: "#0ea5e9" },
    { label: "Áudio", value: stats.totalAudio, icon: "🎵", color: "#10b981" },
    { label: "Documentos", value: stats.totalDocuments, icon: "📄", color: "#f59e0b" },
    { label: "Processando", value: stats.processing, icon: "⚙️", color: "#ef4444" },
    { label: "Espaço Usado", value: formatBytes(stats.totalSize), icon: "💾", color: "#6b7280" },
  ] : [];

  return (
    <div style={{ padding: "2rem", maxWidth: 1400, margin: "0 auto" }}>
      {/* Header */}
      <div style={{ marginBottom: "2rem" }}>
        <h1 style={{ fontSize: "1.75rem", fontWeight: 700, color: "var(--text-primary)", marginBottom: 4 }}>
          Dashboard
        </h1>
        <p style={{ color: "var(--text-secondary)", fontSize: "0.9rem" }}>
          Visão geral do MAM 10
        </p>
      </div>

      {/* Stats Grid */}
      {loading ? (
        <div style={{ textAlign: "center", padding: "3rem", color: "var(--text-muted)" }}>Carregando...</div>
      ) : (
        <div style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))",
          gap: "1rem",
          marginBottom: "2rem",
        }}>
          {statCards.map((card) => (
            <div key={card.label} className="glass" style={{
              padding: "1.25rem",
              borderRadius: 12,
              display: "flex",
              flexDirection: "column",
              gap: 8,
              transition: "all 0.2s ease",
              cursor: "default",
            }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: "1.5rem" }}>{card.icon}</span>
                <div style={{
                  width: 8, height: 8, borderRadius: "50%",
                  background: card.color,
                  boxShadow: `0 0 10px ${card.color}40`,
                }} />
              </div>
              <span style={{
                fontSize: "1.75rem", fontWeight: 700, color: "var(--text-primary)",
              }}>
                {typeof card.value === "number" ? card.value.toLocaleString("pt-BR") : card.value}
              </span>
              <span style={{ fontSize: "0.8rem", color: "var(--text-secondary)", fontWeight: 500 }}>
                {card.label}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Recent Uploads */}
      <div className="glass" style={{ borderRadius: 12, padding: "1.5rem" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
          <h2 style={{ fontSize: "1.1rem", fontWeight: 600 }}>Últimos Uploads</h2>
          <button
            className="btn-ghost"
            onClick={() => router.push("/media")}
            style={{ fontSize: "0.8rem" }}
          >
            Ver todos →
          </button>
        </div>

        {assets.length === 0 ? (
          <p style={{ color: "var(--text-muted)", textAlign: "center", padding: "2rem" }}>
            Nenhum asset encontrado. Faça upload de arquivos para começar.
          </p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            {assets.map((asset) => (
              <div
                key={asset.id}
                onClick={() => router.push(`/media/${asset.id}`)}
                style={{
                  display: "grid",
                  gridTemplateColumns: "auto 1fr auto auto auto",
                  alignItems: "center",
                  gap: "1rem",
                  padding: "0.75rem 0.85rem",
                  borderRadius: 8,
                  cursor: "pointer",
                  transition: "all 0.15s ease",
                  border: "1px solid transparent",
                }}
                className="file-item"
              >
                <div style={{
                  width: 32,
                  height: 24,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  borderRadius: 4,
                  overflow: "hidden",
                  background: "var(--bg-hover)"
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
                  <div style={{
                    fontWeight: 500, fontSize: "0.9rem",
                    overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                  }}>
                    {asset.title}
                  </div>
                  <div style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
                    {asset.originalFilename}
                  </div>
                </div>
                <span style={{
                  fontSize: "0.75rem",
                  padding: "3px 10px",
                  borderRadius: 20,
                  fontWeight: 500,
                  color: STATUS_CONFIG[asset.status]?.color || "#fff",
                  background: STATUS_CONFIG[asset.status]?.bg || "rgba(255,255,255,0.1)",
                }}>
                  {STATUS_CONFIG[asset.status]?.label || asset.status}
                </span>
                <span style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>
                  {formatBytes(asset.fileSize)}
                </span>
                <span style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
                  {formatDate(asset.createdAt)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
