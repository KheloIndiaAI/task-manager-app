import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Engage",
    short_name: "Engage",
    description: "Record a note, review the tasks it contains, and work through them.",
    lang: "en",
    // The id stays "/" so phones keep treating this as the app they already installed.
    start_url: "/engagement",
    scope: "/",
    display: "standalone",
    background_color: "#f5f6fa",
    theme_color: "#4f46e5",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
    ],
    // Shown on a long press of the app icon.
    shortcuts: [
      { name: "New note", url: "/engagement?capture=1", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Engagement", url: "/engagement", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
