"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { useAuthStore } from "@/lib/store";

interface UserItem {
  id: string; email: string; role: string; isActive: boolean; createdAt: string;
}
interface FolderItem {
  id: string; name: string;
}
interface GroupMember {
  id: string; // membership id
  user: { id: string; email: string; role: string };
}
interface GroupItem {
  id: string; name: string; description: string;
  folders: FolderItem[];
  memberships: GroupMember[];
}
type ConfirmAction = {
  title: string; description: string; confirmLabel: string;
  confirmColor: string; onConfirm: () => Promise<void>;
} | null;

const roleLabel: Record<string, { label: string; color: string; bg: string; border: string }> = {
  ADMIN:    { label: "Administrador",  color: "#a78bfa", bg: "rgba(139,92,246,0.15)", border: "rgba(139,92,246,0.3)" },
  REGULAR:  { label: "Usuário 1",      color: "#34d399", bg: "rgba(52,211,153,0.12)", border: "rgba(52,211,153,0.3)" },
  UPLOADER: { label: "Usuário 2",      color: "#60a5fa", bg: "rgba(96,165,250,0.12)", border: "rgba(96,165,250,0.3)" },
};

const SectionCard = ({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) => (
  <div style={{ background: "var(--bg-secondary)", borderRadius: 12, border: "1px solid var(--border)", ...style }}>
    {children}
  </div>
);

export default function UsersPage() {
  const router = useRouter();
  const { user, token, initFromStorage } = useAuthStore();
  const [tab, setTab] = useState<"users" | "groups" | "cluster">("users");

  // --- Users state ---
  const [usersList, setUsersList] = useState<UserItem[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<ConfirmAction>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [email, setEmail] = useState(""); const [password, setPassword] = useState("");
  const [role, setRole] = useState("REGULAR"); const [creating, setCreating] = useState(false);

  // --- Groups state ---
  const [groupsList, setGroupsList] = useState<GroupItem[]>([]);
  const [folders, setFolders] = useState<FolderItem[]>([]);
  const [loadingGroups, setLoadingGroups] = useState(false);
  const [selectedGroup, setSelectedGroup] = useState<GroupItem | null>(null);
  const [newGroupName, setNewGroupName] = useState("");
  const [newGroupDesc, setNewGroupDesc] = useState("");
  const [newGroupFolder, setNewGroupFolder] = useState("");
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [addMemberEmail, setAddMemberEmail] = useState("");
  const [addingMember, setAddingMember] = useState(false);

  // --- Cluster state ---
  const [syncConfig, setSyncConfig] = useState<any>(null);
  const [syncFolders, setSyncFolders] = useState<any[]>([]);
  const [loadingConfig, setLoadingConfig] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);

  useEffect(() => { initFromStorage(); }, []);
  useEffect(() => {
    if (!token) { router.replace("/login"); return; }
    if (user && user.role !== "ADMIN") { router.replace("/drive"); return; }
    if (user?.role === "ADMIN") { 
      loadUsers(); 
      loadGroupsAndFolders(); 
      loadSyncConfig();
    }
  }, [token, user]);

  function flash(type: "success" | "error", msg: string) {
    if (type === "success") { setSuccess(msg); setError(""); }
    else { setError(msg); setSuccess(""); }
    setTimeout(() => { setSuccess(""); setError(""); }, 4000);
  }

  // ---- Users ----
  async function loadUsers() {
    setLoadingUsers(true);
    try { const { data } = await api.get("/users"); setUsersList(data); }
    catch { setError("Erro ao carregar usuários."); }
    finally { setLoadingUsers(false); }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!email || !password) return;
    setCreating(true);
    try {
      await api.post("/users", { email, password, role });
      setEmail(""); setPassword(""); setRole("REGULAR");
      flash("success", `Usuário ${email} criado com sucesso!`);
      loadUsers();
    } catch (err: any) {
      flash("error", err.response?.data?.message || "Erro ao criar usuário.");
    } finally { setCreating(false); }
  }

  async function runAction(id: string, fn: () => Promise<void>) {
    setActionLoading(id); setConfirm(null);
    try { 
      await fn(); 
      loadUsers(); 
      loadGroupsAndFolders();
      // Se um grupo estava selecionado, limpa-o para forçar uma atualização visual
      setSelectedGroup(null);
    }
    catch (err: any) { flash("error", err.response?.data?.message || "Erro ao executar ação."); }
    finally { setActionLoading(null); }
  }

  function askDeactivate(u: UserItem) {
    setConfirm({
      title: u.isActive ? "Desativar usuário?" : "Reativar usuário?",
      description: u.isActive
        ? `O usuário "${u.email}" perderá acesso imediatamente.`
        : `O usuário "${u.email}" voltará a ter acesso.`,
      confirmLabel: u.isActive ? "Desativar" : "Reativar",
      confirmColor: u.isActive ? "#f59e0b" : "#34d399",
      onConfirm: () => runAction(u.id, () =>
        u.isActive ? api.patch(`/users/${u.id}/deactivate`) : api.patch(`/users/${u.id}/reactivate`)
      ),
    });
  }

  function askHardDelete(u: UserItem) {
    setConfirm({
      title: "Deletar permanentemente?",
      description: `Ação IRREVERSÍVEL. O usuário "${u.email}" será removido do banco de dados.`,
      confirmLabel: "Deletar para sempre", confirmColor: "#ef4444",
      onConfirm: () => runAction(u.id, () => api.delete(`/users/${u.id}`)),
    });
  }

  // ---- Groups ----
  async function loadGroupsAndFolders() {
    setLoadingGroups(true);
    try {
      const [gRes, fRes] = await Promise.all([api.get("/groups"), api.get("/folders")]);
      setGroupsList(gRes.data);
      setFolders(fRes.data);
    } catch { flash("error", "Erro ao carregar grupos."); }
    finally { setLoadingGroups(false); }
  }

  async function handleCreateGroup(e: React.FormEvent) {
    e.preventDefault();
    if (!newGroupName) return;
    setCreatingGroup(true);
    try {
      await api.post("/groups", {
        name: newGroupName,
        description: newGroupDesc || undefined,
        folderId: newGroupFolder || undefined,
      });
      setNewGroupName(""); setNewGroupDesc(""); setNewGroupFolder("");
      flash("success", `Grupo "${newGroupName}" criado!`);
      loadGroupsAndFolders();
    } catch (err: any) {
      flash("error", err.response?.data?.message || "Erro ao criar grupo.");
    } finally { setCreatingGroup(false); }
  }

  async function handleDeleteGroup(g: GroupItem) {
    setConfirm({
      title: `Deletar grupo "${g.name}"?`,
      description: "Os membros perderão acesso às pastas deste grupo. Ação irreversível.",
      confirmLabel: "Deletar grupo", confirmColor: "#ef4444",
      onConfirm: async () => {
        await api.delete(`/groups/${g.id}`);
        setSelectedGroup(null);
        flash("success", `Grupo "${g.name}" deletado.`);
        loadGroupsAndFolders();
      },
    });
  }

  async function handleAddMember(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedGroup || !addMemberEmail) return;
    setAddingMember(true);
    try {
      await api.post(`/groups/${selectedGroup.id}/members`, { userEmail: addMemberEmail });
      setAddMemberEmail("");
      flash("success", `${addMemberEmail} adicionado ao grupo.`);
      const { data } = await api.get(`/groups/${selectedGroup.id}`);
      setSelectedGroup(data);
      loadGroupsAndFolders();
    } catch (err: any) {
      flash("error", err.response?.data?.message || "Erro ao adicionar membro.");
    } finally { setAddingMember(false); }
  }

  async function handleRemoveMember(groupId: string, userId: string, email: string) {
    try {
      await api.delete(`/groups/${groupId}/members/${userId}`);
      flash("success", `${email} removido do grupo.`);
      const { data } = await api.get(`/groups/${groupId}`);
      setSelectedGroup(data);
      loadGroupsAndFolders();
    } catch (err: any) {
      flash("error", err.response?.data?.message || "Erro ao remover membro.");
    }
  }

  async function handleChangeGroupFolders(groupId: string, folderIds: string[]) {
    try {
      await api.patch(`/groups/${groupId}`, { folderIds });
      flash("success", "Pastas do grupo atualizadas.");
      loadGroupsAndFolders();
      const { data } = await api.get(`/groups/${groupId}`);
      setSelectedGroup(data);
    } catch (err: any) {
      flash("error", err.response?.data?.message || "Erro ao atualizar pastas.");
    }
  }

  // ---- Cluster ----
  async function loadSyncConfig() {
    setLoadingConfig(true);
    try {
      const [cfg, sfs] = await Promise.all([
        api.get("/node-sync/config"),
        api.get("/node-sync/folders")
      ]);
      setSyncConfig(cfg.data);
      setSyncFolders(sfs.data);
    } catch { /* console.warn("Node sync not available in development"); */ }
    finally { setLoadingConfig(false); }
  }

  async function updateSyncConfig(updates: any) {
    setSavingConfig(true);
    try {
      const { data } = await api.patch("/node-sync/config", updates);
      setSyncConfig(data);
      flash("success", "Configuração de cluster atualizada.");
    } catch (err: any) {
      flash("error", err.response?.data?.message || "Erro ao atualizar cluster.");
    } finally { setSavingConfig(false); }
  }

  async function toggleSyncFolder(folderId: string) {
    try {
      // For now, only adding is exposed via simple UI
      await api.post("/node-sync/folders", { localFolderId: folderId });
      loadSyncConfig();
      flash("success", "Pasta adicionada à sincronização.");
    } catch { flash("error", "Erro ao adicionar pasta."); }
  }

  async function handlePromote() {
    setConfirm({
      title: "Promover este servidor a Mestre?",
      description: "Este servidor passará a ser a origem dos dados. O mestre anterior será rebaixado a backup.",
      confirmLabel: "Promover",
      confirmColor: "var(--accent)",
      onConfirm: async () => {
        try {
          await api.post("/node-sync/promote");
          flash("success", "Servidor promovido a Mestre com sucesso!");
          loadSyncConfig();
        } catch (err: any) {
          flash("error", err.response?.data?.message || "Promoção falhou.");
        }
      }
    });
  }

  const tabStyle = (t: "users" | "groups" | "cluster"): React.CSSProperties => ({
    padding: "0.6rem 1.5rem", borderRadius: 8, border: "none", cursor: "pointer",
    fontWeight: 600, fontSize: "0.9rem", transition: "all 0.15s",
    background: tab === t ? "var(--accent)" : "var(--bg-hover)",
    color: tab === t ? "#fff" : "var(--text-secondary)",
  });

  return (
    <div style={{ padding: "2rem", maxWidth: 1000, margin: "0 auto", color: "var(--text-primary)", fontFamily: "var(--font-inter), sans-serif" }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.5rem" }}>
        <h1 style={{ fontSize: "1.75rem", fontWeight: 700, letterSpacing: "-0.02em" }}>Administração</h1>
        <button className="btn-ghost" onClick={() => router.push("/drive")}>← Voltar ao Drive</button>
      </div>

      {/* Tabs */}
      <div style={{ display: "flex", gap: "0.5rem", marginBottom: "1.75rem" }}>
        <button style={tabStyle("users")} onClick={() => setTab("users")}>👤 Usuários</button>
        <button style={tabStyle("groups")} onClick={() => setTab("groups")}>👥 Grupos</button>
        <button style={tabStyle("cluster")} onClick={() => setTab("cluster")}>🔄 Cluster / Sync</button>
      </div>

      {/* Flash */}
      {success && <div style={{ background: "rgba(52,211,153,0.12)", border: "1px solid rgba(52,211,153,0.3)", color: "#34d399", padding: "0.75rem 1.25rem", borderRadius: 8, marginBottom: "1rem", fontSize: "0.9rem" }}>✓ {success}</div>}
      {error   && <div style={{ background: "rgba(239,68,68,0.12)",  border: "1px solid rgba(239,68,68,0.3)",  color: "#ef4444", padding: "0.75rem 1.25rem", borderRadius: 8, marginBottom: "1rem", fontSize: "0.9rem" }}>✗ {error}</div>}

      {/* ====== ABA: USUARIOS ====== */}
      {tab === "users" && (
        <>
          <SectionCard style={{ padding: "1.5rem", marginBottom: "2rem" }}>
            <h2 style={{ fontSize: "1.05rem", fontWeight: 600, marginBottom: "1.25rem" }}>Adicionar Novo Usuário</h2>
            <form onSubmit={handleCreate} style={{ display: "flex", gap: "1rem", flexWrap: "wrap", alignItems: "flex-end" }}>
              <div style={{ flex: "1 1 200px" }}>
                <label style={{ display: "block", fontSize: "0.8rem", color: "var(--text-muted)", marginBottom: "0.4rem" }}>E-mail</label>
                <input type="email" className="input" placeholder="email@exemplo.com" value={email} onChange={(e) => setEmail(e.target.value)} required style={{ width: "100%" }} />
              </div>
              <div style={{ flex: "1 1 180px" }}>
                <label style={{ display: "block", fontSize: "0.8rem", color: "var(--text-muted)", marginBottom: "0.4rem" }}>Senha Inicial</label>
                <input type="password" className="input" placeholder="Mín. 6 caracteres" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} style={{ width: "100%" }} />
              </div>
              <div style={{ flex: "1 1 220px" }}>
                <label style={{ display: "block", fontSize: "0.8rem", color: "var(--text-muted)", marginBottom: "0.4rem" }}>Tipo de Permissão</label>
                <select className="input" value={role} onChange={(e) => setRole(e.target.value)} style={{ width: "100%" }}>
                  <option value="ADMIN">Admin (Tudo)</option>
                  <option value="REGULAR">Usuário 1 (Gerencia próprias pastas)</option>
                  <option value="UPLOADER">Usuário 2 (Só upload, sem deletar)</option>
                </select>
              </div>
              <button type="submit" className="btn-primary" disabled={creating} style={{ height: "42px", padding: "0 1.5rem", whiteSpace: "nowrap" }}>
                {creating ? "Criando..." : "Criar Usuário"}
              </button>
            </form>
          </SectionCard>

          <SectionCard style={{ overflow: "hidden" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }}>
              <thead>
                <tr style={{ background: "var(--bg-hover)", borderBottom: "1px solid var(--border)" }}>
                  {["E-mail", "Papel", "Status", "Ações"].map((h, i) => (
                    <th key={h} style={{ padding: "0.85rem 1rem", fontSize: "0.8rem", color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.05em", textAlign: i === 3 ? "right" : "left" }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loadingUsers ? (
                  <tr><td colSpan={4} style={{ padding: "3rem", textAlign: "center", color: "var(--text-muted)" }}>Carregando...</td></tr>
                ) : usersList.length === 0 ? (
                  <tr><td colSpan={4} style={{ padding: "3rem", textAlign: "center", color: "var(--text-muted)" }}>Nenhum usuário encontrado.</td></tr>
                ) : usersList.map((u) => {
                  const rl = roleLabel[u.role] || { label: u.role, color: "var(--text-muted)", bg: "var(--bg-hover)", border: "var(--border)" };
                  const isMe = user?.email === u.email;
                  const isBusy = actionLoading === u.id;
                  return (
                    <tr key={u.id} style={{ borderBottom: "1px solid var(--border)", opacity: u.isActive ? 1 : 0.5 }}>
                      <td style={{ padding: "0.9rem 1rem", fontSize: "0.95rem", fontWeight: 500 }}>
                        {u.email}{isMe && <span style={{ marginLeft: 8, fontSize: "0.72rem", color: "var(--text-muted)" }}>(você)</span>}
                      </td>
                      <td style={{ padding: "0.9rem 1rem" }}>
                        <span style={{ background: rl.bg, color: rl.color, padding: "3px 10px", borderRadius: 6, fontSize: "0.75rem", fontWeight: 600, border: `1px solid ${rl.border}` }}>{rl.label}</span>
                      </td>
                      <td style={{ padding: "0.9rem 1rem" }}>
                        <span style={{ background: u.isActive ? "rgba(52,211,153,0.12)" : "rgba(100,100,100,0.15)", color: u.isActive ? "#34d399" : "#888", padding: "3px 10px", borderRadius: 6, fontSize: "0.72rem", fontWeight: 600, border: u.isActive ? "1px solid rgba(52,211,153,0.3)" : "1px solid rgba(100,100,100,0.2)" }}>
                          {u.isActive ? "● Ativo" : "○ Inativo"}
                        </span>
                      </td>
                      <td style={{ padding: "0.9rem 1rem", textAlign: "right" }}>
                        {isMe ? <span style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>—</span>
                         : isBusy ? <span style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>Aguarde...</span>
                         : (
                          <div style={{ display: "flex", gap: "0.5rem", justifyContent: "flex-end" }}>
                            <button onClick={() => askDeactivate(u)} className="btn-ghost" style={{ padding: "5px 12px", fontSize: "0.8rem", color: u.isActive ? "#f59e0b" : "#34d399", borderColor: u.isActive ? "rgba(245,158,11,0.3)" : "rgba(52,211,153,0.3)" }}>
                              {u.isActive ? "Desativar" : "Reativar"}
                            </button>
                            <button onClick={() => askHardDelete(u)} className="btn-ghost" style={{ padding: "5px 12px", fontSize: "0.8rem", color: "#ef4444", borderColor: "rgba(239,68,68,0.3)" }}>Deletar</button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </SectionCard>
        </>
      )}

      {/* ====== ABA: GRUPOS ====== */}
      {tab === "groups" && (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1.5rem" }}>

          {/* Coluna esquerda: criar grupo + lista */}
          <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
            <SectionCard style={{ padding: "1.5rem" }}>
              <h2 style={{ fontSize: "1.05rem", fontWeight: 600, marginBottom: "1.25rem" }}>Criar Novo Grupo</h2>
              <form onSubmit={handleCreateGroup} style={{ display: "flex", flexDirection: "column", gap: "0.85rem" }}>
                <div>
                  <label style={{ display: "block", fontSize: "0.8rem", color: "var(--text-muted)", marginBottom: "0.4rem" }}>Nome do grupo *</label>
                  <input className="input" placeholder="ex: IAGE, Comunicação..." value={newGroupName} onChange={(e) => setNewGroupName(e.target.value)} required style={{ width: "100%" }} />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: "0.8rem", color: "var(--text-muted)", marginBottom: "0.4rem" }}>Descrição (opcional)</label>
                  <input className="input" placeholder="Descrição do grupo" value={newGroupDesc} onChange={(e) => setNewGroupDesc(e.target.value)} style={{ width: "100%" }} />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: "0.8rem", color: "var(--text-muted)", marginBottom: "0.4rem" }}>Pasta raiz (opcional)</label>
                  <select className="input" value={newGroupFolder} onChange={(e) => setNewGroupFolder(e.target.value)} style={{ width: "100%" }}>
                    <option value="">— sem pasta associada —</option>
                    {folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                  </select>
                </div>
                <button type="submit" className="btn-primary" disabled={creatingGroup} style={{ height: "40px" }}>
                  {creatingGroup ? "Criando..." : "Criar Grupo"}
                </button>
              </form>
            </SectionCard>

            <SectionCard style={{ overflow: "hidden" }}>
              <div style={{ padding: "1rem 1.25rem", borderBottom: "1px solid var(--border)", fontSize: "0.8rem", color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.05em", fontWeight: 600 }}>
                Grupos ({groupsList.length})
              </div>
              {loadingGroups ? (
                <div style={{ padding: "2rem", textAlign: "center", color: "var(--text-muted)" }}>Carregando...</div>
              ) : groupsList.length === 0 ? (
                <div style={{ padding: "2rem", textAlign: "center", color: "var(--text-muted)" }}>Nenhum grupo criado ainda.</div>
              ) : groupsList.map((g) => (
                <div
                  key={g.id}
                  onClick={() => setSelectedGroup(g)}
                  style={{
                    padding: "0.9rem 1.25rem", borderBottom: "1px solid var(--border)", cursor: "pointer",
                    background: selectedGroup?.id === g.id ? "var(--bg-hover)" : "transparent",
                    transition: "background 0.15s",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div>
                      <p style={{ fontWeight: 600, fontSize: "0.95rem" }}>{g.name}</p>
                      {g.description && <p style={{ fontSize: "0.78rem", color: "var(--text-muted)", marginTop: 2 }}>{g.description}</p>}
                      <p style={{ fontSize: "0.75rem", color: "var(--accent)", marginTop: 3 }}>
                        📁 {g.folders && g.folders.length > 0 ? g.folders.map(f => f.name).join(", ") : "Sem pasta"} · 👤 {g.memberships.length} membro(s)
                      </p>
                    </div>
                    <button
                      onClick={(e) => { e.stopPropagation(); handleDeleteGroup(g); }}
                      className="icon-btn-danger"
                      title="Deletar grupo"
                      style={{ fontSize: "0.8rem", padding: "4px 10px" }}
                    >✕</button>
                  </div>
                </div>
              ))}
            </SectionCard>
          </div>

          {/* Coluna direita: detalhe do grupo selecionado */}
          <div>
            {!selectedGroup ? (
              <div style={{ padding: "4rem 2rem", textAlign: "center", color: "var(--text-muted)", background: "var(--bg-secondary)", borderRadius: 12, border: "1px solid var(--border)" }}>
                <p style={{ fontSize: "2rem", marginBottom: "0.5rem" }}>👥</p>
                <p>Selecione um grupo para gerenciar seus membros</p>
              </div>
            ) : (
              <SectionCard style={{ padding: "1.5rem" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.25rem" }}>
                  <h2 style={{ fontSize: "1.1rem", fontWeight: 700 }}>Grupo: {selectedGroup.name}</h2>
                  <button onClick={() => setSelectedGroup(null)} style={{ background: "none", border: "none", cursor: "pointer", color: "var(--text-muted)", fontSize: "1.2rem" }}>✕</button>
                </div>

                {/* Alterar pastas do grupo */}
                <div style={{ marginBottom: "1.25rem", padding: "0.85rem 1rem", background: "var(--bg-hover)", borderRadius: 8 }}>
                  <label style={{ display: "block", fontSize: "0.8rem", color: "var(--text-muted)", marginBottom: "0.6rem" }}>📁 Pastas Associadas ao Grupo</label>
                  
                  {/* Listagem em Chips */}
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem", marginBottom: "0.85rem" }}>
                    {selectedGroup.folders && selectedGroup.folders.length > 0 ? (
                      selectedGroup.folders.map((f) => (
                        <div key={f.id} style={{ display: "flex", alignItems: "center", gap: 6, background: "var(--bg-secondary)", border: "1px solid var(--border)", borderRadius: 20, padding: "3px 10px", fontSize: "0.78rem" }}>
                          <span>📁 {f.name}</span>
                          <button
                            onClick={() => {
                              const updated = selectedGroup.folders.filter((curr) => curr.id !== f.id);
                              handleChangeGroupFolders(selectedGroup.id, updated.map(x => x.id));
                            }}
                            style={{ background: "none", border: "none", cursor: "pointer", color: "var(--text-muted)", fontSize: "0.8rem", padding: "0 2px", fontWeight: "bold" }}
                            title="Remover pasta do grupo"
                          >
                            ✕
                          </button>
                        </div>
                      ))
                    ) : (
                      <span style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>Nenhuma pasta associada</span>
                    )}
                  </div>

                  {/* Campo de adição de nova pasta */}
                  <div style={{ display: "flex", gap: "0.5rem" }}>
                    <select
                      className="input"
                      id="group-folder-select"
                      defaultValue=""
                      onChange={(e) => {
                        const val = e.target.value;
                        if (!val) return;
                        const alreadyLinked = selectedGroup.folders?.some(x => x.id === val);
                        if (alreadyLinked) {
                          alert("Esta pasta já está associada a este grupo.");
                          e.target.value = "";
                          return;
                        }
                        const currentIds = selectedGroup.folders?.map(x => x.id) || [];
                        handleChangeGroupFolders(selectedGroup.id, [...currentIds, val]);
                        e.target.value = "";
                      }}
                      style={{ flex: 1, fontSize: "0.82rem" }}
                    >
                      <option value="">+ Associar Nova Pasta...</option>
                      {folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                    </select>
                  </div>
                  <p style={{ fontSize: "0.72rem", color: "var(--text-muted)", marginTop: "0.5rem" }}>
                    Membros do grupo ganham acesso de administrador (ADMIN) recursivo a todas as pastas associadas acima e às suas subpastas.
                  </p>
                </div>

                {/* Adicionar membro */}
                <form onSubmit={handleAddMember} style={{ display: "flex", gap: "0.5rem", marginBottom: "1.25rem" }}>
                  <input
                    className="input" type="email" placeholder="email do usuário..."
                    value={addMemberEmail} onChange={(e) => setAddMemberEmail(e.target.value)}
                    required style={{ flex: 1 }}
                  />
                  <button type="submit" className="btn-primary" disabled={addingMember} style={{ whiteSpace: "nowrap", padding: "0 1rem" }}>
                    {addingMember ? "..." : "+ Adicionar"}
                  </button>
                </form>

                {/* Lista de membros */}
                <div style={{ fontSize: "0.8rem", color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "0.5rem", fontWeight: 600 }}>
                  Membros ({selectedGroup.memberships.length})
                </div>
                {selectedGroup.memberships.length === 0 ? (
                  <p style={{ color: "var(--text-muted)", fontSize: "0.875rem", padding: "1rem 0" }}>Nenhum membro ainda. Adicione usuários acima.</p>
                ) : selectedGroup.memberships.map((m) => {
                  const rl = roleLabel[m.user.role] || { label: m.user.role, color: "var(--text-muted)", bg: "var(--bg-hover)", border: "var(--border)" };
                  return (
                    <div key={m.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0.6rem 0.75rem", borderRadius: 8, background: "var(--bg-hover)", marginBottom: "0.4rem" }}>
                      <div>
                        <span style={{ fontSize: "0.9rem", fontWeight: 500 }}>{m.user.email}</span>
                        <span style={{ marginLeft: 8, background: rl.bg, color: rl.color, padding: "2px 8px", borderRadius: 5, fontSize: "0.7rem", fontWeight: 600, border: `1px solid ${rl.border}` }}>{rl.label}</span>
                      </div>
                      <button
                        onClick={() => handleRemoveMember(selectedGroup.id, m.user.id, m.user.email)}
                        className="icon-btn-danger"
                        title="Remover do grupo"
                        style={{ fontSize: "0.75rem", padding: "3px 8px" }}
                      >✕</button>
                    </div>
                  );
                })}
              </SectionCard>
            )}
          </div>
        </div>
      )}
      {/* ====== ABA: CLUSTER ====== */}
      {tab === "cluster" && syncConfig && (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1.5rem" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
            <SectionCard style={{ padding: "1.5rem" }}>
              <h2 style={{ fontSize: "1.05rem", fontWeight: 600, marginBottom: "1.25rem" }}>Configuração do Nó</h2>
              <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
                <div>
                  <label style={{ display: "block", fontSize: "0.8rem", color: "var(--text-muted)", marginBottom: "0.4rem" }}>Papel do Servidor</label>
                  <select 
                    className="input" 
                    value={syncConfig.role} 
                    onChange={(e) => updateSyncConfig({ role: e.target.value })}
                    style={{ width: "100%" }}
                  >
                    <option value="STANDALONE">Independente (Standalone)</option>
                    <option value="MASTER">Mestre (Master)</option>
                    <option value="MASTERBKP">Backup Fiel (MasterBkp)</option>
                    <option value="SLAVE">Espelho Seletivo (Slave)</option>
                  </select>
                </div>

                {(syncConfig.role === 'SLAVE' || syncConfig.role === 'MASTERBKP') && (
                  <>
                    <div>
                      <label style={{ display: "block", fontSize: "0.8rem", color: "var(--text-muted)", marginBottom: "0.4rem" }}>URL do Master</label>
                      <input 
                        className="input" 
                        value={syncConfig.masterUrl || ""} 
                        onChange={(e) => setSyncConfig({...syncConfig, masterUrl: e.target.value})}
                        onBlur={() => updateSyncConfig({ masterUrl: syncConfig.masterUrl })}
                        placeholder="https://master-ip:3001"
                        style={{ width: "100%" }} 
                      />
                    </div>
                    <div style={{ marginTop: "1rem" }}>
                      <label style={{ display: "block", fontSize: "0.8rem", color: "var(--text-muted)", marginBottom: "0.4rem" }}>Token de Acesso (Segurança)</label>
                      <input 
                        className="input" 
                        value={syncConfig.authToken || ""} 
                        onChange={(e) => setSyncConfig({...syncConfig, authToken: e.target.value})}
                        onBlur={() => updateSyncConfig({ authToken: syncConfig.authToken })}
                        placeholder="Cole o token gerado no Master"
                        style={{ width: "100%" }} 
                      />
                    </div>
                    {syncConfig.role === 'MASTERBKP' && (
                      <button className="btn-primary" onClick={handlePromote} style={{ marginTop: 8 }}>
                        Tornar este servidor o MESTRE (Promover)
                      </button>
                    )}
                  </>
                )}

                {syncConfig.role === 'MASTER' && (
                  <div>
                    <label style={{ display: "block", fontSize: "0.8rem", color: "var(--text-muted)", marginBottom: "0.4rem" }}>Token de Acesso (Segurança)</label>
                    <div style={{ display: "flex", gap: "0.5rem" }}>
                      <input className="input" value={syncConfig.authToken || ""} readOnly style={{ flex: 1, filter: "blur(2px)", transition: "0.2s" }} onMouseEnter={(e) => (e.currentTarget.style.filter = "none")} onMouseLeave={(e) => (e.currentTarget.style.filter = "blur(2px)")} />
                      <button className="btn-ghost" onClick={() => updateSyncConfig({ authToken: undefined })}>🔄 Novo</button>
                    </div>
                  </div>
                )}
              </div>
            </SectionCard>
          </div>

          <div>
             <SectionCard style={{ padding: "1.5rem" }}>
                <h2 style={{ fontSize: "1.05rem", fontWeight: 600, marginBottom: "1.25rem" }}>Sincronização de Pastas</h2>
                {syncConfig.role === 'MASTERBKP' ? (
                  <p style={{ fontSize: "0.85rem", color: "var(--text-muted)" }}>
                    O modo <strong>Backup Fiel</strong> sincroniza automaticamente todas as pastas raízes disponibilizadas pelo Mestre.
                  </p>
                ) : syncConfig.role === 'MASTER' ? (
                  <>
                    <p style={{ fontSize: "0.85rem", color: "var(--text-muted)", marginBottom: "1rem" }}>
                      Selecione quais pastas raízes locais ficarão disponíveis para sincronização:
                    </p>
                    <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
                       {folders.map(f => {
                         const isSynced = syncFolders.some(sf => sf.localFolderId === f.id);
                         return (
                           <div key={f.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "0.5rem 0.75rem", background: "var(--bg-hover)", borderRadius: 8 }}>
                             <span style={{ fontSize: "0.9rem" }}>{f.name}</span>
                             <button 
                                className="btn-ghost" 
                                style={{ fontSize: "0.75rem", padding: "4px 8px", color: isSynced ? "var(--accent)" : "inherit" }}
                                onClick={() => toggleSyncFolder(f.id)}
                             >
                               {isSynced ? "✓ Ativo" : "Disponibilizar"}
                             </button>
                           </div>
                         )
                       })}
                    </div>
                  </>
                ) : (
                  <p style={{ fontSize: "0.85rem", color: "var(--text-muted)" }}>
                    Conecte-se ao master para listar e assinar as pastas desejadas.
                  </p>
                )}
             </SectionCard>
          </div>
        </div>
      )}

      {/* Modal de confirmação */}
      {confirm && (
        <div onClick={() => setConfirm(null)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", backdropFilter: "blur(4px)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 999 }}>
          <div onClick={(e) => e.stopPropagation()} style={{ background: "var(--bg-secondary)", border: "1px solid var(--border)", borderRadius: 16, padding: "2rem", maxWidth: 420, width: "90%", boxShadow: "0 20px 60px rgba(0,0,0,0.5)" }}>
            <h3 style={{ fontSize: "1.1rem", fontWeight: 700, marginBottom: "0.75rem" }}>{confirm.title}</h3>
            <p style={{ fontSize: "0.9rem", color: "var(--text-secondary)", lineHeight: 1.6, marginBottom: "1.5rem" }}>{confirm.description}</p>
            <div style={{ display: "flex", gap: "0.75rem", justifyContent: "flex-end" }}>
              <button className="btn-ghost" onClick={() => setConfirm(null)} style={{ padding: "8px 20px" }}>Cancelar</button>
              <button onClick={confirm.onConfirm} style={{ padding: "8px 20px", borderRadius: 8, border: "none", cursor: "pointer", background: confirm.confirmColor, color: "#fff", fontWeight: 600, fontSize: "0.9rem" }}>
                {confirm.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
