"use client";
import { usePathname, useRouter } from "next/navigation";
import { useAuthStore } from "@/lib/store";
import { useEffect, useState } from "react";

const NAV_ITEMS = [
  { path: "/dashboard", label: "Dashboard", icon: "📊" },
  { path: "/media", label: "Biblioteca", icon: "📚" },
  { path: "/upload", label: "Upload", icon: "⬆️" },
  { path: "/tags", label: "Tags", icon: "🏷️" },
  { path: "/collections", label: "Coleções", icon: "📁" },
  { path: "/drive", label: "Drive", icon: "💾" },
];

// Pages that should NOT show the sidebar (login, home)
const NO_SIDEBAR_PATHS = ["/login", "/"];

export function MamNavigation({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, token, logout, initFromStorage } = useAuthStore();
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => { initFromStorage(); }, []);

  // Don't show sidebar on login or home page
  if (NO_SIDEBAR_PATHS.includes(pathname)) {
    return <>{children}</>;
  }

  const sidebarWidth = collapsed ? 64 : 220;

  return (
    <div style={{ display: "flex", minHeight: "100vh" }}>
      {/* Sidebar */}
      <aside style={{
        width: sidebarWidth,
        minHeight: "100vh",
        background: "var(--bg-secondary)",
        borderRight: "1px solid var(--border)",
        display: "flex",
        flexDirection: "column",
        transition: "width 0.2s ease",
        position: "fixed",
        top: 0,
        left: 0,
        zIndex: 100,
      }}>
        {/* Logo */}
        <div style={{
          padding: collapsed ? "1rem 0.5rem" : "1.25rem 1rem",
          borderBottom: "1px solid var(--border)",
          display: "flex",
          alignItems: "center",
          justifyContent: collapsed ? "center" : "space-between",
        }}>
          {collapsed ? (
            <span style={{ fontSize: "1.2rem", cursor: "pointer" }} onClick={() => setCollapsed(false)}>
              🎬
            </span>
          ) : (
            <>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: "1.2rem" }}>🎬</span>
                <span style={{ fontWeight: 700, fontSize: "1rem", letterSpacing: "-0.5px" }}>
                  MAM <span style={{ color: "var(--accent)", fontWeight: 800 }}>10</span>
                </span>
              </div>
              <button
                onClick={() => setCollapsed(true)}
                style={{
                  background: "none", border: "none", color: "var(--text-muted)",
                  cursor: "pointer", fontSize: "0.8rem", padding: "2px 6px",
                  borderRadius: 4, transition: "all 0.15s",
                }}
              >
                ◁
              </button>
            </>
          )}
        </div>

        {/* Nav Items */}
        <nav style={{ flex: 1, padding: "0.5rem" }}>
          {NAV_ITEMS.map((item) => {
            const isActive = pathname.startsWith(item.path);
            return (
              <button
                key={item.path}
                onClick={() => router.push(item.path)}
                title={collapsed ? item.label : undefined}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  width: "100%",
                  padding: collapsed ? "10px 0" : "10px 12px",
                  marginBottom: 2,
                  borderRadius: 8,
                  border: "none",
                  cursor: "pointer",
                  fontSize: "0.85rem",
                  fontWeight: isActive ? 600 : 400,
                  color: isActive ? "var(--text-primary)" : "var(--text-secondary)",
                  background: isActive ? "var(--accent-glow)" : "transparent",
                  borderLeft: isActive ? `3px solid var(--accent)` : "3px solid transparent",
                  transition: "all 0.15s ease",
                  justifyContent: collapsed ? "center" : "flex-start",
                }}
              >
                <span style={{ fontSize: "1rem" }}>{item.icon}</span>
                {!collapsed && <span>{item.label}</span>}
              </button>
            );
          })}
        </nav>

        {/* User / Logout */}
        {token && (
          <div style={{
            padding: collapsed ? "0.75rem 0.5rem" : "0.75rem 1rem",
            borderTop: "1px solid var(--border)",
            display: "flex",
            alignItems: "center",
            justifyContent: collapsed ? "center" : "space-between",
          }}>
            {!collapsed && (
              <div style={{
                fontSize: "0.75rem", color: "var(--text-muted)",
                overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                maxWidth: 130,
              }}>
                {user?.email || "—"}
              </div>
            )}
            <button
              onClick={() => { logout(); router.push("/login"); }}
              title="Sair"
              style={{
                background: "none", border: "none",
                color: "var(--text-muted)", cursor: "pointer",
                fontSize: "0.85rem", padding: "4px 8px", borderRadius: 6,
                transition: "all 0.15s",
              }}
            >
              🚪
            </button>
          </div>
        )}
      </aside>

      {/* Main Content */}
      <main style={{
        flex: 1,
        marginLeft: sidebarWidth,
        minHeight: "100vh",
        transition: "margin-left 0.2s ease",
      }}>
        {children}
      </main>
    </div>
  );
}
