import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Knod — 3D Knowledge Graph",
  description: "Interactive 3D spatial knowledge graph & open learning roadmap.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
