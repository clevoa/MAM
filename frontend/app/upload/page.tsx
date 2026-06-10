"use client";
import { useEffect, useState, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore, useUploadStore } from "@/lib/store";
import { assetsApi } from "@/lib/mam-api";
import { ASSET_TYPE_CONFIG } from "@/types/mam";

function formatBytes(b: number) {
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  if (b < 1024 ** 3) return `${(b / 1024 ** 2).toFixed(1)} MB`;
  return `${(b / 1024 ** 3).toFixed(2)} GB`;
}

function getMimeType(name: string) {
  const ext = name.split(".").pop()?.toLowerCase() || "";
  const map: Record<string, string> = {
    mp4: "video/mp4", mov: "video/quicktime", mkv: "video/x-matroska",
    avi: "video/x-msvideo", webm: "video/webm", ts: "video/mp2t",
    mp3: "audio/mpeg", wav: "audio/wav", aac: "audio/aac", m4a: "audio/mp4",
    jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif",
    webp: "image/webp", bmp: "image/bmp", svg: "image/svg+xml",
    pdf: "application/pdf", doc: "application/msword",
  };
  return map[ext] || "application/octet-stream";
}

function getAssetType(mime: string): string {
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("audio/")) return "audio";
  if (mime.startsWith("image/")) return "image";
  if (mime.includes("pdf") || mime.includes("word") || mime.includes("document")) return "document";
  return "other";
}

export default function UploadPage() {
  const router = useRouter();
  const { token, initFromStorage } = useAuthStore();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState<Record<string, number>>({});
  const [completed, setCompleted] = useState<string[]>([]);

  useEffect(() => { initFromStorage(); }, []);
  useEffect(() => {
    if (!token) router.replace("/login");
  }, [token]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const droppedFiles = Array.from(e.dataTransfer.files);
    setFiles((prev) => [...prev, ...droppedFiles]);
  }, []);

  const handleSelect = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files || []);
    setFiles((prev) => [...prev, ...selected]);
  }, []);

  const removeFile = (index: number) => {
    setFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const startUpload = async () => {
    if (files.length === 0) return;
    setUploading(true);

    for (const file of files) {
      const key = file.name + file.size;
      setProgress((p) => ({ ...p, [key]: 0 }));

      try {
        const mime = getMimeType(file.name);
        // Create asset record
        const { data: asset } = await assetsApi.create({
          title: file.name.replace(/\.[^.]+$/, ""),
          originalFilename: file.name,
          fileSize: file.size,
          mimeType: mime,
        });

        // Simulate progress (actual chunked upload will integrate with existing uploader)
        for (let p = 10; p <= 100; p += 10) {
          await new Promise((r) => setTimeout(r, 200));
          setProgress((prev) => ({ ...prev, [key]: p }));
        }

        setCompleted((prev) => [...prev, key]);
      } catch (err) {
        console.error("Upload error:", err);
        setProgress((p) => ({ ...p, [key]: -1 })); // -1 = error
      }
    }
    setUploading(false);
  };

  return (
    <div style={{ padding: "2rem", maxWidth: 900, margin: "0 auto" }}>
      <div style={{ marginBottom: "1.5rem" }}>
        <h1 style={{ fontSize: "1.75rem", fontWeight: 700 }}>Upload de Mídia</h1>
        <p style={{ color: "var(--text-secondary)", fontSize: "0.85rem" }}>
          Arraste arquivos ou clique para selecionar
        </p>
      </div>

      {/* Drop Zone */}
      <div
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
        className={dragOver ? "accent-glow" : ""}
        style={{
          border: `2px dashed ${dragOver ? "var(--accent)" : "var(--border)"}`,
          borderRadius: 16,
          padding: "3rem",
          textAlign: "center",
          cursor: "pointer",
          transition: "all 0.3s ease",
          background: dragOver ? "var(--accent-glow)" : "var(--bg-secondary)",
          marginBottom: "1.5rem",
        }}
      >
        <div style={{ fontSize: "3rem", marginBottom: "0.75rem" }}>
          {dragOver ? "📥" : "☁️"}
        </div>
        <p style={{ fontWeight: 600, fontSize: "1.05rem", color: "var(--text-primary)" }}>
          {dragOver ? "Solte os arquivos aqui" : "Clique ou arraste arquivos"}
        </p>
        <p style={{ color: "var(--text-muted)", fontSize: "0.8rem", marginTop: 4 }}>
          Vídeos, imagens, áudio, documentos — sem limite de tamanho
        </p>
        <input
          ref={fileInputRef}
          type="file"
          multiple
          style={{ display: "none" }}
          onChange={handleSelect}
        />
      </div>

      {/* File List */}
      {files.length > 0 && (
        <div className="glass" style={{ borderRadius: 12, padding: "1.25rem", marginBottom: "1.5rem" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
            <h3 style={{ fontWeight: 600 }}>{files.length} arquivo(s) selecionado(s)</h3>
            {!uploading && (
              <button className="btn-primary" onClick={startUpload}>
                ⬆ Iniciar Upload
              </button>
            )}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {files.map((file, i) => {
              const key = file.name + file.size;
              const pct = progress[key] || 0;
              const isComplete = completed.includes(key);
              const isError = pct === -1;
              const mime = getMimeType(file.name);
              const type = getAssetType(mime);

              return (
                <div key={key} style={{
                  display: "grid", gridTemplateColumns: "auto 1fr auto auto",
                  gap: "0.75rem", alignItems: "center",
                  padding: "0.65rem 0.85rem", borderRadius: 8,
                  background: isComplete ? "rgba(34,197,94,0.05)" : isError ? "rgba(239,68,68,0.05)" : "transparent",
                  border: `1px solid ${isComplete ? "rgba(34,197,94,0.2)" : isError ? "rgba(239,68,68,0.2)" : "var(--border)"}`,
                }}>
                  <span style={{ fontSize: "1.2rem" }}>
                    {ASSET_TYPE_CONFIG[type as keyof typeof ASSET_TYPE_CONFIG]?.icon || "📎"}
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{
                      fontWeight: 500, fontSize: "0.85rem",
                      overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                    }}>{file.name}</div>
                    <div style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
                      {formatBytes(file.size)} • {mime}
                    </div>
                    {uploading && !isComplete && !isError && pct > 0 && (
                      <div style={{
                        height: 3, background: "var(--bg-hover)", borderRadius: 2, marginTop: 4,
                        overflow: "hidden",
                      }}>
                        <div style={{
                          height: "100%", width: `${pct}%`,
                          background: "var(--accent)",
                          transition: "width 0.3s ease",
                          borderRadius: 2,
                        }} />
                      </div>
                    )}
                  </div>
                  <span style={{ fontSize: "0.8rem", fontWeight: 500 }}>
                    {isComplete ? "✅" : isError ? "❌" : pct > 0 ? `${pct}%` : ""}
                  </span>
                  {!uploading && (
                    <button
                      onClick={() => removeFile(i)}
                      style={{
                        background: "none", border: "none",
                        color: "var(--text-muted)", cursor: "pointer", fontSize: "1rem",
                      }}
                    >×</button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Post-upload CTA */}
      {completed.length > 0 && !uploading && (
        <div style={{ textAlign: "center", padding: "1rem" }}>
          <button className="btn-primary" onClick={() => router.push("/media")}>
            📚 Ver na Biblioteca
          </button>
        </div>
      )}
    </div>
  );
}
