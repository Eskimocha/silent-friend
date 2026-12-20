import { env } from "@huggingface/transformers";
import { siblingWeightUrls } from "./model-cache-lookup";
import { findCachedWeightsUrl, getCachedWeightsUrlHint } from "./model-download.browser";
import { isOnnxWeightsUrl, opfsMatchResponse, opfsAvailable } from "./model-opfs.browser";

const META_CACHE = "silent-friend-meta-cache";

/**
 * transformers.js 默认 Cache API：大 .onnx 的 put/match 在 WebKit 上会整包进 WebContent。
 * 这里用 customCache：大权重走 OPFS；小文件（tokenizer 等）走普通 Cache。
 */
export function installLowMemModelCache(): void {
  if (!opfsAvailable()) {
    console.warn("OPFS unavailable; customCache not installed");
    return;
  }
  env.useBrowserCache = false;
  env.useCustomCache = true;
  env.customCache = {
    async match(request: RequestInfo | URL) {
      const url = requestUrl(request);
      if (isOnnxWeightsUrl(url)) {
        const hint = getCachedWeightsUrlHint(url) ?? (await findCachedWeightsUrl(url));
        const candidates = [url, hint, ...siblingWeightUrls(url)].filter(
          (item): item is string => typeof item === "string" && item.length > 0,
        );
        let hit: Response | undefined;
        for (const candidate of candidates) {
          hit = await opfsMatchResponse(candidate);
          if (hit) break;
        }
        if (hit) {
          console.info("opfs cache hit", (hint ?? url).slice(-48));
          return hit;
        }
        // 伪命中并在 arrayBuffer 抛错：阻止 loadResourceFile 走远程整包进内存。
        console.warn("opfs miss for onnx weights; blocking network gather", url.slice(-64));
        const blocked = new Response(null, {
          status: 503,
          statusText: "OPFS weights missing; refuse in-memory download",
        });
        Object.defineProperty(blocked, "arrayBuffer", {
          configurable: true,
          value: async () => {
            throw new Error("OPFS 权重未就绪，已拒绝把大权重整包下载进内存");
          },
        });
        return blocked;
      }
      try {
        const cache = await caches.open(META_CACHE);
        return (await cache.match(request as RequestInfo)) ?? undefined;
      } catch {
        return undefined;
      }
    },
    async put(request: RequestInfo | URL, response: Response) {
      const url = requestUrl(request);
      // 大权重应由 ensureWeightsCached 预先写入 OPFS；此处拒绝 Cache.put 整包，避免双份。
      if (isOnnxWeightsUrl(url)) {
        console.info("skip cache.put for onnx weights (OPFS only)", url.slice(-48));
        return;
      }
      try {
        const cache = await caches.open(META_CACHE);
        await cache.put(request as RequestInfo, response);
      } catch (error) {
        console.warn("meta cache put failed", error);
      }
    },
  };
}

function requestUrl(request: RequestInfo | URL): string {
  if (typeof request === "string") return request;
  if (request instanceof URL) return request.href;
  return request.url;
}
