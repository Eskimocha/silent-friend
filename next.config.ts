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
        // 运行镜像只带追踪到的服务端文件，避免把完整 node_modules 打进纳米实例。
        output: "standalone" as const,
        async headers() {
          return [
            {
              // 与当前静态站相同：本机 ORT / wasm 需要隔离。
              source: "/:path*",
              headers: [
                { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
                { key: "Cross-Origin-Embedder-Policy", value: "require-corp" },
              ],
            },
            {
              // WordPress / 博客 iframe 引用嵌入页；投票在 iframe 内同源完成。
              // 只设 CSP frame-ancestors，不设 X-Frame-Options（避免与 * 冲突）。
              source: "/embed",
              headers: [{ key: "Content-Security-Policy", value: "frame-ancestors *" }],
            },
            {
              source: "/embed/:path*",
              headers: [{ key: "Content-Security-Policy", value: "frame-ancestors *" }],
            },
          ];
        },
      }),
  serverExternalPackages: ["@huggingface/transformers", "onnxruntime-node", "@electric-sql/pglite", "pg"],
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
