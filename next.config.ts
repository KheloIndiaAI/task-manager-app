import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // pdf.js and its canvas are only for the image download. The canvas has a native part for each system.
  serverExternalPackages: ["pdfkit", "pdfjs-dist", "@napi-rs/canvas"],
  // The Engagement sheet is the app's first page. Apps installed earlier still open "/", and
  // "/?capture=1" keeps its query, so the "New note" shortcut still works.
  async redirects() {
    return [{ source: "/", destination: "/engagement", permanent: false }];
  },
  // Browsers must always get the latest service worker, or an old one could stay in use.
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
