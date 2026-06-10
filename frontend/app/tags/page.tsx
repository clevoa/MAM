"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/lib/store";
import { useTagsStore } from "@/lib/mam-store";
import { mamTagsApi } from "@/lib/mam-api";
import type { Tag } from "@/types/mam";

const PRESET_COLORS = [
  "#6366f1", "#8b5cf6", "#ec4899", "#ef4444", "#f59e0b",
  "#22c55e", "#10b981", "#0ea5e9", "#3b82f6", "#6b7280",
];

export default function TagsPage() {
  const router = useRouter();
  const { token, initFromStorage } = useAuthStore();
  const { tags, loading, fetchTags } = useTagsStore();
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState("");
  const [newColor, setNewColor] = useState("#6366f1");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editColor, setEditColor] = useState("");

  useEffect(() => { initFromStorage(); }, []);
  useEffect(() => {
    if (!token) { router.replace("/login"); return; }
    fetchTags();
  }, [token]);

  async function handleCreate() {
    if (!newName.trim()) return;
    try {
      await mamTagsApi.create(newName.trim(), newColor);
      setNewName("");
      setShowCreate(false);
      fetchTags();
    } catch (err: any) {
      alert(err.response?.data?.message || "Erro ao criar tag");
    }
  }

  async function handleUpdate() {
    if (!editingId || !editName.trim()) return;
    await mamTagsApi.update(editingId, { name: editName.trim(), color: editColor });
    setEditingId(null);
    fetchTags();
  }

  async function handleDelete(id: string, name: string) {
    if (!confirm(`Deletar tag "${name}"?`)) return;
    await mamTagsApi.delete(id);
    fetchTags();
  }

  function startEdit(tag: Tag) {
    setEditingId(tag.id);
    setEditName(tag.name);
    setEditColor(tag.color);
  }

  return (
    <div style={{ padding: "2rem", maxWidth: 800, margin: "0 auto" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.5rem" }}>
        <div>
          <h1 style={{ fontSize: "1.75rem", fontWeight: 700 }}>Tags</h1>
          <p style={{ color: "var(--text-secondary)", fontSize: "0.85rem" }}>{tags.length} tag(s)</p>
        </div>
        <button className="btn-primary" onClick={() => setShowCreate(true)}>+ Nova Tag</button>
      </div>

      {/* Create Form */}
      {showCreate && (
        <div className="glass fade-in-up" style={{ borderRadius: 12, padding: "1.25rem", marginBottom: "1.25rem" }}>
          <h3 style={{ fontWeight: 600, marginBottom: 12 }}>Criar Tag</h3>
          <div style={{ display: "flex", gap: "0.75rem", alignItems: "flex-end" }}>
            <div style={{ flex: 1 }}>
              <label style={{ fontSize: "0.8rem", color: "var(--text-muted)", display: "block", marginBottom: 4 }}>
                Nome
              </label>
              <input
                className="input"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Ex: Entrevista, B-Roll, Final Cut..."
                onKeyDown={(e) => e.key === "Enter" && handleCreate()}
              />
            </div>
            <div>
              <label style={{ fontSize: "0.8rem", color: "var(--text-muted)", display: "block", marginBottom: 4 }}>
                Cor
              </label>
              <div style={{ display: "flex", gap: 4 }}>
                {PRESET_COLORS.map((c) => (
                  <button
                    key={c}
                    onClick={() => setNewColor(c)}
                    style={{
                      width: 24, height: 24, borderRadius: "50%",
                      background: c, border: c === newColor ? "2px solid #fff" : "2px solid transparent",
                      cursor: "pointer", transition: "all 0.15s",
                    }}
                  />
                ))}
              </div>
            </div>
            <button className="btn-primary" onClick={handleCreate}>Criar</button>
            <button className="btn-ghost" onClick={() => setShowCreate(false)}>Cancelar</button>
          </div>
        </div>
      )}

      {/* Tags List */}
      {loading ? (
        <div style={{ textAlign: "center", padding: "3rem", color: "var(--text-muted)" }}>Carregando...</div>
      ) : tags.length === 0 ? (
        <div className="glass" style={{ borderRadius: 12, padding: "3rem", textAlign: "center" }}>
          <span style={{ fontSize: "2.5rem" }}>🏷️</span>
          <p style={{ color: "var(--text-muted)", marginTop: 12 }}>Nenhuma tag criada ainda.</p>
        </div>
      ) : (
        <div className="glass" style={{ borderRadius: 12, overflow: "hidden" }}>
          {tags.map((tag, i) => (
            <div key={tag.id} style={{
              display: "flex", justifyContent: "space-between", alignItems: "center",
              padding: "0.85rem 1.25rem",
              borderBottom: i < tags.length - 1 ? "1px solid var(--border)" : "none",
            }}>
              {editingId === tag.id ? (
                <div style={{ display: "flex", gap: 8, alignItems: "center", flex: 1 }}>
                  <input
                    className="input"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    style={{ width: 200 }}
                    onKeyDown={(e) => e.key === "Enter" && handleUpdate()}
                  />
                  <div style={{ display: "flex", gap: 3 }}>
                    {PRESET_COLORS.map((c) => (
                      <button
                        key={c}
                        onClick={() => setEditColor(c)}
                        style={{
                          width: 20, height: 20, borderRadius: "50%",
                          background: c, border: c === editColor ? "2px solid #fff" : "2px solid transparent",
                          cursor: "pointer",
                        }}
                      />
                    ))}
                  </div>
                  <button className="btn-primary" style={{ fontSize: "0.75rem" }} onClick={handleUpdate}>Salvar</button>
                  <button className="btn-ghost" style={{ fontSize: "0.75rem" }} onClick={() => setEditingId(null)}>Cancelar</button>
                </div>
              ) : (
                <>
                  <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                    <div style={{
                      width: 12, height: 12, borderRadius: "50%", background: tag.color,
                      boxShadow: `0 0 8px ${tag.color}40`,
                    }} />
                    <span style={{ fontWeight: 500 }}>{tag.name}</span>
                    <span style={{ fontSize: "0.75rem", color: "var(--text-muted)", fontFamily: "monospace" }}>
                      {tag.slug}
                    </span>
                  </div>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button className="btn-ghost" style={{ fontSize: "0.75rem" }} onClick={() => startEdit(tag)}>
                      ✏️
                    </button>
                    <button
                      className="btn-ghost"
                      style={{ fontSize: "0.75rem", color: "var(--danger)" }}
                      onClick={() => handleDelete(tag.id, tag.name)}
                    >
                      🗑️
                    </button>
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
