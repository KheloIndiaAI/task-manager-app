import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // pdf.js and its canvas are only for the image download. The canvas has a native part for each system.
  serverExternalPackages: ["pdfkit", "pdfjs-dist", "@napi-rs/canvas"],
  // The Engagement sheet is the app's only page. Apps installed earlier still open "/", and
  // "/?capture=1" keeps its query, so the shortcut on the app icon still works. Notes, Enhance
  // and Settings were removed, so links to them, and bookmarks, land on the sheet.
  async redirects() {
    return ["/", "/notes", "/enhance", "/settings"].map((source) => ({
      source,
      destination: "/engagement",
      permanent: false,
    }));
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
