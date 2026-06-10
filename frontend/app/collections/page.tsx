"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/lib/store";
import { useCollectionsStore } from "@/lib/mam-store";
import { mamCollectionsApi } from "@/lib/mam-api";
import type { Collection } from "@/types/mam";

export default function CollectionsPage() {
  const router = useRouter();
  const { token, initFromStorage } = useAuthStore();
  const { collections, loading, fetchCollections } = useCollectionsStore();
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");

  useEffect(() => { initFromStorage(); }, []);
  useEffect(() => {
    if (!token) { router.replace("/login"); return; }
    fetchCollections();
  }, [token]);

  async function handleCreate() {
    if (!newName.trim()) return;
    await mamCollectionsApi.create({ name: newName.trim(), description: newDesc.trim() || undefined });
    setNewName("");
    setNewDesc("");
    setShowCreate(false);
    fetchCollections();
  }

  async function handleDelete(id: string, name: string) {
    if (!confirm(`Deletar coleção "${name}"?`)) return;
    await mamCollectionsApi.delete(id);
    fetchCollections();
  }

  return (
    <div style={{ padding: "2rem", maxWidth: 900, margin: "0 auto" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.5rem" }}>
        <div>
          <h1 style={{ fontSize: "1.75rem", fontWeight: 700 }}>Coleções</h1>
          <p style={{ color: "var(--text-secondary)", fontSize: "0.85rem" }}>{collections.length} coleção(ões)</p>
        </div>
        <button className="btn-primary" onClick={() => setShowCreate(true)}>+ Nova Coleção</button>
      </div>

      {showCreate && (
        <div className="glass fade-in-up" style={{ borderRadius: 12, padding: "1.25rem", marginBottom: "1.25rem" }}>
          <h3 style={{ fontWeight: 600, marginBottom: 12 }}>Criar Coleção</h3>
          <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
            <input
              className="input"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Nome da coleção"
              onKeyDown={(e) => e.key === "Enter" && handleCreate()}
            />
            <input
              className="input"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="Descrição (opcional)"
            />
            <div style={{ display: "flex", gap: 8 }}>
              <button className="btn-primary" onClick={handleCreate}>Criar</button>
              <button className="btn-ghost" onClick={() => setShowCreate(false)}>Cancelar</button>
            </div>
          </div>
        </div>
      )}

      {loading ? (
        <div style={{ textAlign: "center", padding: "3rem", color: "var(--text-muted)" }}>Carregando...</div>
      ) : collections.length === 0 ? (
        <div className="glass" style={{ borderRadius: 12, padding: "3rem", textAlign: "center" }}>
          <span style={{ fontSize: "2.5rem" }}>📁</span>
          <p style={{ color: "var(--text-muted)", marginTop: 12 }}>Nenhuma coleção criada ainda.</p>
        </div>
      ) : (
        <div style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
          gap: "1rem",
        }}>
          {collections.map((col) => (
            <div
              key={col.id}
              className="glass"
              style={{
                borderRadius: 12, padding: "1.25rem", cursor: "pointer",
                transition: "all 0.2s ease", border: "1px solid var(--border)",
              }}
              onMouseEnter={(e) => {
                (e.currentTarget as HTMLElement).style.borderColor = "var(--border-hover)";
              }}
              onMouseLeave={(e) => {
                (e.currentTarget as HTMLElement).style.borderColor = "var(--border)";
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span style={{ fontSize: "1.5rem" }}>📁</span>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: "0.95rem" }}>{col.name}</div>
                    {col.description && (
                      <div style={{ fontSize: "0.8rem", color: "var(--text-muted)", marginTop: 2 }}>
                        {col.description}
                      </div>
                    )}
                  </div>
                </div>
                <button
                  className="btn-ghost"
                  style={{ fontSize: "0.7rem", padding: "3px 8px", color: "var(--danger)" }}
                  onClick={(e) => { e.stopPropagation(); handleDelete(col.id, col.name); }}
                >
                  🗑️
                </button>
              </div>
              {col.children && col.children.length > 0 && (
                <div style={{ marginTop: 10, fontSize: "0.75rem", color: "var(--text-muted)" }}>
                  {col.children.length} subcoleção(ões)
                </div>
              )}
              <div style={{ fontSize: "0.7rem", color: "var(--text-muted)", marginTop: 6 }}>
                Criado por {col.createdBy?.email || "—"}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
