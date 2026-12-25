import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "പാട്ടുപെട്ടി — Office Soundbar",
    short_name: "പാട്ടുപെട്ടി",
    description: "Fair, zero-history office soundbar jukebox.",
    start_url: "/",
    display: "standalone",
    background_color: "#EBEAE8",
    theme_color: "#EBEAE8",
    orientation: "any",
    icons: [
      {
        src: "/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
