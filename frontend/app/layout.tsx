import type { Metadata } from "next";
import "./globals.css";
import { MamNavigation } from "./components/MamNavigation";

export const metadata: Metadata = {
  title: "MAM 10 — Media Asset Management",
  description: "Sistema de gestão de ativos de mídia para equipes de produção",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>
        <MamNavigation>{children}</MamNavigation>
      </body>
    </html>
  );
}

