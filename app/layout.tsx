import type { Metadata } from "next";
import PwaManager from "@/components/PwaManager";
import "./globals.css";

export const metadata: Metadata = {
  title: "Knod — 3D Knowledge Graph",
  description: "Interactive 3D spatial knowledge graph & open learning roadmap.",
  icons: {
    icon: "/icon.svg",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body suppressHydrationWarning>
        <PwaManager />
        {children}
      </body>
    </html>
  );
}
