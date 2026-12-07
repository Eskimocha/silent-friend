import type { NextConfig } from "next";

/** Capacitor 静态导出：npm run build:ios → out/ → npx cap sync ios */
const capacitor = process.env.CAPACITOR === "1";

const nextConfig: NextConfig = {
  ...(capacitor
    ? {
        output: "export" as const,
        images: { unoptimized: true },
        trailingSlash: true,
      }
    : {
        allowedDevOrigins: ["127.0.0.1"],
        cacheComponents: true,
        partialPrefetching: true,
      }),
  serverExternalPackages: ["@huggingface/transformers", "onnxruntime-node"],
  turbopack: {
    resolveAlias: {
      sharp: "./src/lib/empty.ts",
      "onnxruntime-node": "./src/lib/empty.ts",
    },
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
