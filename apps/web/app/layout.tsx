import "../styles/tokens.css";
import "./globals.css";
import "../styles/cards.css";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { join } from "node:path";
import { ArtworkProvider } from "../components/artwork.tsx";
import { readArtworkInventory } from "../lib/artwork-inventory.ts";

export const metadata: Metadata = {
  title: "Go-Stop",
  icons: { icon: "/assets/crane.webp" },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  const { manifest } = readArtworkInventory(join(process.cwd(), "public", "assets", "cards"));
  return (
    <html lang="en">
      <body>
        <ArtworkProvider manifest={manifest}>{children}</ArtworkProvider>
      </body>
    </html>
  );
}
