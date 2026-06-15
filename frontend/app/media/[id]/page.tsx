"use client";
import { useEffect, useState, useRef } from "react";
import { useRouter, useParams } from "next/navigation";
import { useAuthStore } from "@/lib/store";
import { assetsApi, mamTagsApi } from "@/lib/mam-api";
import { STATUS_CONFIG, ASSET_TYPE_CONFIG, type Asset, type Tag, type AssetStatus } from "@/types/mam";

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
  return new Date(d).toLocaleDateString("pt-BR") + " " + new Date(d).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

export default function AssetDetailPage() {
  const router = useRouter();
  const params = useParams();
  const id = params.id as string;
  const { token, initFromStorage } = useAuthStore();

  const [asset, setAsset] = useState<Asset | null>(null);
  const [allTags, setAllTags] = useState<Tag[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [thumbnailBuster, setThumbnailBuster] = useState(Date.now());
  const [capturingThumbnail, setCapturingThumbnail] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => { initFromStorage(); }, []);

  useEffect(() => {
    if (!token) { router.replace("/login"); return; }
    loadAsset();
    mamTagsApi.list().then(({ data }) => setAllTags(data)).catch(() => {});
  }, [token, id]);

  async function loadAsset() {
    setLoading(true);
    try {
      const { data } = await assetsApi.get(id);
      setAsset(data);
      setEditTitle(data.title);
      setEditDesc(data.description || "");
    } catch (err) {
      console.error("Error loading asset:", err);
    } finally {
      setLoading(false);
    }
  }

  async function saveEdit() {
    if (!asset) return;
    try {
      await assetsApi.update(asset.id, { title: editTitle, description: editDesc });
      setEditing(false);
      loadAsset();
    } catch (err) {
      console.error("Error updating asset:", err);
    }
  }

  async function handleAddTag(tagId: string) {
    if (!asset) return;
    await assetsApi.addTags(asset.id, [tagId]);
    loadAsset();
  }

  async function handleRemoveTag(tagId: string) {
    if (!asset) return;
    await assetsApi.removeTag(asset.id, tagId);
    loadAsset();
  }

  async function handleStatusChange(newStatus: AssetStatus) {
    if (!asset) return;
    try {
      await assetsApi.updateStatus(asset.id, newStatus);
      loadAsset();
    } catch (err: any) {
      alert(err.response?.data?.message || "Transição de status inválida.");
    }
  }

  async function handleDelete() {
    if (!asset || !confirm(`Arquivar "${asset.title}"?`)) return;
    await assetsApi.delete(asset.id);
    router.push("/media");
  }

  async function handleCaptureThumbnail() {
    if (!asset || !videoRef.current) return;
    const currentTime = videoRef.current.currentTime;
    setCapturingThumbnail(true);
    try {
      await assetsApi.captureThumbnail(asset.id, currentTime);
      setThumbnailBuster(Date.now());
      await loadAsset();
      alert("Thumbnail atualizado com sucesso!");
    } catch (err) {
      console.error("Error capturing thumbnail:", err);
      alert("Erro ao capturar thumbnail.");
    } finally {
      setCapturingThumbnail(false);
    }
  }

  if (loading) return (
    <div style={{ padding: "3rem", textAlign: "center", color: "var(--text-muted)" }}>Carregando...</div>
  );
  if (!asset) return (
    <div style={{ padding: "3rem", textAlign: "center", color: "var(--text-muted)" }}>Asset não encontrado.</div>
  );

  const assetTags = asset.tags || [];
  const availableTags = allTags.filter((t) => !assetTags.find((at) => at.id === t.id));

  const techMeta = [
    { label: "Resolução", value: asset.width && asset.height ? `${asset.width}×${asset.height}` : null },
    { label: "Duração", value: asset.duration ? formatDuration(asset.duration) : null },
    { label: "Frame Rate", value: asset.frameRate ? `${asset.frameRate} fps` : null },
    { label: "Codec Vídeo", value: asset.codecVideo },
    { label: "Codec Áudio", value: asset.codecAudio },
    { label: "Bitrate", value: asset.bitrate ? `${Math.round(asset.bitrate / 1000)} kbps` : null },
    { label: "MIME Type", value: asset.mimeType },
    { label: "Tamanho", value: formatBytes(asset.fileSize) },
    { label: "SHA-256", value: asset.checksumSha256 ? asset.checksumSha256.substring(0, 16) + "…" : null },
  ].filter((m) => m.value);

  return (
    <div style={{ padding: "2rem", maxWidth: 1200, margin: "0 auto" }}>
      {/* Breadcrumb */}
      <div style={{ marginBottom: "1.25rem", display: "flex", alignItems: "center", gap: 8 }}>
        <button className="btn-ghost" onClick={() => router.push("/media")} style={{ fontSize: "0.85rem" }}>
          ← Biblioteca
        </button>
        <span style={{ color: "var(--text-muted)" }}>/</span>
        <span style={{ color: "var(--text-secondary)", fontSize: "0.85rem" }}>{asset.title}</span>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 340px", gap: "1.5rem" }}>
        {/* Main Column */}
        <div>
          {/* Preview area */}
          <div className="glass" style={{
            borderRadius: 12, overflow: "hidden", marginBottom: "1.25rem",
            minHeight: 300, display: "flex", alignItems: "center", justifyContent: "center",
            background: "var(--bg-hover)", position: "relative",
          }}>
            {asset.status === "processing" ? (
              <div style={{ textAlign: "center" }}>
                <div style={{ fontSize: "2.5rem", animation: "spin 2s linear infinite" }}>⚙️</div>
                <p style={{ color: "var(--accent)", marginTop: 12, fontSize: "0.9rem", fontWeight: 500 }}>
                  Processando...
                </p>
                <p style={{ color: "var(--text-muted)", marginTop: 4, fontSize: "0.8rem" }}>
                  FFmpeg extraindo metadados, thumbnail e proxy
                </p>
                <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
              </div>
            ) : asset.assetType === "video" && (asset.status === "ready" || asset.status === "review" || asset.status === "approved") ? (
              <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column" }}>
                <video
                  key={`${asset.id}-${thumbnailBuster}`}
                  ref={videoRef}
                  controls
                  poster={assetsApi.getThumbnailUrl(asset.id) + "?t=" + thumbnailBuster}
                  style={{ width: "100%", maxHeight: 450, background: "#000" }}
                >
                  <source src={assetsApi.getProxyUrl(asset.id)} type="video/mp4" />
                  Seu navegador não suporta vídeo HTML5.
                </video>
                <div style={{
                  padding: "0.5rem 1rem",
                  background: "rgba(0,0,0,0.2)",
                  borderTop: "1px solid var(--border)",
                  display: "flex",
                  justifyContent: "flex-end",
                }}>
                  <button
                    className="btn-ghost"
                    style={{ fontSize: "0.85rem", display: "flex", alignItems: "center", gap: 6, height: 32 }}
                    onClick={handleCaptureThumbnail}
                    disabled={capturingThumbnail}
                  >
                    📸 {capturingThumbnail ? "Capturando..." : "Definir frame atual como Thumbnail"}
                  </button>
                </div>
              </div>
            ) : asset.assetType === "audio" && (asset.status === "ready" || asset.status === "review" || asset.status === "approved") ? (
              <div style={{ textAlign: "center", width: "100%", padding: "2rem" }}>
                <img
                  src={assetsApi.getThumbnailUrl(asset.id)}
                  alt="Waveform"
                  style={{ maxWidth: "100%", borderRadius: 8, marginBottom: 16 }}
                  onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }}
                />
                <audio controls style={{ width: "80%" }}>
                  <source src={assetsApi.getProxyUrl(asset.id)} />
                </audio>
              </div>
            ) : asset.assetType === "video" || asset.assetType === "audio" ? (
              <div style={{ textAlign: "center" }}>
                <span style={{ fontSize: "4rem" }}>{asset.assetType === "video" ? "🎬" : "🎵"}</span>
                <p style={{ color: "var(--text-muted)", marginTop: 8, fontSize: "0.85rem" }}>
                  Preview disponível após processamento
                </p>
              </div>
            ) : asset.assetType === "image" ? (
              <img
                src={assetsApi.getOriginalUrl(asset.id)}
                alt={asset.title}
                style={{
                  maxWidth: "100%",
                  maxHeight: 450,
                  objectFit: "contain",
                  borderRadius: 4,
                }}
                onError={(e) => {
                  // Fallback to emoji if image fails to load
                  const parent = (e.target as HTMLImageElement).parentElement;
                  if (parent) {
                    parent.innerHTML = '<span style="font-size: 5rem">🖼️</span><p style="color: var(--text-muted); margin-top: 8px; font-size: 0.85rem">Erro ao carregar preview</p>';
                  }
                }}
              />
            ) : (
              <span style={{ fontSize: "5rem" }}>{ASSET_TYPE_CONFIG[asset.assetType]?.icon}</span>
            )}
          </div>

          {/* Title & Description */}
          <div className="glass" style={{ borderRadius: 12, padding: "1.25rem", marginBottom: "1.25rem" }}>
            {editing ? (
              <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
                <input
                  className="input"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  placeholder="Título"
                />
                <textarea
                  className="input"
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  placeholder="Descrição"
                  rows={3}
                  style={{ resize: "vertical" }}
                />
                <div style={{ display: "flex", gap: 8 }}>
                  <button className="btn-primary" onClick={saveEdit}>Salvar</button>
                  <button className="btn-ghost" onClick={() => setEditing(false)}>Cancelar</button>
                </div>
              </div>
            ) : (
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                  <h1 style={{ fontSize: "1.4rem", fontWeight: 700 }}>{asset.title}</h1>
                  <button className="btn-ghost" onClick={() => setEditing(true)} style={{ fontSize: "0.8rem" }}>
                    ✏️ Editar
                  </button>
                </div>
                {asset.description && (
                  <p style={{ color: "var(--text-secondary)", marginTop: 8, fontSize: "0.9rem", lineHeight: 1.5 }}>
                    {asset.description}
                  </p>
                )}
                <p style={{ color: "var(--text-muted)", marginTop: 8, fontSize: "0.8rem" }}>
                  📄 {asset.originalFilename}
                </p>
              </div>
            )}
          </div>

          {/* Tags */}
          <div className="glass" style={{ borderRadius: 12, padding: "1.25rem", marginBottom: "1.25rem" }}>
            <h3 style={{ fontSize: "0.95rem", fontWeight: 600, marginBottom: 12 }}>Tags</h3>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {assetTags.map((tag) => (
                <span key={tag.id} style={{
                  display: "inline-flex", alignItems: "center", gap: 6,
                  padding: "4px 12px", borderRadius: 20, fontSize: "0.8rem",
                  background: tag.color + "20", color: tag.color, fontWeight: 500,
                }}>
                  {tag.name}
                  <button
                    onClick={() => handleRemoveTag(tag.id)}
                    style={{ background: "none", border: "none", color: "inherit", cursor: "pointer", fontSize: "0.9rem" }}
                  >×</button>
                </span>
              ))}
              {availableTags.length > 0 && (
                <select
                  className="input"
                  style={{ width: 140, height: 28, fontSize: "0.75rem", padding: "2px 8px" }}
                  value=""
                  onChange={(e) => e.target.value && handleAddTag(e.target.value)}
                >
                  <option value="">+ Adicionar tag</option>
                  {availableTags.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
              )}
            </div>
          </div>

          {/* Audit History */}
          {asset.auditHistory && asset.auditHistory.length > 0 && (
            <div className="glass" style={{ borderRadius: 12, padding: "1.25rem" }}>
              <h3 style={{ fontSize: "0.95rem", fontWeight: 600, marginBottom: 12 }}>Histórico</h3>
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                {asset.auditHistory.map((entry) => (
                  <div key={entry.id} style={{
                    display: "flex", justifyContent: "space-between", alignItems: "center",
                    fontSize: "0.8rem", padding: "4px 0", borderBottom: "1px solid var(--border)",
                  }}>
                    <span style={{ color: "var(--text-secondary)" }}>
                      {entry.action} — {entry.user?.email || "system"}
                    </span>
                    <span style={{ color: "var(--text-muted)", fontSize: "0.75rem" }}>
                      {formatDate(entry.createdAt)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Sidebar */}
        <div>
          {/* Status */}
          <div className="glass" style={{ borderRadius: 12, padding: "1.25rem", marginBottom: "1.25rem" }}>
            <h3 style={{ fontSize: "0.95rem", fontWeight: 600, marginBottom: 12 }}>Status</h3>
            <div style={{
              display: "inline-block", padding: "6px 16px", borderRadius: 20,
              fontWeight: 600, fontSize: "0.85rem",
              color: STATUS_CONFIG[asset.status]?.color,
              background: STATUS_CONFIG[asset.status]?.bg,
            }}>
              {STATUS_CONFIG[asset.status]?.label}
            </div>
            <div style={{ marginTop: 12, display: "flex", flexWrap: "wrap", gap: 6 }}>
              {asset.status === "ready" && (
                <button className="btn-ghost" style={{ fontSize: "0.75rem" }} onClick={() => handleStatusChange("review")}>
                  → Revisão
                </button>
              )}
              {asset.status === "review" && (
                <>
                  <button className="btn-primary" style={{ fontSize: "0.75rem" }} onClick={() => handleStatusChange("approved")}>
                    ✅ Aprovar
                  </button>
                  <button className="btn-ghost" style={{ fontSize: "0.75rem", color: "var(--danger)" }} onClick={() => handleStatusChange("rejected")}>
                    ❌ Rejeitar
                  </button>
                </>
              )}
              {["ready", "approved"].includes(asset.status) && (
                <button className="btn-ghost" style={{ fontSize: "0.75rem" }} onClick={() => handleStatusChange("archived")}>
                  📦 Arquivar
                </button>
              )}
            </div>
          </div>

          {/* Technical Metadata */}
          <div className="glass" style={{ borderRadius: 12, padding: "1.25rem", marginBottom: "1.25rem" }}>
            <h3 style={{ fontSize: "0.95rem", fontWeight: 600, marginBottom: 12 }}>Metadados Técnicos</h3>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {techMeta.map((m) => (
                <div key={m.label} style={{
                  display: "flex", justifyContent: "space-between",
                  fontSize: "0.8rem",
                }}>
                  <span style={{ color: "var(--text-muted)" }}>{m.label}</span>
                  <span style={{ color: "var(--text-secondary)", fontWeight: 500, fontFamily: "monospace" }}>
                    {m.value}
                  </span>
                </div>
              ))}
              {techMeta.length === 0 && (
                <p style={{ color: "var(--text-muted)", fontSize: "0.8rem" }}>
                  Metadados serão extraídos após processamento.
                </p>
              )}
            </div>
          </div>

          {/* Info */}
          <div className="glass" style={{ borderRadius: 12, padding: "1.25rem", marginBottom: "1.25rem" }}>
            <h3 style={{ fontSize: "0.95rem", fontWeight: 600, marginBottom: 12 }}>Informações</h3>
            <div style={{ display: "flex", flexDirection: "column", gap: 8, fontSize: "0.8rem" }}>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "var(--text-muted)" }}>Tipo</span>
                <span>{ASSET_TYPE_CONFIG[asset.assetType]?.icon} {ASSET_TYPE_CONFIG[asset.assetType]?.label}</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "var(--text-muted)" }}>Criado por</span>
                <span>{asset.createdBy?.email || "—"}</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "var(--text-muted)" }}>Criado em</span>
                <span>{formatDate(asset.createdAt)}</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "var(--text-muted)" }}>Atualizado</span>
                <span>{formatDate(asset.updatedAt)}</span>
              </div>
            </div>
          </div>

          {/* Actions */}
          <div className="glass" style={{ borderRadius: 12, padding: "1.25rem" }}>
            <h3 style={{ fontSize: "0.95rem", fontWeight: 600, marginBottom: 12 }}>Ações</h3>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {(asset.status === "uploaded") && (
                <button
                  className="btn-primary"
                  style={{ width: "100%", fontSize: "0.85rem", justifyContent: "flex-start", display: "flex", gap: 8 }}
                  onClick={async () => {
                    try {
                      await assetsApi.triggerProcessing(asset.id);
                      alert("Processamento iniciado! A página será atualizada.");
                      // Poll for status change
                      const poll = setInterval(async () => {
                        try {
                          const { data } = await assetsApi.get(asset.id);
                          if (data.status !== "processing") {
                            clearInterval(poll);
                            loadAsset();
                          } else {
                            setAsset(data);
                          }
                        } catch { clearInterval(poll); }
                      }, 3000);
                      loadAsset();
                    } catch (err: any) {
                      alert(err.response?.data?.message || "Erro ao iniciar processamento");
                    }
                  }}
                >
                  🔄 Processar com FFmpeg
                </button>
              )}
              <button className="btn-ghost" style={{ width: "100%", fontSize: "0.85rem", justifyContent: "flex-start", display: "flex", gap: 8 }}>
                ⬇️ Download Original
              </button>
              <button
                className="btn-ghost"
                style={{ width: "100%", fontSize: "0.85rem", justifyContent: "flex-start", display: "flex", gap: 8, color: "var(--danger)" }}
                onClick={handleDelete}
              >
                🗑️ Arquivar / Deletar
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
