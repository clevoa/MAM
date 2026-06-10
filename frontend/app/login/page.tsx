"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/lib/store";

export default function LoginPage() {
  const router = useRouter();
  const { login, isLoading } = useAuthStore();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  const handleSubmit = async (e?: React.FormEvent | React.KeyboardEvent) => {
    if (e) e.preventDefault();
    if (isLoading) return;
    setError("");
    try {
      await login(email, password);
      router.replace("/dashboard");
    } catch (err: any) {
      setError("E-mail ou senha inválidos.");
    }
  };

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "radial-gradient(ellipse at 50% 0%, rgba(99,102,241,0.12) 0%, var(--bg-primary) 70%)",
      }}
    >
      {/* BG Orbs */}
      <div style={{
        position: "fixed", top: "10%", left: "15%", width: 400, height: 400,
        background: "radial-gradient(circle, rgba(99,102,241,0.08) 0%, transparent 70%)",
        borderRadius: "50%", pointerEvents: "none",
      }} />
      <div style={{
        position: "fixed", bottom: "10%", right: "10%", width: 300, height: 300,
        background: "radial-gradient(circle, rgba(139,92,246,0.07) 0%, transparent 70%)",
        borderRadius: "50%", pointerEvents: "none",
      }} />

      <div className="glass fade-in-up" style={{
        width: "100%", maxWidth: 400, padding: "2.5rem",
        borderRadius: 16, position: "relative", zIndex: 1,
      }}>
        {/* Logo */}
        <div style={{ textAlign: "center", marginBottom: "2rem" }}>
          <div style={{
            width: 52, height: 52, background: "var(--accent)",
            borderRadius: 14, display: "flex", alignItems: "center",
            justifyContent: "center", margin: "0 auto 1rem",
            boxShadow: "0 8px 24px rgba(99,102,241,0.35)",
          }}>
            <span style={{ fontSize: "1.4rem", color: "white" }}>🎬</span>
          </div>
          <h1 style={{ fontSize: "1.5rem", fontWeight: 700, color: "var(--text-primary)" }}>
            MAM <span style={{ color: "var(--accent)" }}>10</span>
          </h1>
          <p style={{ color: "var(--text-secondary)", fontSize: "0.875rem", marginTop: 4 }}>
            Media Asset Management
          </p>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
          <div>
            <label style={{ fontSize: "0.8rem", color: "var(--text-secondary)", display: "block", marginBottom: 6 }}>
              E-mail
            </label>
            <input
              className="input"
              type="email"
              placeholder="admin@mam10.local"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleSubmit(e)}
              required
              id="email-input"
            />
          </div>
          <div>
            <label style={{ fontSize: "0.8rem", color: "var(--text-secondary)", display: "block", marginBottom: 6 }}>
              Senha
            </label>
            <input
              className="input"
              type="password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleSubmit(e)}
              required
              id="password-input"
            />
          </div>

          {error && (
            <div style={{
              background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.3)",
              borderRadius: 8, padding: "0.6rem 0.85rem",
              color: "#fca5a5", fontSize: "0.8rem",
            }}>
              {error}
            </div>
          )}

          <button
            className="btn-primary"
            type="button"
            onClick={() => handleSubmit()}
            disabled={isLoading}
            id="login-btn"
            style={{ marginTop: 4, padding: "0.75rem", fontSize: "0.95rem" }}
          >
            {isLoading ? "Entrando..." : "Entrar"}
          </button>
        </div>

        <p style={{ textAlign: "center", marginTop: "1.5rem", fontSize: "0.8rem", color: "var(--text-muted)" }}>
          MAM 10 v1.0 · Media Asset Management
        </p>
      </div>
    </div>
  );
}
