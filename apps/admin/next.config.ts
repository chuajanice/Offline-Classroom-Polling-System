import type { NextConfig } from "next";
import { fileURLToPath } from "node:url";

// Pin the project root so Turbopack never picks a stray lockfile from a parent folder.
const projectRoot = fileURLToPath(new URL(".", import.meta.url));

const nextConfig: NextConfig = {
  cacheComponents: false,
  turbopack: {
    root: projectRoot,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          // Browsers must use HTTPS. Kept short while testing; raise it later.
          { key: "Strict-Transport-Security", value: "max-age=300" },
          // Stops other sites from framing the admin pages (clickjacking).
          { key: "X-Frame-Options", value: "DENY" },
          // Stops browsers from guessing a different file type.
          { key: "X-Content-Type-Options", value: "nosniff" },
          // Don't send the admin page address to other sites.
          { key: "Referrer-Policy", value: "no-referrer" },
          // Blocks the camera, microphone and location features.
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;