import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Knod — 3D Knowledge Graph",
    short_name: "Knod",
    description:
      "Interactive 3D spatial knowledge graph and open learning roadmap.",
    start_url: "/",
    display: "standalone",
    background_color: "#FAF7F0",
    theme_color: "#5A8FF3",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
    ],
  };
}
