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
};

export default nextConfig;
